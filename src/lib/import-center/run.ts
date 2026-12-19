import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import type { Access } from "@/lib/auth/session";
import { addressText } from "@/lib/contacts/address";
import { normName } from "@/lib/contacts/match";
import { createContact, saveCustomer, saveSupplier } from "@/lib/contacts/save";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { startStockTx } from "@/lib/inventory/start";
import { unitsProblem, type ItemUnit } from "@/lib/item-units";
import { defaultUnit, itemFlags, itemsHave, partNorm } from "@/lib/items";
import { assertOpeningOpen } from "@/lib/ledger/documents";
import { exact, roundQty } from "@/lib/money";
import { withOrg } from "@/lib/org";
import { NO_VAT, STANDARD } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import type { CheckContext, CheckedRow, ContactOut, ItemOut, OpenOut, StockOut, TbOut } from "./check";
import { KINDS } from "./kinds";
import { checkBatch, getBatch, type Batch } from "./load";
import type { ImportMade } from "./made";

/**
 * Importing a checked file: every row in one transaction, or nothing. A test run does exactly the same and then throws
 * it away. Each row keeps what it made, so the import can be taken back (undo.ts) until something uses those records.
 */

/** Counts and sums by what was done; the screen says them in words (words.ts). */
export type ImportResult = Record<string, number>;
type Done = { made: Map<number, ImportMade[]>; result: ImportResult };
type Rows<T> = CheckedRow<T>[];

const B = schema.importBatches;
const R = schema.importRows;

class TestRun extends Error {
  constructor(readonly result: ImportResult) {
    super("test run");
  }
}

const ready = <T>(rows: Rows<T>) => rows.filter((r): r is CheckedRow<T> & { out: T } => r.out !== null);

async function contacts(tx: Tx, rows: Rows<ContactOut>): Promise<Done> {
  const made: Done["made"] = new Map();
  const n = { added: 0, also: 0 };
  for (const { id, out } of ready(rows)) {
    if (out.existing) {
      // here already, as the other side: how we deal with them is new, the rest stays
      if (out.customer) await saveCustomer(tx, out.existing, out.customer);
      if (out.supplier) await saveSupplier(tx, out.existing, out.supplier);
      made.set(id, [{ t: out.customer ? "customer" : "supplier", id: out.existing }]);
      n.also++;
      continue;
    }
    const contactId = await createContact(tx, out.contact, { ownerId: out.ownerId, customer: out.customer ?? undefined, supplier: out.supplier ?? undefined });
    if (out.person) await tx.insert(schema.contactPeople).values({ companyId: contactId, ...out.person });
    made.set(id, [{ t: "contact", id: contactId }]);
    n.added++;
  }
  return { made, result: n };
}

/** The item's bigger units with this one added, or in place of the one with its name (whose purchase price stays). */
function withUnit(units: readonly ItemUnit[], u: NonNullable<ItemOut["bigger"]>): ItemUnit[] {
  const was = units.find((x) => x.name.toLowerCase() === u.name.toLowerCase());
  const now: ItemUnit = { name: u.name, per: u.per, salePrice: u.salePrice ?? was?.salePrice ?? null, purchasePrice: was?.purchasePrice ?? null, barcode: u.barcode || (was?.barcode ?? "") };
  return was ? units.map((x) => (x === was ? now : x)) : [...units, now];
}

