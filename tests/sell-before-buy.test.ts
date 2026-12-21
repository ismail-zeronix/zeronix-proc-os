import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adminQuery, createTestOrg, dropTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
/** Everything here runs for a throwaway organisation, so Zeronix's books and stock are never touched. */
const mockOrg = vi.hoisted(() => ({ id: 0 }));
// every query of the test runs in the throwaway organisation once it exists (runAsOrg still wins, as in the app)
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("selling before buying: sale lines wait for their bill (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let P: typeof import("@/app/(app)/bills/actions");
  let A: typeof import("@/app/(app)/invoices/actions");
  let W: typeof import("@/lib/inventory/waiting");
  let CB: typeof import("@/app/(app)/bills/correct-actions");
  let CI: typeof import("@/app/(app)/invoices/correct-actions");
  let IA: typeof import("@/app/(app)/items/actions");

  const tag = `ZZSBB${Date.now()}`;
  let orgId = 0;
  let accountant = 0;
  let supplierId = 0;
  let companyId = 0;
  let today = "";
  let ref = 0;
  let saved: { key: string; value: string }[] = [];
  const SETTING_KEYS = ["invoice_prefix", "invoice_next_number", "invoice_digits", "quote_trn"];

  const as = async (id: number) => {
    cookieValue = await new SignJWT({ name: `${tag}-${id}`, email: `${tag}-${id}@example.test`, role: "sales", sv: 1 })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const bill = (lines: { description?: string; qty: number; unitCost: number; itemId?: number | null; serials?: string[]; invoiceItemId?: number | null }[], category = "cogs") =>
    P.createBill({ supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category, lines: lines.map((l) => ({ description: l.description ?? "Goods", ...l })), vatPct: 5 });
  const invoice = (lines: { description?: string; qty: number; unitPrice: number; itemId?: number | null; serials?: string[] }[]) =>
    A.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: lines.map((l) => ({ description: "Goods", lineKind: "product", ...l })) });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    P = await import("@/app/(app)/bills/actions");
    A = await import("@/app/(app)/invoices/actions");
    W = await import("@/lib/inventory/waiting");
    CB = await import("@/app/(app)/bills/correct-actions");
    CI = await import("@/app/(app)/invoices/correct-actions");
    IA = await import("@/app/(app)/items/actions");

    const S = await import("@/lib/ledger/setup");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    mockOrg.id = orgId;
    await S.ledgerReady(orgId);
    // a new company stops sales beyond stock; this file checks the other way first (the block has its own test below)
    await db.update(schema.accountingSettings).set({ negativeStock: "allow" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await db.update(schema.accountingSettings).set({ cutoverDate: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    mockOrg.id = orgId;
    accountant = (await db.insert(schema.users).values({ name: `${tag}-acc`, email: `${tag}-acc@example.test`, passwordHash: "x", role: "accountant" }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: accountant, day: today });
    supplierId = (await db.insert(schema.contacts).values({ organizationId: orgId, name: `${tag} Supplier`, nameNorm: `${tag} Supplier`.toLowerCase() }).returning({ id: schema.contacts.id }))[0].id;
    companyId = (await db.insert(schema.contacts).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, region: "Dubai" }).returning({ id: schema.contacts.id }))[0].id;
    saved = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    for (const [key, value] of [["invoice_prefix", `${tag}-`], ["invoice_next_number", "1"], ["invoice_digits", "3"], ["quote_trn", "100000000000003"]] as const)
      await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value } });
    await as(accountant);
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await db.delete(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    if (saved.length) await db.insert(schema.settings).values(saved);
    if (!orgId) return;
    const { sql } = D;
    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL app.ledger_maintenance = 'on'`);
      await tx.execute(sql`DELETE FROM stock_move_serials WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM stock_serials WHERE organization_id = ${orgId}`);
      await tx.execute(sql`UPDATE stock_moves SET settles_move_id = NULL, return_of_move_id = NULL WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM stock_moves WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM journal_lines WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM journal_entries WHERE organization_id = ${orgId} AND reversal_of_id IS NOT NULL`);
      await tx.execute(sql`DELETE FROM journal_entries WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM debit_notes WHERE bill_id IN (SELECT id FROM bills WHERE supplier_id = ${supplierId})`);
      await tx.execute(sql`DELETE FROM supplier_payment_allocations WHERE bill_id IN (SELECT id FROM bills WHERE supplier_id = ${supplierId})`);
      await tx.execute(sql`DELETE FROM bills WHERE supplier_id = ${supplierId}`);
      await tx.execute(sql`DELETE FROM credit_notes WHERE invoice_id IN (SELECT id FROM invoices WHERE company_id = ${companyId})`);
      await tx.execute(sql`DELETE FROM invoices WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM tasks WHERE created_by = ${accountant}`);
      await tx.execute(sql`DELETE FROM activities WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM contacts WHERE id = ${companyId}`);
      await tx.execute(sql`DELETE FROM contacts WHERE id = ${supplierId}`);
      await tx.execute(sql`DELETE FROM stock_adjustments WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM items WHERE organization_id = ${orgId}`);
      await adminQuery("DELETE FROM audit_log WHERE user_id = $1", [accountant]);
      await tx.execute(sql`DELETE FROM attendance_punches WHERE user_id = ${accountant}`);
      await tx.execute(sql`DELETE FROM users WHERE id = ${accountant}`);
      await adminQuery("DELETE FROM audit_log WHERE organization_id = $1", [orgId]);
      for (const t of ["tax_code_components", "tax_codes", "bank_accounts", "accounts", "accounting_settings", "doc_series"]) await tx.execute(sql.raw(`DELETE FROM ${t} WHERE organization_id = ${orgId}`));
    });
    await dropTestOrg(orgId);
  });

  const viewer = () => ({ id: accountant, seesAll: true });
  const why = (version = 0) => ({ reason: "typed wrong", version });
  const invLines = (invoiceId: number) => db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, invoiceId));
  const billLines = (billId: number) => db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, billId));
  const lineOf = async (invoiceId: number, description: string) => (await invLines(invoiceId)).find((l) => l.description === description)!;
  let cable = 0;
  let mouse = 0;
  let inv1 = 0;
  let inv2 = 0;

  it("a mixed invoice: the typed product and the item not kept in stock wait for a bill; stock and services do not", async () => {
    await db.update(schema.accountingSettings).set({ stockStart: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    cable = (await IA.saveItem({ name: `${tag} HDMI cable`, trackStock: false })).id;
    mouse = (await IA.saveItem({ name: `${tag} Mouse`, trackStock: true, salePrice: 50 })).id;
    await bill([{ qty: 2, unitCost: 20, itemId: mouse }]);
    inv1 = (
      await invoice([
        { description: "Mouse", qty: 3, unitPrice: 50, itemId: mouse },
        { description: "HDMI cable", qty: 4, unitPrice: 30, itemId: cable },
        { description: "Lenovo dock 40AY0090", qty: 2, unitPrice: 600 },
        { description: "Fitting", qty: 1, unitPrice: 100 },
      ].map((l) => (l.description === "Fitting" ? { ...l, lineKind: "service" } : l)))
    ).id;
    const supply = Object.fromEntries((await invLines(inv1)).map((l) => [l.description, l.supply]));
    expect(supply).toEqual({ Mouse: "stock", "HDMI cable": "buy", "Lenovo dock 40AY0090": "buy", Fitting: "stock" });
    const waiting = await W.waitingLines(viewer(), { invoiceId: inv1 });
    const by = Object.fromEntries(waiting.map((l) => [l.description, [l.kind, l.qty]]));
    // the mouse is short by 1 (2 in stock, 3 sold): it waits as a stock item, filled by the next bill of mice
    expect(by).toEqual({ Mouse: ["short", 1], "HDMI cable": ["buy", 4], "Lenovo dock 40AY0090": ["buy", 2] });
  });

  it("one bill covers lines of two invoices; each invoice counts only its own lines' cost", async () => {
    inv2 = (await invoice([{ description: "HDMI cable", qty: 6, unitPrice: 30, itemId: cable }])).id;
    const c1 = await lineOf(inv1, "HDMI cable");
    const c2 = await lineOf(inv2, "HDMI cable");
    const b = await bill([
      { description: "HDMI cable", qty: 4, unitCost: 10, itemId: cable, invoiceItemId: c1.id },
      { description: "HDMI cable", qty: 6, unitCost: 10, itemId: cable, invoiceItemId: c2.id },
    ]);
    const [row] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id));
    // two sales: the bill is bought for no one invoice on its header
    expect(row.invoiceId).toBeNull();
    const PD = await import("@/lib/purchases-data");
    expect((await PD.invoiceCosts(inv1)).bills.map((x) => [x.number, x.cost, x.shared])).toEqual([[b.number, 40, true]]);
    expect((await PD.invoiceCosts(inv2)).bills.map((x) => x.cost)).toEqual([60]);
    expect((await W.waitingLines(viewer(), { invoiceId: inv2 })).length).toBe(0);
    expect((await W.waitingLines(viewer(), { invoiceId: inv1 })).map((l) => l.description).sort()).toEqual(["Lenovo dock 40AY0090", "Mouse"]);
  });

  let dockBill = 0;
  it("a bill for one invoice's lines fills its 'bought for'; billing more than was sold, another item or a stock line is refused", async () => {
    const dock = await lineOf(inv1, "Lenovo dock 40AY0090");
    const mouseLine = await lineOf(inv1, "Mouse");
    await expect(bill([{ description: "Lenovo dock", qty: 3, unitCost: 410, invoiceItemId: dock.id }])).rejects.toThrow(/can cover 2 more/);
    await expect(bill([{ description: "Mouse", qty: 1, unitCost: 20, itemId: mouse, invoiceItemId: mouseLine.id }])).rejects.toThrow(/comes from stock/);
    await expect(bill([{ description: "Cable", qty: 1, unitCost: 10, itemId: cable, invoiceItemId: (await lineOf(inv2, "HDMI cable")).id }])).rejects.toThrow(/can cover 0 more/);
    const b = await bill([{ description: "Lenovo dock", qty: 2, unitCost: 410, invoiceItemId: dock.id }]);
    dockBill = b.id;
    const [row] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id));
    expect(row.invoiceId).toBe(inv1);
    expect((await W.waitingLines(viewer(), { invoiceId: inv1 })).map((l) => l.description)).toEqual(["Mouse"]);
  });

  it("the invoice cannot drop or shrink a line a bill covers; the bill can drop its link, and the line waits again", async () => {
    const ls = await invLines(inv1);
    const [inv] = await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, inv1));
    const form = { companyId, issueDate: inv.issueDate, termsDays: 0, customerAddress: "Dubai", vatPct: 5 };
    const keep = ls.sort((a, b) => a.position - b.position).map((l) => ({ id: l.id, description: l.description, lineKind: l.lineKind, qty: l.qty, unitPrice: l.unitPrice, itemId: l.itemId }));
    await expect(CI.editInvoice(inv1, { ...form, lines: keep.map((l) => (l.description.startsWith("Lenovo") ? { ...l, qty: 1 } : l)) }, why())).rejects.toThrow(/cannot go below that/);
    await expect(CI.editInvoice(inv1, { ...form, lines: keep.filter((l) => !l.description.startsWith("Lenovo")) }, why())).rejects.toThrow(/so the line stays/);
    const [bl] = await billLines(dockBill);
    const [b] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, dockBill));
    await CB.editBill(dockBill, { supplierId, supplierRef: b.supplierRef, billDate: b.billDate, termsDays: 30, category: "cogs", vatPct: 5, invoiceId: inv1, lines: [{ id: bl.id, description: bl.description, qty: 2, unitCost: 410, invoiceItemId: null }] }, why());
    expect((await billLines(dockBill))[0].invoiceItemId).toBeNull();
    expect((await W.waitingLines(viewer(), { invoiceId: inv1 })).map((l) => l.description).sort()).toEqual(["Lenovo dock 40AY0090", "Mouse"]);
  });

  it("the next bill of a stock item fills the short sale; nothing waits", async () => {
    await bill([{ description: "Mouse", qty: 5, unitCost: 20, itemId: mouse }]);
    const dock = await lineOf(inv1, "Lenovo dock 40AY0090");
    await bill([{ description: "Lenovo dock", qty: 2, unitCost: 400, invoiceItemId: dock.id }]);
    expect(await W.waitingLines(viewer(), { invoiceId: inv1 })).toEqual([]);
    expect((await W.waitingCount(viewer())).lines).toBe(0);
  });
});
