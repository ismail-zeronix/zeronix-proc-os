import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import type { Access } from "@/lib/auth/session";
import { deleteContact, dropCustomer, dropSupplier } from "@/lib/contacts/save";
import { undoStockStartTx } from "@/lib/inventory/start";
import { assertOpeningOpen } from "@/lib/ledger/documents";
import { withOrg } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { KINDS } from "./kinds";
import { getBatch } from "./load";
import type { ImportMade } from "./made";

/** Taking an import back: everything it made goes, or (when something uses a part of it) nothing does. */

const LIST = (ids: number[]) => sql`(${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`;

/** What stands in the way, in words: the first few, then how many more. */
function refuse(why: string[]): void {
  if (!why.length) return;
  const more = why.length > 3 ? ` And ${why.length - 3} more.` : "";
  throw new UserError(`This import can no longer be taken back. ${why.slice(0, 3).join(" ")}${more}`);
}

export async function undoImport(access: Access, batchId: number): Promise<void> {
  const B = schema.importBatches;
  const R = schema.importRows;
  await withOrg(access.orgId, async (tx) => {
    const b = await getBatch(tx, access, batchId, true);
    if (b.status !== "done") throw new UserError("This import was taken back already.");
    // what is in the opening entry can only change while that entry is not posted
    if (b.kind === "receivables" || b.kind === "payables" || b.kind === "trial_balance") await assertOpeningOpen(tx, access.orgId);
    if (b.kind === "stock") await undoStockStartTx(tx, access.orgId, access.user.id, "Import taken back");
    else {
      const rows = await tx.select({ made: R.made }).from(R).where(eq(R.batchId, b.id)).orderBy(desc(R.id));
      const made = rows.flatMap((r) => r.made);
      const strict = b.kind === "customers" || b.kind === "suppliers";
      await papersBack(tx, made);
      await itemsBack(tx, made);
      await contactsBack(tx, made, strict);
    }
    await tx.update(B).set({ status: "undone", undoneAt: new Date() }).where(eq(B.id, b.id));
    await audit(tx, { userId: access.user.id, orgId: access.orgId, action: "import.undo", entity: "import_batch", entityId: b.id, summary: `${KINDS[b.kind].label} from ${b.fileName} taken back` });
  });
}

const madeOf = (made: ImportMade[], t: ImportMade["t"]) => made.filter((m) => m.t === t).map((m) => m.id);

async function papersBack(tx: Tx, made: ImportMade[]): Promise<void> {
  const why: string[] = [];
  for (const [t, table, key, alloc] of [
    ["invoice", sql`invoices`, sql`invoice_id`, sql`payment_allocations`],
    ["bill", sql`bills`, sql`bill_id`, sql`supplier_payment_allocations`],
  ] as const) {
    const ids = madeOf(made, t);
    if (!ids.length) continue;
    const used = await tx.execute<{ number: string }>(sql`SELECT d.number FROM ${table} d WHERE d.id IN ${LIST(ids)} AND EXISTS (SELECT 1 FROM ${alloc} a WHERE a.${key} = d.id) ORDER BY d.id`);
    why.push(...used.rows.map((x) => `${x.number} has payments.`));
  }
  for (const [t, table, alloc, back] of [
    ["receipt", sql`payments`, sql`payment_allocations`, sql`payment_id`],
    ["voucher", sql`supplier_payments`, sql`supplier_payment_allocations`, sql`supplier_payment_id`],
  ] as const) {
    const ids = madeOf(made, t);
    if (!ids.length) continue;
    const used = await tx.execute<{ number: string }>(
      sql`SELECT p.number FROM ${table} p WHERE p.id IN ${LIST(ids)} AND (EXISTS (SELECT 1 FROM ${alloc} a WHERE a.payment_id = p.id) OR EXISTS (SELECT 1 FROM advance_refunds r WHERE r.${back} = p.id)) ORDER BY p.id`,
    );
    why.push(...used.rows.map((x) => `The advance ${x.number} was used.`));
  }
  refuse(why);
  const gone = { invoice: schema.invoices, bill: schema.bills, receipt: schema.payments, voucher: schema.supplierPayments } as const;
  for (const t of ["invoice", "bill", "receipt", "voucher"] as const) {
    const ids = madeOf(made, t);
    if (ids.length) await tx.delete(gone[t]).where(inArray(gone[t].id, ids));
  }
}