async function items(tx: Tx, access: Access, rows: Rows<ItemOut>): Promise<Done> {
  const { orgId, user } = access;
  const I = schema.items;
  const C = schema.itemCategories;
  const have = itemsHave(access.features);
  const made: Done["made"] = new Map();
  const n = { added: 0, changed: 0, categories: 0 };
  const list = ready(rows);

  const cats = new Map((await tx.select().from(C).where(eq(C.organizationId, orgId))).map((c) => [c.name.toLowerCase(), c]));
  let sort = Math.max(0, ...[...cats.values()].map((c) => c.sort));
  for (const { out } of list) {
    if (!out.category || cats.has(out.category.toLowerCase())) continue;
    const flags = itemFlags({ kind: out.kind ?? "goods", trackStock: out.trackStock ?? have.stock, trackSerials: !!out.trackSerials }, have);
    const [c] = await tx
      .insert(C)
      .values({ organizationId: orgId, name: out.category, sort: ++sort, unit: out.unit ?? "", ...flags })
      .returning();
    cats.set(c.name.toLowerCase(), c);
    n.categories++;
  }
  const ids = list.map((r) => r.out.existing).filter((x): x is number => !!x);
  const now = ids.length
    ? await tx
        .select()
        .from(I)
        .where(and(eq(I.organizationId, orgId), inArray(I.id, ids)))
        .for("update")
    : [];
  const old = new Map(now.map((i) => [i.id, i]));

  for (const { id, out } of list) {
    const cat = out.category ? cats.get(out.category.toLowerCase()) : undefined;
    const before = out.existing ? old.get(out.existing) : undefined;
    // only what the file says
    const given = {
      ...(cat ? { categoryId: cat.id } : {}),
      ...(out.unit ? { unit: out.unit } : {}),
      ...(out.salePrice !== undefined ? { salePrice: exact(out.salePrice) } : {}),
      ...(out.purchasePrice !== undefined ? { purchasePrice: exact(out.purchasePrice) } : {}),
      ...(out.taxCode ? { taxCode: out.taxCode } : {}),
      ...(out.reorderLevel !== undefined ? { reorderLevel: out.reorderLevel } : {}),
      ...(out.brand ? { brand: out.brand } : {}),
      ...(out.partNumber ? { partNumber: out.partNumber, partNorm: partNorm(out.partNumber) } : {}),
      ...(out.description ? { description: out.description } : {}),
      ...(out.barcode ? { barcode: out.barcode } : {}),
      ...(out.bigger ? { units: withUnit(before?.units ?? [], out.bigger) } : {}),
    };
    const problem = unitsProblem(given.unit ?? before?.unit ?? (cat?.unit || defaultUnit(out.kind ?? cat?.kind ?? "goods")), given.barcode ?? before?.barcode ?? "", given.units ?? before?.units ?? []);
    if (problem) throw new UserError(`${out.name}: ${problem}`);
    if (before) {
      const flags = itemFlags({ kind: out.kind ?? before.kind, trackStock: out.trackStock ?? before.trackStock, trackSerials: out.trackSerials ?? before.trackSerials }, have, before);
      const values = { name: out.name, ...given, ...flags };
      const at = new Date();
      await tx
        .update(I)
        .set({ ...values, updatedAt: at })
        .where(eq(I.id, before.id));
      const was = Object.fromEntries(Object.keys(values).map((k) => [k, before[k as keyof typeof values]]));
      made.set(id, [{ t: "changed", id: before.id, at: at.toISOString(), was }]);
      n.changed++;
      continue;
    }
    const kind = out.kind ?? cat?.kind ?? "goods";
    const flags = itemFlags({ kind, trackStock: out.trackStock ?? cat?.trackStock ?? have.stock, trackSerials: out.trackSerials ?? false }, have);
    const sku = out.sku || (await takeNumber(tx, "item", dubaiToday()));
    const [row] = await tx
      .insert(I)
      .values({ organizationId: orgId, sku, name: out.name, unit: cat?.unit || defaultUnit(kind), taxCode: cat?.taxCode || STANDARD, ...given, ...flags, reorderLevel: flags.trackStock ? (out.reorderLevel ?? null) : null, createdBy: user.id })
      .returning({ id: I.id });
    made.set(id, [{ t: "item", id: row.id }]);
    n.added++;
  }
  return { made, result: n };
}

async function stock(tx: Tx, access: Access, rows: Rows<StockOut>, ctx: CheckContext): Promise<Done> {
  const I = schema.items;
  const list = ready(rows);
  const on = list.filter((r) => r.out.turnOn).map((r) => r.out.itemId);
  if (on.length)
    await tx
      .update(I)
      .set({ trackStock: true, updatedAt: new Date() })
      .where(and(eq(I.organizationId, access.orgId), inArray(I.id, on)));
  // one item on several rows (several stores in the old system) is one count
  const byItem = new Map<number, { qty: number; value: number; serials: string[] }>();
  for (const { out } of list) {
    const at = byItem.get(out.itemId) ?? { qty: 0, value: 0, serials: [] };
    byItem.set(out.itemId, { qty: roundQty(at.qty + out.qty), value: exact(at.value + out.value), serials: [...at.serials, ...out.serials] });
  }
  const r = await startStockTx(tx, access.orgId, access.user.id, {
    date: ctx.start!,
    lines: [...byItem].map(([itemId, x]) => ({ itemId, qty: x.qty, unitCost: Math.round((x.value / x.qty) * 1e6) / 1e6, serials: x.serials })),
  });
  return { made: new Map(), result: { items: r.items, units: r.units, value: r.value } };
}

