import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
/** Everything here runs for a throwaway organisation, so Zeronix's books and stock are never touched. */
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/lib/org", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/org")>();
  return { ...real, currentOrgId: async () => mockOrg.id || real.DEFAULT_ORG_ID };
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

describe.skipIf(!live)("item stock moves with bills, invoices and notes (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let A: typeof import("@/app/(app)/accounts/actions");
  let N: typeof import("@/app/(app)/accounts/note-actions");
  let IA: typeof import("@/app/(app)/sales/items/item-actions");
  let E: typeof import("@/lib/inventory/engine");
  const tag = `ZZSTK${Date.now()}`;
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
  /** An account's balance (debit − credit) in the throwaway books. */
  const balance = async (key: string) =>
    Number(
      (
        await db.execute<{ b: number }>(
          D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`,
        )
      ).rows[0].b,
    );
  const item = async (id: number) => (await db.select().from(schema.items).where(D.eq(schema.items.id, id)))[0];
  const bill = (lines: { description?: string; qty: number; unitCost: number; itemId?: number | null; serials?: string[] }[], category = "cogs") =>
    P.createBill({ supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category, lines: lines.map((l) => ({ description: l.description ?? "Goods", ...l })), vatPct: 5 });
  const invoice = (lines: { description?: string; qty: number; unitPrice: number; itemId?: number | null; serials?: string[] }[]) =>
    A.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: lines.map((l) => ({ description: "Goods", lineKind: "product", ...l })) });
  const linesOf = async (table: "invoiceItems" | "billItems", parent: number) =>
    table === "invoiceItems" ? db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, parent)) : db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, parent));

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    P = await import("@/app/(app)/accounts/purchase-actions");
    A = await import("@/app/(app)/accounts/actions");
    N = await import("@/app/(app)/accounts/note-actions");
    IA = await import("@/app/(app)/sales/items/item-actions");
    E = await import("@/lib/inventory/engine");
    const S = await import("@/lib/ledger/setup");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await db.insert(schema.organizations).values({ name: tag, businessType: "trader" }).returning({ id: schema.organizations.id }))[0].id;
    await S.ledgerReady(orgId);
    await db.update(schema.accountingSettings).set({ cutoverDate: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    mockOrg.id = orgId;
    accountant = (await db.insert(schema.users).values({ name: `${tag}-acc`, email: `${tag}-acc@example.test`, passwordHash: "x", role: "sales", apps: ["accounts", "sales"] }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: accountant, day: today });
    supplierId = (await db.insert(schema.suppliers).values({ organizationId: orgId, name: `${tag} Supplier`, termsDays: 30 }).returning({ id: schema.suppliers.id }))[0].id;
    companyId = (await db.insert(schema.companies).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, emirate: "Dubai" }).returning({ id: schema.companies.id }))[0].id;
    saved = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    for (const [key, value] of [["invoice_prefix", `${tag}-`], ["invoice_next_number", "1"], ["invoice_digits", "3"], ["quote_trn", "100000000000003"]] as const)
      await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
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
      await tx.execute(sql`DELETE FROM supplier_payments WHERE supplier_id = ${supplierId}`);
      await tx.execute(sql`DELETE FROM bills WHERE supplier_id = ${supplierId}`);
      await tx.execute(sql`DELETE FROM credit_notes WHERE invoice_id IN (SELECT id FROM invoices WHERE company_id = ${companyId})`);
      await tx.execute(sql`DELETE FROM invoices WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM sales_orders WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM quotes WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM tasks WHERE created_by = ${accountant}`);
      await tx.execute(sql`DELETE FROM activities WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM deals WHERE company_id = ${companyId}`);
      await tx.execute(sql`DELETE FROM companies WHERE id = ${companyId}`);
      await tx.execute(sql`DELETE FROM suppliers WHERE id = ${supplierId}`);
      await tx.execute(sql`DELETE FROM stock_adjustments WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM items WHERE organization_id = ${orgId}`);
      await tx.execute(sql`DELETE FROM audit_log WHERE user_id = ${accountant}`);
      await tx.execute(sql`DELETE FROM attendance_punches WHERE user_id = ${accountant}`);
      await tx.execute(sql`DELETE FROM users WHERE id = ${accountant}`);
      for (const t of ["document_revisions", "tax_code_components", "tax_codes", "bank_accounts", "accounts", "accounting_settings", "doc_series", "audit_log"]) await tx.execute(sql.raw(`DELETE FROM ${t} WHERE organization_id = ${orgId}`));
      await tx.execute(sql`DELETE FROM organizations WHERE id = ${orgId}`);
    });
  });

  let laptop = 0;
  let b1 = 0;

  it("moves nothing before stock starts, and only lines of items that track stock", async () => {
    laptop = (await IA.saveItem({ name: `${tag} Laptop`, trackStock: true, salePrice: 1500 })).id;
    const before = await bill([{ qty: 2, unitCost: 1000, itemId: laptop }]);
    expect((await item(laptop)).onHand).toBe(0);
    await asAdmin(() => P.voidBill(before.id, "made before the start"));
    await db.update(schema.accountingSettings).set({ stockStart: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const plain = (await IA.saveItem({ name: `${tag} Cable`, trackStock: false })).id;
    const b = await bill([{ qty: 5, unitCost: 10, itemId: plain }]);
    expect((await item(plain)).onHand).toBe(0);
    expect(await E.movesOf(db as never, orgId, "bill", b.id)).toHaveLength(0);
  });

  it("a bill brings stock in at its cost; the cost moves from Inventory into item stock", async () => {
    const inv0 = await balance("inventory");
    b1 = (await bill([{ qty: 2, unitCost: 1000, itemId: laptop }, { description: "Typed by hand", qty: 1, unitCost: 300 }])).id;
    expect(await item(laptop)).toMatchObject({ onHand: 2, stockValue: 2000, avgCost: 1000 });
    // the line typed by hand came into item stock too, as a one-off item
    expect(await balance("inventory_items")).toBe(2300);
    expect(Math.round((await balance("inventory")) - inv0)).toBe(0);
    const typed = (await linesOf("billItems", b1)).find((l) => l.description === "Typed by hand")!;
    expect(await item(typed.itemId!)).toMatchObject({ oneOff: true, onHand: 1, stockValue: 300, name: "Typed by hand" });
    await bill([{ qty: 1, unitCost: 1300, itemId: laptop }]);
    expect(await item(laptop)).toMatchObject({ onHand: 3, stockValue: 3300, avgCost: 1100 });
  });

  it("an invoice takes stock out at average cost into cost of goods sold", async () => {
    const cogs0 = await balance("cogs");
    await invoice([{ qty: 2, unitPrice: 1500, itemId: laptop }]);
    expect(await item(laptop)).toMatchObject({ onHand: 1, stockValue: 1100 });
    expect(Math.round((await balance("cogs")) - cogs0)).toBe(2200);
    expect(await balance("inventory_items")).toBe(1100 + 300);
  });

  let short = 0;
  it("selling beyond stock is allowed: the extra units wait for their cost, and the next bill gives it", async () => {
    const cogs0 = await balance("cogs");
    short = (await invoice([{ qty: 3, unitPrice: 1500, itemId: laptop }])).id;
    expect(await item(laptop)).toMatchObject({ onHand: -2, stockValue: 0 });
    expect(Math.round((await balance("cogs")) - cogs0)).toBe(1100);
    expect((await E.rebuildItem(db as never, orgId, laptop)).uncosted).toBe(2);
    await bill([{ qty: 2, unitCost: 1200, itemId: laptop }]);
    expect(await item(laptop)).toMatchObject({ onHand: 0, stockValue: 0 });
    expect(Math.round((await balance("cogs")) - cogs0)).toBe(1100 + 2400);
    expect((await E.rebuildItem(db as never, orgId, laptop)).uncosted).toBe(0);
    // the cost of those units is posted under the invoice that sold them
    const settles = await db.execute<{ n: number }>(D.sql`SELECT count(*)::int n FROM journal_entries WHERE organization_id = ${orgId} AND source_type = 'invoice' AND source_id = ${short} AND purpose LIKE 'settle:%'`);
    expect(Number(settles.rows[0].n)).toBe(1);
  });

  it("units coming back on a credit note are stock again at what they cost", async () => {
    await bill([{ qty: 2, unitCost: 1000, itemId: laptop }]);
    const inv = await invoice([{ qty: 2, unitPrice: 1500, itemId: laptop }]);
    expect((await item(laptop)).onHand).toBe(0);
    const [line] = await linesOf("invoiceItems", inv.id);
    await N.createCreditNote(inv.id, { issueDate: today, reason: "One laptop returned", goodsBack: true, lines: [{ itemId: line.id, qty: 1, unitPrice: 1500 }] });
    expect(await item(laptop)).toMatchObject({ onHand: 1, stockValue: 1000 });
    // a second note cannot bring back more than was sold
    await N.createCreditNote(inv.id, { issueDate: today, reason: "Rest", goodsBack: true, lines: [{ itemId: line.id, qty: 1, unitPrice: 1500, qtyBack: 5 }] });
    expect((await item(laptop)).onHand).toBe(2);
  });

  it("blocks an invoice that sells more than is in stock when the company says so", async () => {
    await db.update(schema.accountingSettings).set({ negativeStock: "block" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await expect(invoice([{ qty: 5, unitPrice: 1500, itemId: laptop }])).rejects.toThrow(/Only 2 pcs/);
    expect((await item(laptop)).onHand).toBe(2);
    await db.update(schema.accountingSettings).set({ negativeStock: "allow" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
  });

  it("goods sent back on a debit note leave stock at average cost; a price cut alone moves none", async () => {
    const b = await bill([{ qty: 2, unitCost: 1000, itemId: laptop }]);
    expect(await item(laptop)).toMatchObject({ onHand: 4, stockValue: 4000 });
    const [line] = await linesOf("billItems", b.id);
    await N.createDebitNote(b.id, { issueDate: today, reason: "Discount", lines: [{ itemId: line.id, qty: 1, unitPrice: 100 }] });
    expect((await item(laptop)).onHand).toBe(4);
    await N.createDebitNote(b.id, { issueDate: today, reason: "Faulty unit back", goodsBack: true, lines: [{ itemId: line.id, qty: 1, unitPrice: 900 }] });
    expect(await item(laptop)).toMatchObject({ onHand: 3, stockValue: 3000 });
    // cannot send back what is not in stock
    await expect(N.createDebitNote(b.id, { issueDate: today, reason: "Too many", goodsBack: true, lines: [{ itemId: line.id, qty: 10, unitPrice: 10 }] })).rejects.toThrow(/Only 3 pcs/);
  });

  it("a bill cannot be voided once its units were sold from stock", async () => {
    await expect(asAdmin(() => P.voidBill(b1, "wrong"))).rejects.toThrow(/sold from stock or sent back since/);
    const mouse = (await IA.saveItem({ name: `${tag} Mouse`, trackStock: true })).id;
    const b = await bill([{ qty: 4, unitCost: 25, itemId: mouse }]);
    expect((await item(mouse)).onHand).toBe(4);
    await asAdmin(() => P.voidBill(b.id, "entered twice"));
    expect(await item(mouse)).toMatchObject({ onHand: 0, stockValue: 0 });
    // its stock switches are fixed once it has moved
    await expect(IA.saveItem({ id: mouse, name: `${tag} Mouse`, trackStock: false })).rejects.toThrow(/stock moves/);
  });

  it("tracks serial numbers from the supplier to the customer, even sold before they are received", async () => {
    const server = (await IA.saveItem({ name: `${tag} Server`, trackStock: true, trackSerials: true })).id;
    await bill([{ qty: 2, unitCost: 5000, itemId: server, serials: ["SN-1", "SN-2"] }]);
    await expect(bill([{ qty: 1, unitCost: 5000, itemId: server, serials: ["sn-1"] }])).rejects.toThrow(/sn-1/);
    // optional, but never more than one per unit
    await expect(bill([{ qty: 1, unitCost: 5000, itemId: server, serials: ["SN-7", "SN-8"] }])).rejects.toThrow(/2 serial numbers for 1 unit/);
    await invoice([{ qty: 1, unitPrice: 7000, itemId: server, serials: ["SN-1"] }]);
    await expect(invoice([{ qty: 1, unitPrice: 7000, itemId: server, serials: ["SN-1"] }])).rejects.toThrow(/sold/);
    // back-to-back: sold first, the bill comes later
    await invoice([{ qty: 2, unitPrice: 7000, itemId: server, serials: ["SN-2", "SN-9"] }]);
    await bill([{ qty: 1, unitCost: 5200, itemId: server, serials: ["SN-9"] }]);
    const rows = await db.select({ s: schema.stockSerials.serial, status: schema.stockSerials.status, received: schema.stockSerials.receivedMoveId }).from(schema.stockSerials).where(D.eq(schema.stockSerials.itemId, server)).orderBy(schema.stockSerials.serial);
    expect(rows.map((r) => [r.s, r.status, !!r.received])).toEqual([
      ["SN-1", "sold", true],
      ["SN-2", "sold", true],
      ["SN-9", "sold", true],
    ]);
    expect(await item(server)).toMatchObject({ onHand: 0, stockValue: 0 });
  });

  it("an adjustment counts stock in and writes it off, against stock adjustments", async () => {
    const { takeSeriesNumber } = await import("@/lib/doc-numbers");
    const SD = await import("@/lib/ledger/stock-docs");
    const adj0 = await balance("stock_adjustments");
    await db.transaction(async (tx) => {
      const { number } = await takeSeriesNumber(tx, { orgId, key: "stock_adjustment", prefix: "SA" });
      const [a] = await tx.insert(schema.stockAdjustments).values({ organizationId: orgId, number, date: today, kind: "count", reason: "test" }).returning({ id: schema.stockAdjustments.id });
      // counted 5 where 3 are on hand: 2 more, at the average
      await tx.insert(schema.stockAdjustmentLines).values({ organizationId: orgId, adjustmentId: a.id, itemId: laptop, qty: 0, countedQty: 5 });
      await SD.postAdjustmentDoc(tx, orgId, a.id, accountant);
    });
    expect(await item(laptop)).toMatchObject({ onHand: 5, stockValue: 5000 });
    expect(Math.round((await balance("stock_adjustments")) - adj0)).toBe(-2000);
  });

  it("a paid bill whose items are in stock can still be moved to a project: they leave general stock, and come back when it moves off", async () => {
    const reader = (await IA.saveItem({ name: `${tag} Face reader`, trackStock: true })).id;
    const b = await bill([{ qty: 3, unitCost: 100, itemId: reader }], "services");
    await P.recordSupplierPayment(b.id, { paidOn: today, amount: 315, method: "cash", reference: "", notes: "" });
    const [deal] = await db.insert(schema.deals).values({ title: `${tag} Biometric`, companyId, stage: "won", kind: "project", ownerId: accountant }).returning({ id: schema.deals.id });
    /** The project's profit in the ledger: its income less its costs. */
    const projectProfit = async () =>
      Number((await db.execute<{ p: number }>(D.sql`SELECT coalesce(sum(l.credit - l.debit), 0)::float p FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND l.deal_id = ${deal.id} AND a.type IN ('income', 'expense')`)).rows[0].p);
    await expect(P.moveBillSale(b.id, { projectDealId: deal.id, reason: "for the project" })).rejects.toThrow(/Admin/);
    await db.update(schema.users).set({ role: "admin" }).where(D.eq(schema.users.id, accountant));
    try {
      const items0 = await balance("inventory_items");
      await P.moveBillSale(b.id, { projectDealId: deal.id, reason: "bought for the biometric project" });
      const [moved] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id));
      expect(moved).toMatchObject({ dealId: deal.id, orderId: null, invoiceId: null, total: 315 });
      expect(await item(reader)).toMatchObject({ onHand: 0, stockValue: 0 });
      expect(await balance("inventory_items")).toBe(items0 - 300);
      // a bill for services is the project's cost on its own date
      expect(await projectProfit()).toBe(-300);
      await expect(P.moveBillSale(b.id, { projectDealId: deal.id, reason: "again" })).rejects.toThrow(/already booked/);
      // and back off it
      await P.moveBillSale(b.id, { reason: "not for the project after all" });
      expect((await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id)))[0].dealId).toBeNull();
      expect(await projectProfit()).toBe(0);
      expect(await item(reader)).toMatchObject({ onHand: 3, stockValue: 300 });
      expect(await balance("inventory_items")).toBe(items0);
      const revs = await db.select().from(schema.documentRevisions).where(D.and(D.eq(schema.documentRevisions.organizationId, orgId), D.eq(schema.documentRevisions.docId, b.id)));
      expect(revs.map((r) => (r.after as { bookedTo: string }).bookedTo)).toEqual([`deal ${tag} Biometric`, "nothing in particular"]);
    } finally {
      await db.update(schema.users).set({ role: "sales" }).where(D.eq(schema.users.id, accountant));
    }
  });

  it("a sale's cost goes from missing to final, and the ledger, the sale and the reports agree", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const { runReport } = await import("@/lib/reports-data");
    const tv = (await IA.saveItem({ name: `${tag} TV`, trackStock: true })).id;
    const cogs0 = await balance("cogs");
    const billFor = (invoiceId: number, lines: { description: string; qty: number; unitCost: number; itemId?: number | null }[], category = "cogs", freeLines?: boolean) =>
      P.createBill({ supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category, invoiceId, lines, vatPct: 5, freeLines });

    // an item, sold before it is bought: part of the units, then all
    const a = await invoice([{ qty: 2, unitPrice: 1000, itemId: tv }]);
    expect(await saleCostOf(a.id)).toMatchObject({ state: "missing", profit: null, openGoods: 2000 });
    // typed by hand on the bill, an item on the invoice: the two would never meet, so it is refused
    await expect(billFor(a.id, [{ description: "TV", qty: 2, unitCost: 700 }])).rejects.toThrow(/matches no sold line/);
    await bill([{ qty: 1, unitCost: 700, itemId: tv }]);
    expect(await saleCostOf(a.id)).toMatchObject({ state: "part", stockCost: 700, typedCost: 0, profit: null });
    await bill([{ qty: 4, unitCost: 750, itemId: tv }]);
    // a delivery bill is a cost of the sale, not of its goods
    expect((await billFor(a.id, [{ description: "Delivery", qty: 1, unitCost: 50 }], "services")).warning).toBeNull();
    expect(await saleCostOf(a.id)).toMatchObject({ state: "final", stockCost: 1450, direct: 50, cost: 1500, profit: 500, margin: 25, mismatch: null });

    // typed on both sides, and an invoice issued again after a cancelled one
    const typed = await invoice([{ qty: 1, unitPrice: 987 }]);
    await expect(billFor(typed.id, [{ description: "Goods", qty: 1, unitCost: 0 }, { description: "More", qty: 1, unitCost: 5 }])).rejects.toThrow(/Free of charge/);
    const goods = await billFor(typed.id, [{ description: "Goods", qty: 1, unitCost: 600 }, { description: "Free bag", qty: 1, unitCost: 0 }], "cogs", true);
    expect(await saleCostOf(typed.id)).toMatchObject({ state: "final", stockCost: 600, typedCost: 0, profit: 387 });
    await asAdmin(() => A.cancelInvoice(typed.id, "wrong name"));
    expect(await saleCostOf(typed.id)).toBeNull();
    const again = await invoice([{ qty: 1, unitPrice: 987 }]);
    expect(again.note).toContain(goods.number);
    expect(await saleCostOf(again.id)).toMatchObject({ state: "final", stockCost: 600, typedCost: 0, profit: 387 });

    expect(Math.round((await balance("cogs")) - cogs0)).toBe(1450 + 600);
    const inReport = (await runReport("profit", today, today, "Today")).tables[0].rows;
    for (const [id, number] of [[a.id, a.number], [again.id, again.number]] as const) expect(inReport.find((r) => r[2] === number)?.[6]).toBe((await saleCostOf(id))!.profit);
  });

  /* ---------- fixing mistakes on documents that moved stock ---------- */

  const asAdmin = async <T,>(f: () => Promise<T>): Promise<T> => {
    await db.update(schema.users).set({ role: "admin" }).where(D.eq(schema.users.id, accountant));
    try {
      return await f();
    } finally {
      await db.update(schema.users).set({ role: "sales" }).where(D.eq(schema.users.id, accountant));
    }
  };
  type Line = { description?: string; qty: number; unitPrice: number; itemId?: number | null; serials?: string[] };
  type BillLine = { description?: string; qty: number; unitCost: number; itemId?: number | null; serials?: string[] };
  const editInvoice = (id: number, lines: Line[], extra: object = {}) =>
    asAdmin(() => A.updateInvoice(id, { companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: lines.map((l) => ({ description: "Goods", lineKind: "product" as const, ...l })), reason: "typing mistake", ...extra }));
  const editBill = (id: number, lines: BillLine[], extra: object = {}) =>
    asAdmin(() => P.updateBill(id, { supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category: "cogs", lines: lines.map((l) => ({ description: "Goods", ...l })), vatPct: 5, reason: "typing mistake", ...extra }));
  /** 1330 equals the items' value, the cache equals the moves, and the units waiting equal how far below zero stock is. */
  const sound = async () => {
    const items = await db.select().from(schema.items).where(D.and(D.eq(schema.items.organizationId, orgId), D.eq(schema.items.trackStock, true)));
    expect(Math.round(items.reduce((n, i) => n + i.stockValue, 0) * 100) / 100).toBe(Math.round((await balance("inventory_items")) * 100) / 100);
    for (const i of items) expect([i.name, await E.rebuildItem(db as never, orgId, i.id)]).toEqual([i.name, { qty: i.onHand, value: i.stockValue, uncosted: Math.max(0, -i.onHand) }]);
    for (const i of items) if (i.onHand <= 0) expect([i.name, i.stockValue]).toEqual([i.name, 0]);
  };
  const newItem = async (name: string, trackSerials = false) => (await IA.saveItem({ name: `${tag} ${name}`, trackStock: true, trackSerials })).id;
  const invoiceCost = async (id: number) =>
    Number((await db.execute<{ c: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float c FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id WHERE e.organization_id = ${orgId} AND e.source_type = 'invoice' AND e.source_id = ${id} AND a.system_key = 'cogs'`)).rows[0].c);
  const moveCount = async () => Number((await db.execute<{ n: number }>(D.sql`SELECT count(*)::int n FROM stock_moves WHERE organization_id = ${orgId}`)).rows[0].n);

  it("edits an invoice's PO number, notes and prices without touching stock", async () => {
    const it1 = await newItem("Dock");
    await bill([{ qty: 5, unitCost: 100, itemId: it1 }]);
    const inv = await invoice([{ qty: 2, unitPrice: 150, itemId: it1 }]);
    await invoice([{ qty: 1, unitPrice: 150, itemId: it1 }]);
    const n = await moveCount();
    await editInvoice(inv.id, [{ qty: 2, unitPrice: 160, itemId: it1 }], { customerRef: "PO-77", notes: "Deliver to site" });
    expect(await moveCount()).toBe(n);
    expect(await item(it1)).toMatchObject({ onHand: 2, stockValue: 200 });
    // its move follows the new line, so a credit note still finds it
    const [line] = await linesOf("invoiceItems", inv.id);
    expect((await E.movesOf(db as never, orgId, "invoice", inv.id, ["sale"]))[0].sourceLineId).toBe(line.id);
    await N.createCreditNote(inv.id, { issueDate: today, reason: "One back", goodsBack: true, goodsCost: 0, lines: [{ itemId: line.id, qty: 1, unitPrice: 160 }] });
    expect((await item(it1)).onHand).toBe(3);
    await sound();
  });

  it("edits a sold quantity: units already sold keep their cost, after a newer bill too", async () => {
    const it1 = await newItem("Switch");
    await bill([{ qty: 5, unitCost: 100, itemId: it1 }]);
    const inv = await invoice([{ qty: 2, unitPrice: 150, itemId: it1 }]);
    await bill([{ qty: 3, unitCost: 200, itemId: it1 }]);
    // 3 at 100 + 3 at 200 = 150 average; the third unit is sold at that
    await editInvoice(inv.id, [{ qty: 3, unitPrice: 150, itemId: it1 }]);
    expect(await invoiceCost(inv.id)).toBe(350);
    expect(await item(it1)).toMatchObject({ onHand: 5, stockValue: 750 });
    await editInvoice(inv.id, [{ qty: 1, unitPrice: 150 }]);
    expect(await invoiceCost(inv.id)).toBe(0);
    expect(await item(it1)).toMatchObject({ onHand: 8, stockValue: 1100 });
    await sound();
  });

  it("edits and voids a bill that gave an earlier sale its cost", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const it1 = await newItem("Printer");
    const inv = await invoice([{ qty: 1, unitPrice: 1000, itemId: it1 }]);
    const b = await bill([{ qty: 1, unitCost: 800, itemId: it1 }]);
    expect(await invoiceCost(inv.id)).toBe(800);
    await editBill(b.id, [{ qty: 1, unitCost: 780, itemId: it1 }]);
    expect(await invoiceCost(inv.id)).toBe(780);
    await sound();
    // the invoice grows: the second unit waits; then the bill is corrected too
    await editInvoice(inv.id, [{ qty: 2, unitPrice: 1000, itemId: it1 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "part", stockCost: 780 });
    await editBill(b.id, [{ qty: 2, unitCost: 780, itemId: it1 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 1560, profit: 440 });
    await asAdmin(() => P.voidBill(b.id, "wrong supplier"));
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "missing", stockCost: 0 });
    expect(await item(it1)).toMatchObject({ onHand: -2, stockValue: 0 });
    await sound();
    await bill([{ qty: 2, unitCost: 790, itemId: it1 }]);
    expect(await invoiceCost(inv.id)).toBe(1580);
    await sound();
  });

  it("a voided bill's sale takes its cost from other units that came in meanwhile", async () => {
    const it1 = await newItem("Router");
    const inv = await invoice([{ qty: 1, unitPrice: 300, itemId: it1 }]);
    const b = await bill([{ qty: 1, unitCost: 200, itemId: it1 }]);
    await bill([{ qty: 4, unitCost: 210, itemId: it1 }]);
    // corrected, it still costs its own sale
    await editBill(b.id, [{ qty: 1, unitCost: 190, itemId: it1 }]);
    expect(await invoiceCost(inv.id)).toBe(190);
    await asAdmin(() => P.voidBill(b.id, "entered twice"));
    expect(await invoiceCost(inv.id)).toBe(210);
    expect(await item(it1)).toMatchObject({ onHand: 3, stockValue: 630 });
    await sound();
  });

  it("units an edited invoice gives up go to the next sale that waits", async () => {
    const it1 = await newItem("Scanner");
    const a = await invoice([{ qty: 2, unitPrice: 300, itemId: it1 }]);
    const c = await invoice([{ qty: 1, unitPrice: 300, itemId: it1 }]);
    const b = await bill([{ qty: 2, unitCost: 200, itemId: it1 }]);
    await editInvoice(a.id, [{ qty: 1, unitPrice: 300, itemId: it1 }]);
    expect([await invoiceCost(a.id), await invoiceCost(c.id)]).toEqual([200, 200]);
    await sound();
    // both still hang on the bill, so it can still be corrected
    await editBill(b.id, [{ qty: 2, unitCost: 220, itemId: it1 }]);
    expect([await invoiceCost(a.id), await invoiceCost(c.id)]).toEqual([220, 220]);
    await sound();
  });

  it("refuses an edit that later movements depend on, and a void in a closed period", async () => {
    const it1 = await newItem("Camera");
    const b = await bill([{ qty: 5, unitCost: 100, itemId: it1 }]);
    const inv = await invoice([{ qty: 2, unitPrice: 150, itemId: it1 }]);
    await expect(editBill(b.id, [{ qty: 5, unitCost: 90, itemId: it1 }])).rejects.toThrow(/sold from stock/);
    // its supplier number, notes and typed lines can still change
    await editBill(b.id, [{ qty: 5, unitCost: 100, itemId: it1 }, { description: "Typed", qty: 1, unitCost: 10 }], { notes: "with a cable" });
    expect(await item(it1)).toMatchObject({ onHand: 3, stockValue: 300 });
    const lines = await linesOf("invoiceItems", inv.id);
    await N.createCreditNote(inv.id, { issueDate: today, reason: "One back", goodsBack: true, goodsCost: 0, lines: [{ itemId: lines[0].id, qty: 1, unitPrice: 150 }] });
    await expect(editInvoice(inv.id, [{ qty: 3, unitPrice: 150, itemId: it1 }])).rejects.toThrow(/credit note/);
    const other = await newItem("Lens");
    const b2 = await bill([{ qty: 1, unitCost: 50, itemId: other }]);
    await db.update(schema.accountingSettings).set({ lockDate: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    try {
      await expect(asAdmin(() => P.voidBill(b2.id, "wrong"))).rejects.toThrow(/closed period/);
    } finally {
      await db.update(schema.accountingSettings).set({ lockDate: null }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    }
    await sound();
  });

  it("a changed date moves the stock rows and their cost with it, and nothing else", async () => {
    const { addDays } = await import("@/lib/quotation");
    const day = addDays(today, -1);
    await db.update(schema.accountingSettings).set({ cutoverDate: day, stockStart: day }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const it1 = await newItem("Monitor");
    const inv = await invoice([{ qty: 2, unitPrice: 500, itemId: it1 }]);
    const b = await bill([{ qty: 3, unitCost: 400, itemId: it1 }]);
    const rows = async () => (await db.select().from(schema.stockMoves).where(D.eq(schema.stockMoves.itemId, it1)).orderBy(schema.stockMoves.id)).map((m) => [m.kind, m.date]);
    const costOn = async (date: string) =>
      Number((await db.execute<{ c: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float c FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id WHERE e.organization_id = ${orgId} AND e.source_type = 'invoice' AND e.source_id = ${inv.id} AND a.system_key = 'cogs' AND e.date = ${date}`)).rows[0].c);
    await editInvoice(inv.id, [{ qty: 2, unitPrice: 500, itemId: it1 }], { issueDate: day });
    expect(await rows()).toEqual([["sale", day], ["purchase", today], ["settle", today]]);
    expect([await costOn(day), await costOn(today)]).toEqual([800, 0]);
    await editBill(b.id, [{ qty: 3, unitCost: 400, itemId: it1 }], { billDate: day });
    expect(await rows()).toEqual([["sale", day], ["purchase", day], ["settle", day]]);
    await editInvoice(inv.id, [{ qty: 2, unitPrice: 500, itemId: it1 }], { issueDate: today });
    expect([await costOn(day), await costOn(today)]).toEqual([0, 800]);
    expect(await item(it1)).toMatchObject({ onHand: 1, stockValue: 400 });
    await sound();
  });

  it("a note that took goods back can change its price, not its quantities", async () => {
    const it1 = await newItem("Headset");
    const b = await bill([{ qty: 4, unitCost: 100, itemId: it1 }]);
    const inv = await invoice([{ qty: 2, unitPrice: 150, itemId: it1 }]);
    const [il] = await linesOf("invoiceItems", inv.id);
    const [bl] = await linesOf("billItems", b.id);
    const cn = await N.createCreditNote(inv.id, { issueDate: today, reason: "One back", goodsBack: true, goodsCost: 0, lines: [{ itemId: il.id, qty: 1, unitPrice: 150 }] });
    const dn = await N.createDebitNote(b.id, { issueDate: today, reason: "One faulty", goodsBack: true, lines: [{ itemId: bl.id, qty: 1, unitPrice: 100 }] });
    const n = await moveCount();
    await asAdmin(async () => {
      const [c] = await db.select().from(schema.creditNotes).where(D.eq(schema.creditNotes.number, cn.number));
      const [d] = await db.select().from(schema.debitNotes).where(D.eq(schema.debitNotes.number, dn.number));
      const edit = (line: number, qty: number, unitPrice: number) => ({ issueDate: today, noteReason: "Agreed price", lines: [{ itemId: line, qty, unitPrice }], reason: "price agreed" });
      await N.updateCreditNote(c.id, edit(il.id, 1, 140));
      await N.updateDebitNote(d.id, edit(bl.id, 1, 90));
      await expect(N.updateCreditNote(c.id, edit(il.id, 2, 140))).rejects.toThrow(/quantities stay/);
      await expect(N.updateDebitNote(d.id, edit(bl.id, 2, 90))).rejects.toThrow(/quantities stay/);
    });
    expect(await moveCount()).toBe(n);
    expect((await item(it1)).onHand).toBe(2);
    await sound();
  });

  it("serial numbers follow an edit, and can be used again", async () => {
    const it1 = await newItem("Firewall", true);
    const status = async () => Object.fromEntries((await db.select().from(schema.stockSerials).where(D.eq(schema.stockSerials.itemId, it1))).map((s) => [s.serial, s.status]));
    const inv = await invoice([{ qty: 1, unitPrice: 900, itemId: it1, serials: ["FW-1"] }]);
    const b = await bill([{ qty: 1, unitCost: 700, itemId: it1, serials: ["FW-1"] }]);
    // the serial was typed wrong on both
    await editInvoice(inv.id, [{ qty: 1, unitPrice: 900, itemId: it1, serials: ["FW-2"] }]);
    await editBill(b.id, [{ qty: 1, unitCost: 700, itemId: it1, serials: ["FW-2"] }]);
    expect(await status()).toEqual({ "FW-1": "returned", "FW-2": "sold" });
    expect(await invoiceCost(inv.id)).toBe(700);
    await bill([{ qty: 1, unitCost: 700, itemId: it1, serials: ["FW-1"] }]);
    expect(await status()).toEqual({ "FW-1": "in_stock", "FW-2": "sold" });
    await sound();
  });

  /* ---------- products typed by hand, and other costs on a bill ---------- */

  const billFor = (invoiceId: number | null, lines: { description: string; qty: number; unitCost: number; itemId?: number | null; category?: string; orderLineId?: number }[], extra: object = {}) =>
    P.createBill({ supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category: "cogs", invoiceId, lines, vatPct: 5, ...extra });
  const oneOffOf = async (invoiceId: number, n = 0) => (await linesOf("invoiceItems", invoiceId))[n].itemId as number;

  it("a typed product sold first and bought in parts takes its cost once, even when selling short is blocked", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    await db.update(schema.accountingSettings).set({ negativeStock: "block" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const inv = await invoice([{ description: "Barco ClickShare", qty: 3, unitPrice: 500 }]);
    await db.update(schema.accountingSettings).set({ negativeStock: "allow" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const it1 = await oneOffOf(inv.id);
    expect(await item(it1)).toMatchObject({ oneOff: true, onHand: -3 });
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "missing", profit: null });
    // the same name on a bill for nothing in particular; then more than was sold, with the delivery on the same bill
    await bill([{ description: "barco  clickshare", qty: 1, unitCost: 300 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "part", stockCost: 300 });
    const transport0 = await balance("exp_transport");
    const b = await billFor(inv.id, [{ description: "Whatever they call it", qty: 4, unitCost: 310, itemId: it1 }, { description: "Courier", qty: 1, unitCost: 40, category: "transport" }]);
    expect(await invoiceCost(inv.id)).toBe(300 + 620);
    expect((await balance("exp_transport")) - transport0).toBe(40);
    expect(await item(it1)).toMatchObject({ onHand: 2, stockValue: 620 });
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 920, direct: 40, typedCost: 0, profit: 540, mismatch: null });
    // part of both lines credited by the supplier: each goes against its own account
    const [goods, courier] = await linesOf("billItems", b.id);
    await N.createDebitNote(b.id, { issueDate: today, reason: "Courier refunded", lines: [{ itemId: courier.id, qty: 1, unitPrice: 15 }, { itemId: goods.id, qty: 1, unitPrice: 10 }] });
    expect((await balance("exp_transport")) - transport0).toBe(25);
    expect(await saleCostOf(inv.id)).toMatchObject({ direct: 25 });
    const { runReport } = await import("@/lib/reports-data");
    expect((await runReport("profit", today, today, "Today")).tables[0].rows.find((r) => r[2] === inv.number)?.[6]).toBe((await saleCostOf(inv.id))!.profit);
    // the two left over are sold under their name, at their cost
    const next = await invoice([{ description: "BARCO ClickShare", qty: 2, unitPrice: 500 }]);
    expect(await oneOffOf(next.id)).toBe(it1);
    expect(await invoiceCost(next.id)).toBe(620);
    await sound();
  });

  it("a wrong unit cost, corrected, leaves nothing behind on the item", async () => {
    const it = await newItem("Typo");
    await invoice([{ itemId: it, qty: 2, unitPrice: 1000 }]);
    const b = await bill([{ itemId: it, qty: 21, unitCost: 780800 }]);
    await editBill(b.id, [{ itemId: it, qty: 2, unitCost: 780 }]);
    const [row] = await db.select().from(schema.items).where(D.eq(schema.items.id, it));
    expect(row).toMatchObject({ onHand: 0, stockValue: 0 });
    expect(row.avgCost).toBeLessThanOrEqual(780);
    await sound();
  });

  it("one bill covers three sales; the same name twice must be picked, not guessed", async () => {
    const a = await invoice([{ description: "Custom rack", qty: 1, unitPrice: 900 }]);
    const c = await invoice([{ description: "Custom rack", qty: 1, unitPrice: 950 }]);
    const e = await invoice([{ description: "Rack shelf", qty: 2, unitPrice: 90 }]);
    expect(await oneOffOf(a.id)).not.toBe(await oneOffOf(c.id));
    await expect(bill([{ description: "Custom rack", qty: 1, unitCost: 500 }])).rejects.toThrow(/2 sales are waiting/);
    const b = await bill([{ qty: 1, unitCost: 500, itemId: await oneOffOf(a.id) }, { qty: 1, unitCost: 600, itemId: await oneOffOf(c.id) }, { qty: 2, unitCost: 50, itemId: await oneOffOf(e.id) }]);
    expect([await invoiceCost(a.id), await invoiceCost(c.id), await invoiceCost(e.id)]).toEqual([500, 600, 100]);
    await asAdmin(() => P.voidBill(b.id, "wrong supplier"));
    expect([await invoiceCost(a.id), await invoiceCost(c.id), await invoiceCost(e.id)]).toEqual([0, 0, 0]);
    expect((await item(await oneOffOf(c.id))).onHand).toBe(-1);
    await sound();
  });

  it("a linked bill line that matches no sold line is refused; once the sale has its costs it is an extra cost", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const inv = await invoice([{ description: "Meeting table box", qty: 1, unitPrice: 800 }]);
    await expect(billFor(inv.id, [{ description: "HDMI cable", qty: 1, unitCost: 20 }])).rejects.toThrow(/matches no sold line/);
    await expect(P.createExpense({ paidOn: today, category: "cogs", paidTo: "Shop", description: "HDMI cable", amount: 20, method: "cash", invoiceId: inv.id })).rejects.toThrow(/Enter the purchase as a supplier bill/);
    await billFor(inv.id, [{ description: "Meeting table box", qty: 1, unitCost: 500 }, { description: "HDMI cable", qty: 1, unitCost: 20 }].slice(0, 1));
    const extra = await billFor(inv.id, [{ description: "HDMI cable", qty: 1, unitCost: 20 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 500, typedCost: 20, profit: 280 });
    // editing it keeps it what it was
    await editBill(extra.id, [{ description: "HDMI cable", qty: 1, unitCost: 25 }], { invoiceId: inv.id });
    expect(await saleCostOf(inv.id)).toMatchObject({ stockCost: 500, typedCost: 25 });
    await sound();
  });

  it("a credit note before and after the bill arrives", async () => {
    const before = await invoice([{ description: "Custom stand", qty: 2, unitPrice: 100 }]);
    const it1 = await oneOffOf(before.id);
    const [l] = await linesOf("invoiceItems", before.id);
    await N.createCreditNote(before.id, { issueDate: today, reason: "One less", goodsBack: true, goodsCost: 0, lines: [{ itemId: l.id, qty: 1, unitPrice: 100 }] });
    expect((await item(it1)).onHand).toBe(-1);
    await bill([{ description: "Custom stand", qty: 1, unitCost: 60 }]);
    expect(await invoiceCost(before.id)).toBe(60);
    await N.createCreditNote(before.id, { issueDate: today, reason: "The other", goodsBack: true, goodsCost: 0, lines: [{ itemId: l.id, qty: 1, unitPrice: 100 }] });
    expect(await item(it1)).toMatchObject({ onHand: 1, stockValue: 60 });
    await sound();
  });

  it("a line no bill will come for stops waiting; a price 0 line and services never wait", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const inv = await invoice([{ description: "Wall mount", qty: 1, unitPrice: 200 }, { description: "Fitting by our own staff", qty: 1, unitPrice: 100 }, { description: "Serial list attached", qty: 1, unitPrice: 0 }]);
    const lines = await linesOf("invoiceItems", inv.id);
    expect(lines.map((l) => !!l.itemId)).toEqual([true, true, false]);
    await bill([{ description: "Wall mount", qty: 1, unitCost: 120 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "part" });
    await A.setNoCost(inv.id, lines[1].id);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 120, profit: 180 });
    expect(await invoiceCost(inv.id)).toBe(120);
    await expect(A.setNoCost(inv.id, lines[0].id)).rejects.toThrow(/already has a supplier bill/);
    // an edit keeps it
    await editInvoice(inv.id, [{ description: "Wall mount", qty: 1, unitPrice: 210, itemId: lines[0].itemId }, { description: "Fitting by our own staff", qty: 1, unitPrice: 100, noCost: true } as Line]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 120, profit: 190 });
    await sound();
  });

  it("goods bought in cash come into stock and the expense can be edited; the old closing stock screen is off", async () => {
    const x = await P.createExpense({ paidOn: today, category: "cogs", supplierId, description: "Cash adapter", amount: 30, method: "cash" });
    const [l] = await linesOf("billItems", x.id);
    expect(await item(l.itemId!)).toMatchObject({ oneOff: true, onHand: 1, stockValue: 30 });
    await asAdmin(() => P.updateExpense(x.id, { paidOn: today, category: "cogs", supplierId, description: "Cash adapter USB", amount: 35, method: "cash", reason: "wrong price" }));
    expect(await item(l.itemId!)).toMatchObject({ onHand: 1, stockValue: 35 });
    await asAdmin(() => P.updateExpense(x.id, { paidOn: today, category: "office", supplierId, description: "Cash adapter USB", amount: 35, method: "cash", reason: "for the office" }));
    expect(await item(l.itemId!)).toMatchObject({ onHand: 0, stockValue: 0 });
    const { postClosingStock } = await import("@/app/(app)/accounts/ledger-actions");
    await asAdmin(() => expect(postClosingStock({ date: today, value: 0 })).rejects.toThrow(/Item stock started/));
    await sound();
  });

  it("goods bought for an open sales order are sold by its invoice, with the quote's cost per line as the estimate", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const O = await import("@/app/(app)/sales/order-actions");
    const [q] = await db.insert(schema.quotes).values({ year: 1999, seq: 1, number: `${tag}-Q1`, companyId, validUntil: today, vatPct: 5, subtotal: 1050, vatAmount: 52.5, total: 1102.5, costTotal: 700, soldWithCost: 1000, uncostedLines: 1, status: "sent", createdBy: accountant, ownerId: accountant }).returning({ id: schema.quotes.id });
    await db.insert(schema.quoteItems).values([{ quoteId: q.id, position: 0, description: "Order camera", qty: 2, unitPrice: 500, costAed: 350 }, { quoteId: q.id, position: 1, description: "Delivery", qty: 1, unitPrice: 50 }]);
    const o = await O.convertQuoteToOrder(q.id, { customerRef: "", termsDays: 0, deliveryAddress: "Dubai", notes: "" });
    const [cam] = await db.select().from(schema.salesOrderItems).where(D.eq(schema.salesOrderItems.orderId, o.id)).orderBy(schema.salesOrderItems.position);
    expect(cam).toMatchObject({ itemId: null, estCost: 350 });
    const { waitingLines } = await import("@/lib/waiting-lines");
    const waits = async () => (await waitingLines(orgId)).filter((w) => w.sale === `o${o.id}`);
    // the delivery fee never waits for a goods bill
    expect(await waits()).toMatchObject([{ description: "Order camera", qty: 2, orderLineId: cam.id, invoiceId: null, itemId: null, estCost: 350, linkOnly: false }]);
    await expect(billFor(null, [{ description: "Cam X1", qty: 2, unitCost: 340 }], { orderId: o.id })).rejects.toThrow(/matches no sold line/);
    await billFor(null, [{ description: "Cam X1", qty: 2, unitCost: 340, orderLineId: cam.id }], { orderId: o.id });
    expect(await waits()).toEqual([]);
    // bought for that order: another customer's sale of the same name does not take it
    const other = await invoice([{ description: "Order camera", qty: 1, unitPrice: 500 }]);
    expect(await invoiceCost(other.id)).toBe(0);
    const inv = await A.issueInvoice(o.id, { issueDate: today, termsDays: 0, customerAddress: "Dubai" });
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", stockCost: 680, typedCost: 0, estimate: 700, profit: 370 });
    await sound();
  });

  it("a sale saved before typed products became items keeps taking its cost from its linked bill", async () => {
    const { saleCostOf } = await import("@/lib/sale-cost");
    const start = (d: string | null) => db.update(schema.accountingSettings).set({ stockStart: d }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await start(null);
    const inv = await invoice([{ description: "Old way", qty: 1, unitPrice: 400 }]);
    await start(today);
    const { waitingLines } = await import("@/lib/waiting-lines");
    const waits = async () => (await waitingLines(orgId)).filter((w) => w.invoiceId === inv.id);
    expect(await waits()).toMatchObject([{ description: "Old way", qty: 1, sale: `i${inv.id}`, itemId: null, linkOnly: true }]);
    const b = await billFor(inv.id, [{ description: "Old goods", qty: 1, unitCost: 250 }]);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", typedCost: 250, stockCost: 0, profit: 150 });
    expect(await waits()).toEqual([]);
    const n = await moveCount();
    await editInvoice(inv.id, [{ description: "Old way, corrected", qty: 1, unitPrice: 420 }]);
    await editBill(b.id, [{ description: "Old goods", qty: 1, unitCost: 260 }], { invoiceId: inv.id });
    expect(await moveCount()).toBe(n);
    expect(await saleCostOf(inv.id)).toMatchObject({ state: "final", typedCost: 260, stockCost: 0, profit: 160 });
  });

  it("random bills, sales, edits, voids and returns always keep 1330 equal to the item stock", { timeout: 240_000 }, async () => {
    let seed = Number(process.env.STOCK_SEED ?? 20261208);
    const goods0 = await balance("inventory");
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    const its = [await newItem("R1"), await newItem("R2")];
    const pick = () => its[rnd(2)];
    const bills: number[] = [];
    const sales: number[] = [];
    const did: Record<string, number> = {};
    // two in three lines are items, the rest typed by hand under one of two names
    const what = () => (rnd(3) ? { itemId: pick() } : { description: `Loose ${rnd(2)}` });
    const saleLines = () => Array.from({ length: 1 + rnd(2) }, () => ({ qty: 1 + rnd(4), unitPrice: 100 + rnd(50), ...what() }));
    const billLines = () => Array.from({ length: 1 + rnd(2) }, () => ({ qty: 1 + rnd(5), unitCost: 30.33 + rnd(40), ...what() }));
    for (let i = 0; i < 110; i++) {
      const op = ["bill", "sale", "sale", "editSale", "editSale", "editBill", "editBill", "voidBill", "back"][rnd(9)];
      try {
        if (op === "bill") bills.push((await bill(billLines())).id);
        else if (op === "sale") sales.push((await invoice(saleLines())).id);
        else if (op === "editSale" && sales.length) await editInvoice(sales[rnd(sales.length)], saleLines());
        else if (op === "editBill" && bills.length) await editBill(bills[rnd(bills.length)], billLines());
        else if (op === "voidBill" && bills.length) await asAdmin(() => P.voidBill(bills[rnd(bills.length)], "random"));
        else if (op === "back" && sales.length && rnd(2)) {
          const id = sales[rnd(sales.length)];
          const [l] = await linesOf("invoiceItems", id);
          await N.createCreditNote(id, { issueDate: today, reason: "Random return", goodsBack: true, goodsCost: 0, lines: [{ itemId: l.id, qty: 1, unitPrice: 10 }] });
        } else continue;
        did[op] = (did[op] ?? 0) + 1;
      } catch (e) {
        // only refusals meant for the user
        expect((e as Error).name + (e as Error).message).toMatch(/^UserError/);
        did[`${op} refused`] = (did[`${op} refused`] ?? 0) + 1;
      }
      await sound();
    }
    if (process.env.STOCK_SEED) process.stderr.write(`${JSON.stringify(did)}
`);
    // every bill here is items only: nothing may stay behind in Inventory (1310)
    expect(Math.round(((await balance("inventory")) - goods0) * 100)).toBe(0);
    // each invoice's cost in the ledger is what its stock rows say
    for (const id of sales) {
      const v = await db.execute<{ v: number }>(D.sql`SELECT coalesce(-sum(value), 0)::float v FROM stock_moves WHERE organization_id = ${orgId} AND source_type = 'invoice' AND source_id = ${id}`);
      expect(Math.round((await invoiceCost(id)) * 100)).toBe(Math.round(Number(v.rows[0].v) * 100));
    }
    expect(did.editSale).toBeGreaterThan(3);
    expect(did.editBill).toBeGreaterThan(1);
  });

  it("finds documents that are missing from the ledger, and only those", async () => {
    const { booksProblems } = await import("@/lib/ledger/opening-data");
    const found = async () => (await booksProblems(orgId)).missing.map((m) => m.number);
    const b = await bill([{ qty: 1, unitCost: 40 }], "services");
    // documents still belong to organisation 1 until Phase T: give this test's own to its books
    await db.execute(D.sql`UPDATE bills SET organization_id = ${orgId} WHERE supplier_id = ${supplierId}`);
    await db.execute(D.sql`UPDATE supplier_payments SET organization_id = ${orgId} WHERE supplier_id = ${supplierId}`);
    await db.execute(D.sql`UPDATE debit_notes SET organization_id = ${orgId} WHERE bill_id IN (SELECT id FROM bills WHERE supplier_id = ${supplierId})`);
    await db.execute(D.sql`UPDATE invoices SET organization_id = ${orgId} WHERE company_id = ${companyId}`);
    await db.execute(D.sql`UPDATE credit_notes SET organization_id = ${orgId} WHERE invoice_id IN (SELECT id FROM invoices WHERE company_id = ${companyId})`);
    expect(await found()).toEqual([]);
    await db.transaction(async (tx) => {
      await tx.execute(D.sql`SET LOCAL app.ledger_maintenance = 'on'`);
      await tx.execute(D.sql`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE organization_id = ${orgId} AND source_type = 'bill' AND source_id = ${b.id})`);
      await tx.execute(D.sql`DELETE FROM journal_entries WHERE organization_id = ${orgId} AND source_type = 'bill' AND source_id = ${b.id}`);
    });
    expect(await found()).toEqual([b.number]);
    const { postBillDoc } = await import("@/lib/ledger/documents");
    await db.transaction((tx) => postBillDoc(tx, orgId, b.id, accountant));
    expect(await found()).toEqual([]);
  });

  it("refuses to count in an item that never had a cost", async () => {
    const { takeSeriesNumber } = await import("@/lib/doc-numbers");
    const SD = await import("@/lib/ledger/stock-docs");
    const bag = (await IA.saveItem({ name: `${tag} Bag`, trackStock: true })).id;
    const count = (unitCost: number | null) =>
      db.transaction(async (tx) => {
        const { number } = await takeSeriesNumber(tx, { orgId, key: "stock_adjustment", prefix: "SA" });
        const [a] = await tx.insert(schema.stockAdjustments).values({ organizationId: orgId, number, date: today, kind: "count", reason: "test" }).returning({ id: schema.stockAdjustments.id });
        await tx.insert(schema.stockAdjustmentLines).values({ organizationId: orgId, adjustmentId: a.id, itemId: bag, qty: 0, countedQty: 3, unitCost });
        await SD.postAdjustmentDoc(tx, orgId, a.id, accountant);
      });
    await expect(count(null)).rejects.toThrow(/no cost yet/);
    await count(20);
    expect(await item(bag)).toMatchObject({ onHand: 3, stockValue: 60 });
  });

  it("wants 15 digits in a UAE supplier's TRN", async () => {
    await expect(P.saveSupplierFromAccounts(null, { name: `${tag} Bad TRN`, country: "AE", phone: "+971501112233", trn: "1000000000000031" } as never)).rejects.toThrow(/15 digits/);
  });

  it("item stock always equals its account, the cache equals its moves, and posting again adds nothing", async () => {
    const items = await db.select().from(schema.items).where(D.and(D.eq(schema.items.organizationId, orgId), D.eq(schema.items.trackStock, true)));
    const total = items.reduce((s, i) => s + i.stockValue, 0);
    expect(Math.round(total * 100) / 100).toBe(await balance("inventory_items"));
    for (const i of items) {
      const r = await E.rebuildItem(db as never, orgId, i.id);
      expect([r.qty, r.value]).toEqual([i.onHand, i.stockValue]);
      expect(r.uncosted).toBe(Math.max(0, -i.onHand));
    }
    // posting this company's documents again (what "Post existing documents" does) adds no moves and no entries
    const Docs = await import("@/lib/ledger/documents");
    const counts = async (tx: typeof db) =>
      (await tx.execute<{ m: number; e: number }>(D.sql`SELECT (SELECT count(*) FROM stock_moves WHERE organization_id = ${orgId})::int m, (SELECT count(*) FROM journal_entries WHERE organization_id = ${orgId})::int e`)).rows[0];
    const bills = await db.select({ id: schema.bills.id }).from(schema.bills).where(D.and(D.eq(schema.bills.supplierId, supplierId), D.ne(schema.bills.status, "void")));
    const invs = await db.select({ id: schema.invoices.id }).from(schema.invoices).where(D.eq(schema.invoices.companyId, companyId));
    const cns = await db.select({ id: schema.creditNotes.id }).from(schema.creditNotes).where(D.inArray(schema.creditNotes.invoiceId, invs.map((i) => i.id)));
    const dns = await db.select({ id: schema.debitNotes.id }).from(schema.debitNotes).where(D.inArray(schema.debitNotes.billId, bills.map((b) => b.id)));
    const before = await counts(db);
    for (const b of bills) await db.transaction((tx) => Docs.postBillDoc(tx, orgId, b.id, accountant));
    for (const i of invs) await db.transaction((tx) => Docs.postInvoiceDoc(tx, orgId, i.id, accountant));
    for (const c of cns) await db.transaction((tx) => Docs.postCreditNoteDoc(tx, orgId, c.id, accountant));
    for (const d of dns) await db.transaction((tx) => Docs.postDebitNoteDoc(tx, orgId, d.id, accountant));
    expect(await counts(db)).toEqual(before);
  });
});