async function itemsBack(tx: Tx, made: ImportMade[]): Promise<void> {
  const I = schema.items;
  const ids = madeOf(made, "item");
  if (ids.length) {
    const uses = ["stock_moves", "stock_adjustment_lines", "deal_items", "quote_items", "sales_order_items", "invoice_items", "credit_note_items", "purchase_order_items", "bill_items", "debit_note_items"];
    const any = sql.join(
      uses.map((t) => sql`EXISTS (SELECT 1 FROM ${sql.identifier(t)} x WHERE x.item_id = i.id)`),
      sql` OR `,
    );
    const used = await tx.execute<{ sku: string }>(sql`SELECT i.sku FROM items i WHERE i.id IN ${LIST(ids)} AND (${any}) ORDER BY i.sku`);
    refuse(used.rows.map((x) => `${x.sku} is in stock or on a paper.`));
    await tx.delete(I).where(inArray(I.id, ids));
  }
  const why: string[] = [];
  for (const m of made) {
    if (m.t !== "changed") continue;
    const [now] = await tx.select({ sku: I.sku, at: I.updatedAt }).from(I).where(eq(I.id, m.id)).for("update");
    if (!now) continue;
    if (now.at.toISOString() !== m.at) why.push(`${now.sku} was changed again since.`);
    else
      await tx
        .update(I)
        .set({ ...m.was, updatedAt: new Date() })
        .where(eq(I.id, m.id));
  }
  refuse(why);
}

/** `strict`: the contacts are what was imported, so one in use stops it. One added along with papers simply stays when it is used since. */
async function contactsBack(tx: Tx, made: ImportMade[], strict: boolean): Promise<void> {
  const C = schema.contacts;
  const ids = madeOf(made, "contact");
  if (ids.length) {
    const used = await tx.execute<{ id: number; name: string; what: string }>(sql`
      SELECT c.id, c.name, x.what FROM contacts c, LATERAL (
        SELECT 'a deal' AS what FROM deals WHERE company_id = c.id UNION ALL SELECT 'a quote' FROM quotes WHERE company_id = c.id
        UNION ALL SELECT 'an order' FROM sales_orders WHERE company_id = c.id UNION ALL SELECT 'an invoice' FROM invoices WHERE company_id = c.id
        UNION ALL SELECT 'a payment' FROM payments WHERE company_id = c.id UNION ALL SELECT 'a bill' FROM bills WHERE supplier_id = c.id
        UNION ALL SELECT 'a payment' FROM supplier_payments WHERE supplier_id = c.id
        UNION ALL SELECT 'a journal' FROM journal_lines WHERE party_type IS NOT NULL AND party_id = c.id LIMIT 1) x
      WHERE c.id IN ${LIST(ids)} ORDER BY c.name`);
    if (strict) refuse(used.rows.map((x) => `${x.name} has ${x.what}.`));
    const keep = new Set(used.rows.map((x) => x.id));
    for (const id of ids) if (!keep.has(id)) await deleteContact(tx, id);
  }
  const why: string[] = [];
  for (const t of ["customer", "supplier"] as const)
    for (const id of madeOf(made, t)) {
      try {
        await (t === "customer" ? dropCustomer(tx, id) : dropSupplier(tx, id));
      } catch (e) {
        if (!(e instanceof UserError)) throw e;
        const [c] = await tx.select({ name: C.name }).from(C).where(eq(C.id, id));
        if (strict) why.push(`${c?.name ?? "A contact"}: ${e.message}`);
      }
    }
  refuse(why);
}

/** Puts away a file that was not brought in. */
export async function dropBatch(access: Access, batchId: number): Promise<void> {
  await withOrg(access.orgId, async (tx) => {
    const b = await getBatch(tx, access, batchId, true);
    if (b.status !== "open") throw new UserError("This file was brought in already. Take the import back instead.");
    const B = schema.importBatches;
    await tx.delete(B).where(and(eq(B.id, b.id), eq(B.organizationId, access.orgId)));
  });
}