/** Papers of the old system are never a sale or a purchase here: no tax and no goods, only what is still owed. */
async function openPapers(tx: Tx, access: Access, side: "customer" | "supplier", rows: Rows<OpenOut>): Promise<Done> {
  const { orgId, user } = access;
  await assertOpeningOpen(tx, orgId);
  const made: Done["made"] = new Map();
  const n = { papers: 0, owed: 0, advances: 0, advanced: 0, contacts: 0 };
  const list = ready(rows);
  const C = schema.contacts;
  const ids = [...new Set(list.map((r) => r.out.contactId).filter((x): x is number => !!x))];
  const known = new Map((ids.length ? await tx.select().from(C).where(inArray(C.id, ids)) : []).map((c) => [c.id, c]));
  const fresh = new Map<string, typeof C.$inferSelect>();
  const sideTable = side === "customer" ? sql`contact_customers` : sql`contact_suppliers`;
  const sides = new Set((await tx.execute<{ id: number }>(sql`SELECT contact_id AS id FROM ${sideTable}`)).rows.map((x) => x.id));
  const payTable = side === "customer" ? sql`payments` : sql`supplier_payments`;
  let adv = (await tx.execute<{ n: number }>(sql`SELECT coalesce(max(substring(number from '^OPEN-ADV-([0-9]{1,8})$')::int), 0)::int AS n FROM ${payTable}`)).rows[0].n;

  for (const { id, out } of list) {
    const did: ImportMade[] = [];
    const norm = normName(out.name) || out.name.toLowerCase();
    let contact = out.contactId ? known.get(out.contactId) : fresh.get(norm);
    if (!contact) {
      const contactId = await createContact(tx, { name: out.name }, { ownerId: null, [side]: {} });
      [contact] = await tx.select().from(C).where(eq(C.id, contactId));
      fresh.set(norm, contact);
      sides.add(contactId);
      did.push({ t: "contact", id: contactId });
      n.contacts++;
    } else if (!sides.has(contact.id)) {
      await (side === "customer" ? saveCustomer(tx, contact.id, {}) : saveSupplier(tx, contact.id, {}));
      sides.add(contact.id);
      did.push({ t: side, id: contact.id });
    }
    const amount = exact(Math.abs(out.amount));
    if (out.amount < 0) {
      const values = { number: `OPEN-ADV-${++adv}`, paidOn: out.date, amount, method: "bank", reference: out.reference || out.number, notes: "Paid in advance, from the old system", createdBy: user.id };
      const [p] =
        side === "customer"
          ? await tx
              .insert(schema.payments)
              .values({ ...values, companyId: contact.id })
              .returning({ id: schema.payments.id })
          : await tx
              .insert(schema.supplierPayments)
              .values({ ...values, supplierId: contact.id })
              .returning({ id: schema.supplierPayments.id });
      did.push({ t: side === "customer" ? "receipt" : "voucher", id: p.id });
      n.advances++;
      n.advanced = exact(n.advanced + amount);
    } else {
      if (side === "customer") {
        const [inv] = await tx
          .insert(schema.invoices)
          .values({
            number: out.number,
            kind: "opening",
            companyId: contact.id,
            issueDate: out.date,
            supplyDate: out.date,
            termsDays: out.termsDays,
            dueDate: out.dueDate,
            customerName: contact.name,
            customerAddress: addressText(contact),
            customerTrn: contact.taxNumber,
            customerRef: out.reference,
            vatPct: 0,
            subtotal: amount,
            vatAmount: 0,
            total: amount,
            createdBy: user.id,
          })
          .returning({ id: schema.invoices.id });
        did.push({ t: "invoice", id: inv.id });
      } else {
        const number = await takeNumber(tx, "bill", out.date);
        const [b] = await tx
          .insert(schema.bills)
          .values({
            number,
            kind: "opening",
            supplierId: contact.id,
            supplierRef: out.number,
            billDate: out.date,
            termsDays: out.termsDays,
            dueDate: out.dueDate,
            category: "opening",
            subtotal: amount,
            total: amount,
            notes: out.reference,
            createdBy: user.id,
          })
          .returning({ id: schema.bills.id });
        await tx.insert(schema.billItems).values({ billId: b.id, description: "Still owed from the old system", qty: 1, unitCost: amount, taxCode: NO_VAT });
        did.push({ t: "bill", id: b.id });
      }
      n.papers++;
      n.owed = exact(n.owed + amount);
    }
    made.set(id, did);
  }
  return { made, result: n };
}

