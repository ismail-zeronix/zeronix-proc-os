import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chequeState } from "@/lib/bank-moves";
import { bankMoveLines, chequeClearedLines } from "@/lib/ledger/rules";
import { accountFits } from "@/lib/ledger/settings-rules";
import { newContact } from "./helpers/contacts";
import { adminQuery, createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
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
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

describe("bank rules", () => {
  it("books owner money as equity or a loan, interest as income, and a transfer as neither", () => {
    const m = { amount: 100, from: 1, to: 2, ownerAccount: null, description: "x" };
    const sides = (l: { account: number | string; debit?: number; credit?: number }[]) => l.map((x) => [x.account, x.debit ? "Dr" : "Cr"]);
    expect(sides(bankMoveLines({ ...m, kind: "transfer" }))).toEqual([[2, "Dr"], [1, "Cr"]]);
    expect(sides(bankMoveLines({ ...m, kind: "owner_in", from: null, ownerAccount: "owner_current" }))).toEqual([[2, "Dr"], ["owner_current", "Cr"]]);
    expect(sides(bankMoveLines({ ...m, kind: "owner_out", to: null, ownerAccount: "owner_loan" }))).toEqual([["owner_loan", "Dr"], [1, "Cr"]]);
    expect(sides(bankMoveLines({ ...m, kind: "interest", from: null }))).toEqual([[2, "Dr"], ["other_income", "Cr"]]);
    expect(() => bankMoveLines({ ...m, kind: "transfer", to: null })).toThrow();
    expect(sides(chequeClearedLines({ direction: "in", amount: 5, bankLedgerAccountId: 9, description: "" }))).toEqual([[9, "Dr"], ["cheques_in_hand", "Cr"]]);
    expect(sides(chequeClearedLines({ direction: "out", amount: 5, bankLedgerAccountId: 9, description: "" }))).toEqual([["cheques_issued", "Dr"], [9, "Cr"]]);
  });

  it("knows where a cheque stands, and which account fits which way to pay", () => {
    const c = { direction: "in", status: "held", dueOn: "2026-12-20" } as const;
    expect(chequeState(c, "2026-12-19").label).toBe("In hand");
    expect(chequeState(c, "2026-12-20").label).toBe("Deposit now");
    expect(chequeState({ ...c, direction: "out" }, "2026-12-21").label).toBe("Due now");
    expect(chequeState({ ...c, status: "cleared" }, "2026-12-21").label).toBe("Deposited");
    expect([accountFits("petty", "cash"), accountFits("bank", "cash"), accountFits("card", "card"), accountFits("card", "cheque"), accountFits("bank", "cheque")]).toEqual([true, false, true, false, true]);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("bank, cash and cheques (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/bank/actions");
  let I: typeof import("@/app/(app)/invoices/actions");
  let IC: typeof import("@/app/(app)/invoices/correct-actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let BD: typeof import("@/lib/bank-data");
  const tag = `ZZBK${Date.now()}`;
  const people: Record<string, number> = {};
  let orgId = 0, customerId = 0, supplierId = 0, bank = 0, cash = 0, today = "", n = 0;
  const day = (add: number) => new Date(Date.parse(`${today}T00:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  /** Balance of an account by its system key, debit positive, up to a day. */
  const bal = async (key: string, to = "2100-01-01") =>
    (await adminQuery<{ b: number }>("SELECT coalesce(sum(l.debit - l.credit), 0)::float AS b FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = $1 AND a.system_key = $2 AND e.date <= $3", [orgId, key, to]))[0].b;
  const owed = async (invoiceId: number) =>
    (await adminQuery<{ b: number }>("SELECT (i.total - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0))::float AS b FROM invoices i WHERE i.id = $1", [invoiceId]))[0].b;
  const cheque = async (paymentId: number, out = false) => (await db.select().from(schema.cheques).where(D.eq(out ? schema.cheques.supplierPaymentId : schema.cheques.paymentId, paymentId)))[0];
  const invoice = async (price: number, issueDate = day(-20)) =>
    (await I.createInvoice({ companyId: customerId, issueDate, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Goods", qty: 1, unitPrice: price, taxCode: "SR", lineKind: "product" }] })).id;
  const bill = async (cost: number, billDate = day(-20)) => (await B.createBill({ supplierId, supplierRef: `S-${++n}`, billDate, termsDays: 30, category: "cogs", lines: [{ description: "Goods", qty: 1, unitCost: cost, taxCode: "SR" }] })).id;
  const byCheque = (number: string, dueOn: string, b = "Emirates NBD") => ({ method: "cheque" as const, cheque: { number, bank: b, dueOn } });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/bank/actions");
    I = await import("@/app/(app)/invoices/actions");
    IC = await import("@/app/(app)/invoices/correct-actions");
    B = await import("@/app/(app)/bills/actions");
    BD = await import("@/lib/bank-data");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [orgId, day(-200)]);
    mockOrg.id = orgId;
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
    for (const role of ["owner", "accountant", "sales", "store"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    customerId = await newContact({ name: `${tag} Customer` }, "customer");
    supplierId = await newContact({ name: `${tag} Supplier` }, "supplier");
    const accounts = await BD.moneyAccounts();
    bank = accounts.find((a) => a.kind === "bank")!.id;
    cash = accounts.find((a) => a.kind === "cash")!.id;
  });
  afterAll(() => {
    mockOrg.id = 0;
  });

  it("moves owner money, transfers and interest, and shows the balance after each", async () => {
    const a = await A.createBankMove({ kind: "owner_in", movedOn: day(-30), amount: 10_000, toAccountId: bank, ownerAccount: "share_capital" });
    expect(a.number).toMatch(/^BT-\d{4}-0001$/);
    await A.createBankMove({ kind: "transfer", movedOn: day(-29), amount: 1500, fromAccountId: bank, toAccountId: cash });
    await A.createBankMove({ kind: "owner_out", movedOn: day(-28), amount: 200, fromAccountId: cash });
    await A.createBankMove({ kind: "interest", movedOn: day(-27), amount: 12.5, toAccountId: bank });
    expect([await bal("bank"), await bal("cash"), await bal("share_capital"), await bal("owner_current"), await bal("other_income")]).toEqual([8512.5, 1300, -10_000, 200, -12.5]);
    const [acc] = await BD.moneyAccounts(bank);
    expect(acc.balance).toBe(8512.5);
    const list = { q: "", dir: "desc" as const, size: 50, offset: 0 };
    const m = await BD.accountMovements(acc.accountId, list);
    expect(m.rows.map((r) => r.balance)).toEqual([8512.5, 8500, 10_000]);
    // the balance stays right whatever is searched
    expect((await BD.accountMovements(acc.accountId, { ...list, q: "Transfer" })).rows.map((r) => [r.out, r.balance])).toEqual([[1500, 8500]]);
    expect((await adminQuery<{ currency: string }>("SELECT currency FROM bank_moves WHERE id = $1", [a.id]))[0].currency).toBe("AED");
  });

  it("refuses a move that makes no sense", async () => {
    await expect(A.createBankMove({ kind: "transfer", movedOn: today, amount: 5, fromAccountId: bank, toAccountId: bank })).rejects.toThrow(/two different/);
    await expect(A.createBankMove({ kind: "transfer", movedOn: today, amount: 5, fromAccountId: bank })).rejects.toThrow(/goes into/);
    await expect(A.createBankMove({ kind: "owner_out", movedOn: today, amount: 5, fromAccountId: bank, ownerAccount: "share_capital" })).rejects.toThrow(/Share capital/);
    await expect(A.createBankMove({ kind: "interest", movedOn: day(1), amount: 5, toAccountId: bank })).rejects.toThrow(/future/);
    await expect(A.createBankMove({ kind: "interest", movedOn: today, amount: 0, toAccountId: bank })).rejects.toThrow(/above zero/);
    await expect(A.createBankMove({ kind: "interest", movedOn: today, amount: 5, toAccountId: 999_999_999 })).rejects.toThrow(/no longer exists/);
  });

  it("cancels a move: its effect is undone and it stays on the list", async () => {
    const before = await bal("bank");
    const r = await A.createBankMove({ kind: "interest", movedOn: today, amount: 77, toAccountId: bank });
    expect(await bal("bank")).toBe(before + 77);
    await A.cancelBankMove(r.id, "typed twice");
    expect(await bal("bank")).toBe(before);
    await expect(A.cancelBankMove(r.id, "again please")).rejects.toThrow(/already cancelled/);
  });

  it("holds a customer's cheque until it is deposited", async () => {
    const [bank0, ar0] = [await bal("bank"), await bal("ar")];
    const inv = await invoice(1000);
    const p = await I.recordPayment(inv, { paidOn: day(-10), amount: 1050, ...byCheque("000101", day(-2)) });
    expect(p.fullyPaid).toBe(true);
    expect([await owed(inv), (await bal("ar")) - ar0, await bal("cheques_in_hand"), (await bal("bank")) - bank0]).toEqual([0, 0, 1050, 0]);
    const [row] = await db.select().from(schema.payments).where(D.eq(schema.payments.id, p.id));
    expect(row.reference).toContain("No. 000101, Emirates NBD");
    expect(row.bankAccountId).toBeNull();
    const c = await cheque(p.id);
    expect(c).toMatchObject({ status: "held", direction: "in", amount: 1050, currency: "AED", bankAccountId: null });
    await expect(A.clearCheque(c.id, { on: day(-3) })).rejects.toThrow(/date on the cheque/);
    await A.clearCheque(c.id, { on: day(-1), bankAccountId: bank });
    expect([await bal("cheques_in_hand"), (await bal("bank")) - bank0, (await bal("bank", day(-2))) - (await bal("bank", day(-3)))]).toEqual([0, 1050, 0]);
    await expect(A.clearCheque(c.id, { on: today, bankAccountId: bank })).rejects.toThrow(/not in hand/);
    // deposited: the receipt cannot simply be voided, the cheque comes first
    await expect(I.voidPayment(p.id, "by mistake")).rejects.toThrow(/was deposited/);
  });

  it("a returned cheque takes the money out again that day, and the invoice is owed", async () => {
    const inv = await invoice(200);
    const p = await I.recordPayment(inv, { paidOn: day(-10), amount: 210, ...byCheque("000102", day(-9)) });
    const c = await cheque(p.id);
    const [bank0, ar0] = [await bal("bank"), await bal("ar")];
    await A.clearCheque(c.id, { on: day(-8), bankAccountId: bank });
    await expect(A.returnCheque(c.id, { on: day(-9), reason: "no funds" })).rejects.toThrow(/before that day/);
    const r = await A.returnCheque(c.id, { on: day(-5), reason: "no funds in the account" });
    expect(r.payment).toBe(p.number);
    expect(await owed(inv)).toBe(210);
    expect([await bal("cheques_in_hand"), (await bal("bank")) - bank0, (await bal("ar")) - ar0]).toEqual([0, 0, 210]);
    // it was in the bank in between, and the books keep that
    expect((await bal("bank", day(-6))) - (await bal("bank", day(-9)))).toBe(210);
    expect(await cheque(p.id)).toMatchObject({ status: "returned", returnedOn: day(-5), returnReason: "no funds in the account" });
    const [row] = await db.select().from(schema.payments).where(D.eq(schema.payments.id, p.id));
    expect(row.voidReason).toContain("cheque 000102 returned");
    // the same cheque may be presented again
    await I.recordPayment(inv, { paidOn: day(-4), amount: 210, ...byCheque("000102", day(-4)) });
    expect(await owed(inv)).toBe(0);
  });

  it("takes back a deposit marked by mistake, voids a cheque still in hand, and refuses one entered twice", async () => {
    const inv = await invoice(100);
    const p = await I.recordPayment(inv, { paidOn: day(-10), amount: 105, ...byCheque("000103", day(-9)) });
    await expect(I.recordPayment(await invoice(100), { paidOn: day(-10), amount: 105, ...byCheque("000103", day(-9)) })).rejects.toThrow(/already entered/);
    const c = await cheque(p.id);
    const [bank0, hand0] = [await bal("bank"), await bal("cheques_in_hand")];
    await A.clearCheque(c.id, { on: day(-8), bankAccountId: bank });
    await A.unclearCheque(c.id);
    expect([(await bal("bank")) - bank0, (await bal("cheques_in_hand")) - hand0]).toEqual([0, 0]);
    expect(await cheque(p.id)).toMatchObject({ status: "held", clearedOn: null, bankAccountId: null });
    // deposited again: posted a second time
    await A.clearCheque(c.id, { on: day(-7), bankAccountId: bank });
    expect((await bal("bank")) - bank0).toBe(105);
    await A.unclearCheque(c.id);
    await I.voidPayment(p.id, "the customer took it back");
    expect(await cheque(p.id)).toMatchObject({ status: "cancelled" });
    expect([await owed(inv), (await bal("cheques_in_hand")) - hand0]).toEqual([105, -105]);
  });

  it("a cheque payment has its cheque, is not corrected, and other payments have none", async () => {
    const inv = await invoice(100);
    await expect(I.recordPayment(inv, { paidOn: day(-10), amount: 105, method: "cheque" })).rejects.toThrow(/number and the date/);
    const p = await I.recordPayment(inv, { paidOn: day(-10), amount: 105, ...byCheque("000104", day(30)) });
    const { paymentsToEdit } = await import("@/lib/corrections-data");
    expect((await paymentsToEdit("customer", [p.id])).size).toBe(0);
    await expect(IC.editReceipt(p.id, { paidOn: day(-10), amount: 100, method: "cash" }, { reason: "wrong amount", version: 0 })).rejects.toThrow(/cheque is not corrected/);
    const card = await I.recordPayment(await invoice(10), { paidOn: day(-1), amount: 10.5, method: "card" });
    expect(await cheque(card.id)).toBeUndefined();
    expect((await db.select().from(schema.payments).where(D.eq(schema.payments.id, card.id)))[0].bankAccountId).toBe(bank);
  });

  it("our own cheque leaves the bank only when it is paid, and comes back when it is returned", async () => {
    const [bank0, ap0] = [await bal("bank"), await bal("ap")];
    const b = await bill(400);
    const p = await B.recordSupplierPayment(b, { paidOn: day(-10), amount: 420, ...byCheque("700001", day(-6), "") });
    expect([(await bal("ap")) - ap0, await bal("cheques_issued"), (await bal("bank")) - bank0]).toEqual([0, -420, 0]);
    const c = await cheque(p.id, true);
    expect(c).toMatchObject({ direction: "out", bankAccountId: bank, status: "held" });
    await A.clearCheque(c.id, { on: day(-5) });
    expect([await bal("cheques_issued"), (await bal("bank")) - bank0]).toEqual([0, -420]);
    await expect(B.voidSupplierPayment(p.id, "by mistake")).rejects.toThrow(/paid by the bank/);
    await A.returnCheque(c.id, { on: day(-4), reason: "signature differs" });
    expect([(await bal("ap")) - ap0, await bal("cheques_issued"), (await bal("bank")) - bank0]).toEqual([-420, 0, 0]);
  });

  it("lists cheques by where they are, and counts what is due", async () => {
    const list = { page: 1, size: 50, offset: 0, sort: "due", dir: "asc" as const, q: "" };
    const inHand = await BD.chequePage("in", list);
    expect(inHand.rows.map((r) => r.number)).toEqual(["000102", "000104"]);
    expect(inHand.due).toEqual({ in: 1, out: 0 });
    expect(inHand.tiles.returned.n).toBe(2);
    expect((await BD.chequePage("all", { ...list, q: "7000" })).rows.map((r) => [r.direction, r.who])).toEqual([["out", `${tag} Supplier`]]);
    expect((await BD.heldCheques()).map((h) => [h.direction, h.n, h.due])).toEqual([["in", 2, 1], ["out", 0, 0]]);
  });

  it("a bank charge is an expense with its VAT", async () => {
    const [bank0, vat0] = [await bal("bank"), await bal("vat_input")];
    await B.createExpense({ paidOn: today, category: "bank", paidTo: "Bank", description: "Bank charge", amount: 25, taxCode: "SR", method: "bank", reference: "Bank charge", bankAccountId: bank });
    expect([(await bal("bank")) - bank0, await bal("exp_bank"), (await bal("vat_input")) - vat0]).toEqual([-26.25, 25, 1.25]);
  });

  it("books what was entered before the books were switched on", async () => {
    const start = (d: string | null) => adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [orgId, d]);
    const keys = ["bank", "cheques_in_hand", "ar", "other_income"];
    const all = async () => Promise.all(keys.map((k) => bal(k)));
    const before = await all();
    await start(null);
    await A.createBankMove({ kind: "interest", movedOn: day(-2), amount: 3, toAccountId: bank });
    const p = await I.recordPayment(await invoice(20), { paidOn: day(-2), amount: 21, ...byCheque("000105", day(-2)) });
    await A.clearCheque((await cheque(p.id)).id, { on: day(-1), bankAccountId: bank });
    expect(await all()).toEqual(before);
    await start(day(-200));
    const { withOrg } = await import("@/lib/org");
    const docs = await import("@/lib/ledger/documents");
    const r = await withOrg(orgId, (tx) => docs.postExistingDocuments(tx, orgId, null));
    expect(r.byType).toEqual({ invoice: 1, receipt: 1, bank_move: 1, cheque: 1 });
    expect((await all()).map((x, i) => x - before[i])).toEqual([24, 0, 0, -3]);
    expect((await withOrg(orgId, (tx) => docs.postExistingDocuments(tx, orgId, null))).posted).toBe(0);
  });

  it("the books still balance, and customers and suppliers still agree", async () => {
    const C = await import("@/lib/ledger/checks");
    const { checks } = await C.booksChecks(orgId);
    expect(C.booksOff(checks)).toEqual([]);
    expect(checks.map((c) => c.key)).toEqual(expect.arrayContaining(["balance", "ar", "ap", "chequesIn", "vat"]));
  });

  it("posts nothing on a closed day", async () => {
    await adminQuery("UPDATE accounting_settings SET lock_date = $2 WHERE organization_id = $1", [orgId, day(-3)]);
    await expect(A.createBankMove({ kind: "interest", movedOn: day(-3), amount: 5, toAccountId: bank })).rejects.toThrow(/locked/);
    const c = (await BD.chequePage("in", { page: 1, size: 50, offset: 0, sort: "due", dir: "asc", q: "" })).rows[0];
    await expect(A.clearCheque(c.id, { on: day(-4), bankAccountId: bank })).rejects.toThrow(/locked/);
    expect((await db.select().from(schema.cheques).where(D.eq(schema.cheques.id, c.id)))[0].status).toBe("held");
    await adminQuery("UPDATE accounting_settings SET lock_date = NULL WHERE organization_id = $1", [orgId]);
  });

  it("is for the owner and the accountant: sales may take a cheque but not see the bank", async () => {
    const G = await import("@/lib/access/guard");
    await as("sales");
    expect(await G.allowed("bank.see")).toBeNull();
    await expect(A.createBankMove({ kind: "interest", movedOn: today, amount: 5, toAccountId: bank })).rejects.toThrow(/may not/);
    await as("store");
    expect(await G.allowed("bank.see")).toBeNull();
    await as("owner");
    expect(await G.allowed("bank.cancel")).not.toBeNull();
    await as("accountant");
  });

  it("another company sees none of it, and its rial amounts keep three decimals", async () => {
    const other = (await createTestOrg({ name: `${tag} Muscat`, country: "OM", vatFrom: null }))[0].id;
    await adminQuery("UPDATE organizations SET base_currency = 'OMR', tax_regime = 'OM_VAT' WHERE id = $1", [other]);
    await (await import("@/lib/ledger/setup")).ledgerReady(other);
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [other, day(-200)]);
    const { withOrg } = await import("@/lib/org");
    const docs = await import("@/lib/ledger/documents");
    await withOrg(other, async (tx) => {
      const acc = await docs.paymentAccount(tx, other, null, "bank");
      const [m] = await tx.insert(schema.bankMoves).values({ number: "BT-1", kind: "interest", movedOn: today, amount: 1.125, toAccountId: acc.bankAccountId }).returning();
      expect(m.currency).toBe("OMR");
      await docs.postBankMove(tx, other, m.id, null);
      const r = await tx.execute<{ n: number; b: number }>(D.sql`SELECT (SELECT count(*)::int FROM cheques) AS n, (SELECT sum(l.debit)::float FROM journal_lines l) AS b`);
      expect(r.rows[0]).toEqual({ n: 0, b: 1.125 });
    });
  });
});
