import "dotenv/config";
import { SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
// every query of the test runs in the throwaway organisation
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers() }));

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("correcting saved documents (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let P: typeof import("@/app/(app)/bills/actions");
  let A: typeof import("@/app/(app)/invoices/actions");
  let N: typeof import("@/app/(app)/invoices/note-actions");
  let CI: typeof import("@/app/(app)/invoices/correct-actions");
  let CB: typeof import("@/app/(app)/bills/correct-actions");
  let C: typeof import("@/lib/corrections");
  const tag = `ZZCOR${Date.now()}`;
  let orgId = 0;
  let today = "";
  let before = ""; // ten days ago: both days are in the books
  let supplierId = 0;
  let companyId = 0;
  let laptop = 0;
  let ref = 0;
  const people: Record<string, number> = {};

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: "sales", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const num = async (q: ReturnType<typeof D.sql>) => Math.round(Number((await db.execute<{ n: number }>(q)).rows[0].n) * 100) / 100;
  const balance = (key: string) => num(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float n FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`);
  const on = (key: string, day: string) => num(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float n FROM journal_lines l JOIN accounts a ON a.id = l.account_id JOIN journal_entries e ON e.id = l.entry_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key} AND e.date = ${day}`);
  const item = async (id: number) => (await db.select().from(schema.items).where(D.eq(schema.items.id, id)))[0];
  const inv = async (id: number) => (await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, id)))[0];
  const linesOf = (id: number) => db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, id)).orderBy(schema.invoiceItems.position);
  const billLines = (id: number) => db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, id)).orderBy(schema.billItems.position);

  type L = { id?: number; description?: string; qty: number; unitPrice: number; itemId?: number; serials?: string[]; taxCode?: string };
  const form = (lines: L[], extra: object = {}) => ({ companyId, issueDate: today, termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: lines.map((l) => ({ description: "Goods", lineKind: "product" as const, ...l })), ...extra });
  const billForm = (lines: { id?: number; description?: string; qty: number; unitCost: number; itemId?: number; serials?: string[] }[], extra: object = {}) => ({ supplierId, supplierRef: `${tag}-B${++ref}`, billDate: today, termsDays: 30, category: "cogs", vatPct: 5, lines: lines.map((l) => ({ description: "Goods", ...l })), ...extra });
  const why = (version = 0) => ({ reason: "typed wrong", version });

  /** The books still say what the documents say, whatever was corrected. */
  const agrees = async () => {
    const owed = await num(D.sql`SELECT coalesce(sum(i.total - i.credited_total), 0)::float - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.organization_id = ${orgId} AND a.voided_at IS NULL), 0)::float n FROM invoices i WHERE i.organization_id = ${orgId} AND i.status = 'issued'`);
    expect(await balance("ar")).toBe(owed);
    const toPay = await num(D.sql`SELECT coalesce(sum(b.total - b.credited_total), 0)::float - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.organization_id = ${orgId} AND a.voided_at IS NULL), 0)::float n FROM bills b WHERE b.organization_id = ${orgId} AND b.status = 'open'`);
    expect((await balance("ap")) + toPay).toBe(0);
    expect(await balance("inventory")).toBe(await num(D.sql`SELECT coalesce(sum(stock_value), 0)::float n FROM items WHERE organization_id = ${orgId}`));
    expect((await balance("customer_advances")) + (await num(D.sql`SELECT coalesce(sum(p.amount), 0)::float - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.organization_id = ${orgId} AND a.voided_at IS NULL), 0)::float n FROM payments p WHERE p.organization_id = ${orgId} AND p.voided_at IS NULL`))).toBe(0);
    expect(await num(D.sql`SELECT count(*)::int n FROM (SELECT entry_id FROM journal_lines WHERE organization_id = ${orgId} GROUP BY entry_id HAVING sum(debit) <> sum(credit)) x`)).toBe(0);
  };

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    P = await import("@/app/(app)/bills/actions");
    A = await import("@/app/(app)/invoices/actions");
    N = await import("@/app/(app)/invoices/note-actions");
    CI = await import("@/app/(app)/invoices/correct-actions");
    CB = await import("@/app/(app)/bills/correct-actions");
    C = await import("@/lib/corrections");
    today = (await import("@/lib/dates")).dubaiToday();
    const back = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
    before = back(10);
    orgId = (await createTestOrg({ name: tag }))[0].id;
    mockOrg.id = orgId;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    // numbers without a year, so the test also runs in the first days of a year
    await db.insert(schema.docSeries).values((["invoice", "bill", "receipt", "payout", "journal"] as const).map((key) => ({ key, prefix: `${key}-`, year: "none" as const, digits: 4, yearly: false })));
    await db.update(schema.accountingSettings).set({ cutoverDate: back(20), stockStart: back(20) }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" }).onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value: "100000000000003" } });
    for (const role of ["accountant", "sales"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    supplierId = (await db.insert(schema.contacts).values({ name: `${tag} Supplier`, nameNorm: `${tag.toLowerCase()} supplier` }).returning({ id: schema.contacts.id }))[0].id;
    companyId = (await db.insert(schema.contacts).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, region: "Dubai" }).returning({ id: schema.contacts.id }))[0].id;
    laptop = (await (await import("@/app/(app)/items/actions")).saveItem({ name: `${tag} Laptop`, trackStock: true })).id;
    await P.createBill(billForm([{ qty: 10, unitCost: 1000, itemId: laptop }], { billDate: before }));
  });

  describe("invoices", () => {
    let id = 0;

    it("takes a new price: the old entry is undone, a new one posted, and what it said before is kept", async () => {
      id = (await A.createInvoice(form([{ qty: 2, unitPrice: 1500, itemId: laptop }]))).id;
      const [l] = await linesOf(id);
      const { number } = await inv(id);
      await CI.editInvoice(id, form([{ id: l.id, qty: 2, unitPrice: 1400, itemId: laptop }]), why());
      const now = await inv(id);
      expect([now.number, now.subtotal, now.vatAmount, now.total]).toEqual([number, 2800, 140, 2940]);
      expect((await linesOf(id))[0].id).toBe(l.id);
      expect(await balance("ar")).toBe(2940);
      expect(await balance("cogs")).toBe(2000);
      const entries = await db.select().from(schema.journalEntries).where(D.and(D.eq(schema.journalEntries.sourceType, "invoice"), D.eq(schema.journalEntries.sourceId, id))).orderBy(schema.journalEntries.id);
      // the sale, its stock, the sale undone, the sale again: stock did not change, so it was left alone
      expect(entries.map((e) => e.purpose)).toEqual(["post", "stock", "post:rev", "post~2"]);
      const [v] = await C.listCorrections("invoice", id);
      expect(v).toMatchObject({ version: 1, reason: "typed wrong", by: "accountant" });
      expect(v.changes.join(" | ")).toMatch(/Goods: price .*1,500.00 → .*1,400.00 \| Total: .*3,150.00 → .*2,940.00/);
      await agrees();
    });

    it("redoes the stock when the quantity changes, and can be corrected again", async () => {
      const [l] = await linesOf(id);
      await CI.editInvoice(id, form([{ id: l.id, qty: 3, unitPrice: 1400, itemId: laptop }, { description: "Set-up", qty: 1, unitPrice: 100 }]), why(1));
      expect((await item(laptop)).onHand).toBe(7);
      expect(await balance("cogs")).toBe(3000);
      expect((await linesOf(id)).map((x) => [x.position, x.description])).toEqual([[0, "Goods"], [1, "Set-up"]]);
      await agrees();
      const [a, b] = await linesOf(id);
      await CI.editInvoice(id, form([{ id: b.id, description: "Set-up", qty: 1, unitPrice: 100 }, { id: a.id, qty: 1, unitPrice: 1400, itemId: laptop }]), why(2));
      expect((await item(laptop)).onHand).toBe(9);
      expect((await linesOf(id)).map((x) => x.id)).toEqual([b.id, a.id]);
      await agrees();
    });

    it("moves to another day, stock and all", async () => {
      const ls = await linesOf(id);
      const ar0 = await on("ar", before);
      await CI.editInvoice(id, form(ls.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unitPrice: l.unitPrice, itemId: l.itemId ?? undefined })), { issueDate: before }), why(3));
      const now = await inv(id);
      expect([now.issueDate, now.supplyDate]).toEqual([before, before]);
      expect((await on("ar", before)) - ar0).toBe(now.total);
      expect(await on("ar", today)).toBe(0);
      const [m] = await db.select().from(schema.stockMoves).where(D.and(D.eq(schema.stockMoves.sourceType, "invoice"), D.eq(schema.stockMoves.sourceId, id), D.eq(schema.stockMoves.kind, "sale"), D.eq(schema.stockMoves.voided, false)));
      expect(m.date).toBe(before);
      await agrees();
    });

    it("changes the address or their PO number without touching the books", async () => {
      const ls = (await linesOf(id)).map((l) => ({ id: l.id, description: l.description, qty: l.qty, unitPrice: l.unitPrice, itemId: l.itemId ?? undefined }));
      const n = () => num(D.sql`SELECT count(*)::int n FROM journal_entries WHERE organization_id = ${orgId}`);
      const n0 = await n();
      await CI.editInvoice(id, form(ls, { issueDate: before, customerRef: "LPO-9" }), why(4));
      expect((await inv(id)).customerRef).toBe("LPO-9");
      expect(await n()).toBe(n0);
      await expect(CI.editInvoice(id, form(ls, { issueDate: before, customerRef: "LPO-9" }), why(5))).rejects.toThrow("Nothing was changed.");
    });

    it("asks for a reason, and never overwrites somebody else's change", async () => {
      const ls = (await linesOf(id)).map((l) => ({ id: l.id, qty: l.qty, unitPrice: 999, itemId: l.itemId ?? undefined }));
      await expect(CI.editInvoice(id, form(ls), { reason: " ", version: 5 })).rejects.toThrow("Say why it is changed");
      await expect(CI.editInvoice(id, form(ls), why(2))).rejects.toThrow(/Somebody else changed this/);
    });

    it("leaves goods that moved since alone, but still takes a new price", async () => {
      const other = (await A.createInvoice(form([{ qty: 1, unitPrice: 1500, itemId: laptop }]))).id;
      const ls = await linesOf(id);
      const lines = (qty: number, unitPrice: number) => ls.map((l) => ({ id: l.id, description: l.description, qty: l.itemId ? qty : l.qty, unitPrice: l.itemId ? unitPrice : l.unitPrice, itemId: l.itemId ?? undefined }));
      await expect(CI.editInvoice(id, form(lines(2, 1400), { issueDate: before, customerRef: "LPO-9" }), why(5))).rejects.toThrow(/have moved since/);
      await agrees();
      await CI.editInvoice(id, form(lines(1, 1350), { issueDate: before, customerRef: "LPO-9" }), why(5));
      expect((await inv(id)).subtotal).toBe(1450);
      await agrees();
      await A.cancelInvoice(other, "not needed", { goodsBack: true });
      await agrees();
    });

    it("keeps the customer's payments: no total below them, no date after them, no other customer", async () => {
      const r = await A.createInvoice(form([{ qty: 1, unitPrice: 200 }]));
      await A.recordPayment(r.id, { paidOn: today, amount: 210, method: "cash" });
      const [l] = await linesOf(r.id);
      const taskOf = async () => (await db.select().from(schema.tasks).where(D.eq(schema.tasks.title, `Collect payment: ${r.number}`)))[0];
      expect((await taskOf()).status).toBe("done");
      await expect(CI.editInvoice(r.id, form([{ id: l.id, qty: 1, unitPrice: 150 }]), why())).rejects.toThrow(/more than the new total/);
      await expect(CI.editInvoice(r.id, form([{ id: l.id, qty: 1, unitPrice: 200 }], { companyId: supplierId }), why())).rejects.toThrow(/has payments/);
      await CI.editInvoice(r.id, form([{ id: l.id, qty: 1, unitPrice: 300 }]), why());
      // owed again, so somebody has to collect it again
      expect((await taskOf()).status).toBe("open");
      await agrees();
    });

    it("another customer, when nothing ties it to the first", async () => {
      const r = await A.createInvoice(form([{ qty: 1, unitPrice: 50 }]));
      const other = (await db.insert(schema.contacts).values({ name: `${tag} Other`, nameNorm: `${tag.toLowerCase()} other`, region: "Dubai" }).returning({ id: schema.contacts.id }))[0].id;
      const [l] = await linesOf(r.id);
      await CI.editInvoice(r.id, form([{ id: l.id, qty: 1, unitPrice: 50 }], { companyId: other }), why());
      expect(await num(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float n FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = 'ar' AND l.party_id = ${other}`)).toBe(52.5);
      expect((await inv(r.id)).customerName).toBe(`${tag} Other`);
      await agrees();
    });

    it("says no once there is a credit note, it is cancelled, or its period is locked", async () => {
      const r = await A.createInvoice(form([{ qty: 2, unitPrice: 100 }]));
      const [l] = await linesOf(r.id);
      const change = () => CI.editInvoice(r.id, form([{ id: l.id, qty: 2, unitPrice: 90 }]), why());
      const set = (lockDate: string | null) => db.update(schema.accountingSettings).set({ lockDate }).where(D.eq(schema.accountingSettings.organizationId, orgId));
      await set(today);
      await expect(change()).rejects.toThrow(/locked up to.*credit note/);
      // a detail that is not in the books may still change
      await CI.editInvoice(r.id, form([{ id: l.id, qty: 2, unitPrice: 100 }], { customerRef: "PO 1" }), why());
      await set(null);
      await N.createCreditNote(r.id, { issueDate: today, reason: "one back", lines: [{ itemId: l.id, qty: 1, unitPrice: 100 }] });
      await expect(CI.editInvoice(r.id, form([{ id: l.id, qty: 2, unitPrice: 90 }]), why(1))).rejects.toThrow(/has a credit note/);
      const c = await A.createInvoice(form([{ qty: 1, unitPrice: 10 }]));
      await A.cancelInvoice(c.id, "not needed");
      await expect(CI.editInvoice(c.id, form([{ qty: 1, unitPrice: 20 }]), why())).rejects.toThrow(/is cancelled/);
      await agrees();
      // what happened, oldest first, as the invoice page shows it
      const T = await import("@/lib/doc-timeline");
      const steps = (await T.docTimeline("invoice", r.id)).map((s) => s.label);
      expect(steps[0]).toBe("Invoice made");
      expect(steps).toContain("Corrected");
      expect(steps.some((s) => /^Credit note .+ · /.test(s))).toBe(true);
      // cancelling an issued invoice makes its full credit note
      const gone = (await T.docTimeline("invoice", c.id)).map((s) => s.label);
      expect(gone.slice(0, 2)).toEqual(["Invoice made", "Cancelled"]);
      expect(gone[2]).toMatch(/^Credit note /);
    });
  });

  describe("bills and expenses", () => {
    it("takes a new cost for goods still on the shelf, and the stock is worth that", async () => {
      const mouse = (await (await import("@/app/(app)/items/actions")).saveItem({ name: `${tag} Mouse`, trackStock: true })).id;
      const f = billForm([{ qty: 4, unitCost: 50, itemId: mouse }, { description: "Delivery", qty: 1, unitCost: 20 }]);
      const b = await P.createBill(f);
      const ls = await billLines(b.id);
      const cogs0 = await balance("cogs");
      await CB.editBill(b.id, { ...f, lines: [{ id: ls[0].id, description: "Goods", qty: 5, unitCost: 40, itemId: mouse }, { id: ls[1].id, description: "Delivery", qty: 1, unitCost: 30 }] }, why());
      expect(await item(mouse)).toMatchObject({ onHand: 5, stockValue: 200, avgCost: 40 });
      expect((await balance("cogs")) - cogs0).toBe(10);
      await agrees();

      // sold since: the goods stay as they are, the rest can still change
      const sale = await A.createInvoice(form([{ qty: 5, unitPrice: 90, itemId: mouse }]));
      await expect(CB.editBill(b.id, { ...f, lines: [{ id: ls[0].id, description: "Goods", qty: 5, unitCost: 45, itemId: mouse }] }, why(1))).rejects.toThrow(/have moved since/);
      await CB.editBill(b.id, { ...f, supplierRef: `${tag}-new`, lines: [{ id: ls[0].id, description: "Goods", qty: 5, unitCost: 40, itemId: mouse }, { id: ls[1].id, description: "Delivery", qty: 1, unitCost: 35 }] }, why(1));
      expect(await item(mouse)).toMatchObject({ onHand: 0, stockValue: 0 });
      await agrees();
      await A.cancelInvoice(sale.id, "not needed", { goodsBack: true });
      await agrees();
      // and it can still be voided as a whole afterwards? not once its goods moved
      await expect(P.voidBill(b.id, "wrong bill")).rejects.toThrow(/have moved since/);
    });

    it("a corrected bill can be voided like any other", async () => {
      const f = billForm([{ qty: 1, unitCost: 100 }]);
      const b = await P.createBill(f);
      const [l] = await billLines(b.id);
      await CB.editBill(b.id, { ...f, lines: [{ id: l.id, description: "Goods", qty: 1, unitCost: 120 }] }, why());
      await P.voidBill(b.id, "wrong bill");
      await agrees();
      const steps = await (await import("@/lib/doc-timeline")).docTimeline("bill", b.id);
      expect(steps.map((s) => s.label)).toEqual(["Bill made", "Corrected", "Voided"]);
      expect(steps.at(-1)?.note).toBe("wrong bill");
      await expect(CB.editBill(b.id, { ...f, lines: [{ id: l.id, description: "Goods", qty: 1, unitCost: 130 }] }, why(1))).rejects.toThrow(/was voided/);
    });

    it("the same supplier invoice is still not entered twice", async () => {
      const f1 = billForm([{ qty: 1, unitCost: 10 }]);
      await P.createBill(f1);
      const f2 = billForm([{ qty: 1, unitCost: 10 }]);
      const b2 = await P.createBill(f2);
      const [l] = await billLines(b2.id);
      await expect(CB.editBill(b2.id, { ...f2, supplierRef: f1.supplierRef, lines: [{ id: l.id, description: "Goods", qty: 1, unitCost: 10 }] }, why())).rejects.toThrow(/already entered as/);
    });

    it("an expense changes with its payment", async () => {
      const f = { paidOn: today, category: "transport", paidTo: "Fuel station", description: "Fuel", amount: 100, taxCode: "SR", method: "cash" as const };
      const e = await P.createExpense(f);
      const cash0 = await balance("cash");
      const bank0 = await balance("bank");
      await CB.editExpense(e.id, { ...f, amount: 80, category: "office", method: "bank", reference: "FT-1", paidOn: before }, why());
      const [b] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, e.id));
      expect([b.billDate, b.category, b.subtotal, b.total]).toEqual([before, "office", 80, 84]);
      const [p] = await db.select().from(schema.supplierPayments).where(D.eq(schema.supplierPayments.number, e.voucher));
      expect([p.paidOn, p.amount, p.method, p.reference]).toEqual([before, 84, "bank", "FT-1"]);
      expect((await balance("cash")) - cash0).toBe(105);
      expect((await balance("bank")) - bank0).toBe(-84);
      expect(await balance("exp_transport")).toBe(0);
      expect(await balance("exp_office")).toBe(80);
      await agrees();
      await P.voidBill(e.id, "not ours");
      expect(await balance("exp_office")).toBe(0);
      await agrees();
    });
  });

  describe("payments", () => {
    it("a receipt's amount, day and account: what it pays follows", async () => {
      const i = await A.createInvoice(form([{ qty: 1, unitPrice: 1000 }], { issueDate: before }));
      const r = await A.recordPayment(i.id, { paidOn: today, amount: 1000, method: "cash" });
      const bank0 = await balance("bank");
      const paid = async () => num(D.sql`SELECT coalesce(sum(amount), 0)::float n FROM payment_allocations WHERE invoice_id = ${i.id} AND voided_at IS NULL`);
      await CI.editReceipt(r.id, { paidOn: before, amount: 900, method: "bank", reference: "TT-5" }, why());
      expect(await paid()).toBe(900);
      expect((await balance("bank")) - bank0).toBe(900);
      await agrees();
      // more than the invoice: the rest is an advance
      await CI.editReceipt(r.id, { paidOn: before, amount: 1200, method: "bank", reference: "TT-5" }, why(1));
      expect(await paid()).toBe(1050);
      await agrees();
      expect((await C.listCorrections("payment", r.id)).map((v) => v.version)).toEqual([2, 1]);
      await A.voidPayment(r.id, "bounced");
      expect(await paid()).toBe(0);
      await agrees();
    });

    it("an advance applied later and money taken off again come out right", async () => {
      const i = await A.createInvoice(form([{ qty: 1, unitPrice: 200 }], { issueDate: before }));
      const i2 = await A.createInvoice(form([{ qty: 1, unitPrice: 100 }], { issueDate: before }));
      const r = await A.createReceipt({ companyId, paidOn: before, amount: 500, method: "cash", allocations: [{ invoiceId: i2.id, amount: 105 }] });
      const [off] = await db.select().from(schema.paymentAllocations).where(D.eq(schema.paymentAllocations.paymentId, r.id));
      await A.removeAllocation(off.id, "wrong invoice");
      await A.applyAdvance({ paymentId: r.id, invoiceId: i.id, amount: 210, appliedOn: today });
      await agrees();
      await CI.editReceipt(r.id, { paidOn: before, amount: 450, method: "cash" }, why());
      await agrees();
      await expect(CI.editReceipt(r.id, { paidOn: today, amount: 450, method: "bank" }, why(1))).rejects.toThrow(/bank reference/);
    });

    it("several invoices keep their parts, so the payment cannot be less", async () => {
      const a = await A.createInvoice(form([{ qty: 1, unitPrice: 100 }]));
      const b = await A.createInvoice(form([{ qty: 1, unitPrice: 100 }]));
      const r = await A.createReceipt({ companyId, paidOn: today, amount: 210, method: "cash", allocations: [{ invoiceId: a.id, amount: 105 }, { invoiceId: b.id, amount: 105 }] });
      await expect(CI.editReceipt(r.id, { paidOn: today, amount: 200, method: "cash" }, why())).rejects.toThrow(/set against/);
      await CI.editReceipt(r.id, { paidOn: today, amount: 250, method: "cash" }, why());
      await agrees();
    });

    it("a payment to a supplier, and not the one inside an expense", async () => {
      const f = billForm([{ qty: 1, unitCost: 1000 }], { billDate: before });
      const b = await P.createBill(f);
      const v = await P.recordSupplierPayment(b.id, { paidOn: today, amount: 1050, method: "bank", reference: "FT-7" });
      await CB.editSupplierPayment(v.id, { paidOn: before, amount: 500, method: "cash" }, why());
      await agrees();
      const e = await P.createExpense({ paidOn: today, category: "office", paidTo: "Shop", description: "Paper", amount: 10, method: "cash" });
      const [p] = await db.select().from(schema.supplierPayments).where(D.eq(schema.supplierPayments.number, e.voucher));
      await expect(CB.editSupplierPayment(p.id, { paidOn: today, amount: 5, method: "cash" }, why())).rejects.toThrow(/expense itself/);
      await agrees();
    });
  });

  it("serial numbers follow the correction", async () => {
    const phone = (await (await import("@/app/(app)/items/actions")).saveItem({ name: `${tag} Phone`, trackStock: true, trackSerials: true })).id;
    await P.createBill(billForm([{ qty: 2, unitCost: 10, itemId: phone, serials: ["P1", "P2"] }]));
    const r = await A.createInvoice(form([{ qty: 1, unitPrice: 20, itemId: phone, serials: ["P1"] }]));
    const [l] = await linesOf(r.id);
    await CI.editInvoice(r.id, form([{ id: l.id, qty: 1, unitPrice: 20, itemId: phone, serials: ["P2"] }]), why());
    const s = await db.select().from(schema.stockSerials).where(D.eq(schema.stockSerials.itemId, phone)).orderBy(schema.stockSerials.serial);
    expect(s.map((x) => [x.serial, x.status])).toEqual([["P1", "in_stock"], ["P2", "sold"]]);
    await agrees();
  });

  it("is for people with the right to change each kind of paper", async () => {
    const r = await A.createInvoice(form([{ qty: 1, unitPrice: 30 }]));
    const pay = await A.recordPayment(r.id, { paidOn: today, amount: 10, method: "cash" });
    const f = billForm([{ qty: 1, unitCost: 10 }]);
    const b = await P.createBill(f);
    await as("sales");
    await expect(CB.editBill(b.id, f, why())).rejects.toThrow();
    await expect(CI.editReceipt(pay.id, { paidOn: today, amount: 5, method: "cash" }, why())).rejects.toThrow();
    await as("accountant");
  });

  it("leaves books the nightly checks agree with", async () => {
    await (await import("./helpers/books")).booksAgree(orgId);
  });
});