/** A trial balance is only kept here. It is booked with the opening entry (agreement.ts), once everything agrees. */
async function trialBalance(tx: Tx, access: Access, rows: Rows<TbOut>): Promise<Done> {
  await assertOpeningOpen(tx, access.orgId);
  // a newer one takes the place of the last
  await tx
    .update(B)
    .set({ status: "undone", undoneAt: new Date() })
    .where(and(eq(B.organizationId, access.orgId), eq(B.kind, "trial_balance"), eq(B.status, "done")));
  const list = ready(rows);
  for (const { id, out } of list)
    await tx
      .update(R)
      .set({ edits: sql`${R.edits} || ${JSON.stringify({ goesTo: String(out.accountId) })}::jsonb` })
      .where(eq(R.id, id));
  const S = schema.accountingSettings;
  const map = Object.fromEntries(list.map((r) => [r.out.name, r.out.accountId]));
  await tx
    .update(S)
    .set({ openingMap: sql`${S.openingMap} || ${JSON.stringify(map)}::jsonb`, updatedAt: new Date(), updatedBy: access.user.id })
    .where(eq(S.organizationId, access.orgId));
  return { made: new Map(), result: { accounts: list.length } };
}

function write(tx: Tx, access: Access, b: Batch, rows: Rows<unknown>, ctx: CheckContext): Promise<Done> {
  switch (b.kind) {
    case "customers":
    case "suppliers":
      return contacts(tx, rows as Rows<ContactOut>);
    case "items":
      return items(tx, access, rows as Rows<ItemOut>);
    case "stock":
      return stock(tx, access, rows as Rows<StockOut>, ctx);
    case "receivables":
      return openPapers(tx, access, "customer", rows as Rows<OpenOut>);
    case "payables":
      return openPapers(tx, access, "supplier", rows as Rows<OpenOut>);
    case "trial_balance":
      return trialBalance(tx, access, rows as Rows<TbOut>);
  }
}

/** Brings the file in, or with `test` only says what would happen. */
export async function runImport(access: Access, batchId: number, test: boolean): Promise<ImportResult> {
  try {
    return await withOrg(access.orgId, async (tx) => {
      const b = await getBatch(tx, access, batchId, true);
      if (b.status !== "open") throw new UserError("This file was brought in already.");
      const { rows, missing, ctx } = await checkBatch(tx, access, b);
      if (missing.length) throw new UserError(`Choose the column for: ${missing.join(", ")}.`);
      if (KINDS[b.kind].books && !ctx.start) throw new UserError("Choose the day your books start first.");
      const bad = rows.filter((r) => r.state === "bad").length;
      if (bad) throw new UserError(`${bad} row${bad === 1 ? " needs" : "s need"} your attention first. Put them right, or skip them.`);
      if (!rows.some((r) => r.out)) throw new UserError("There is nothing new to bring in from this file.");
      const { made, result: did } = await write(tx, access, b, rows, ctx);
      const result: ImportResult = { ...did, kept: rows.filter((r) => r.does === "none" && r.state === "note").length, skipped: rows.filter((r) => r.state === "skip").length };
      if (test) throw new TestRun(result);
      for (const [id, list] of made) if (list.length) await tx.update(R).set({ made: list }).where(eq(R.id, id));
      await tx.update(B).set({ status: "done", result, doneBy: access.user.id, doneAt: new Date() }).where(eq(B.id, b.id));
      await audit(tx, { userId: access.user.id, orgId: access.orgId, action: "import.run", entity: "import_batch", entityId: b.id, summary: `${KINDS[b.kind].label} brought in from ${b.fileName}`, after: { kind: b.kind, ...result } });
      return result;
    });
  } catch (e) {
    if (e instanceof TestRun) return e.result;
    throw e;
  }
}
