import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { guessColumns } from "@/lib/import-center/read";
import { columnsMissing, leaveOutKnown, readStatement, standing, STATEMENT_FIELDS, suggest, type StatementColumns } from "@/lib/statement-read";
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

/** Rows as a file gives them: the headings first. */
const read = (table: string[][], columns?: StatementColumns) => {
  const c = columns ?? (guessColumns(table[0], STATEMENT_FIELDS) as StatementColumns);
  return readStatement(table.slice(1).map((cells, i) => ({ no: i + 2, cells })), c);
};

describe("reading a bank statement", () => {
  it("debit and credit columns, with the balance before and after worked out from the file", () => {
    const r = read([
      ["Transaction Date", "Value Date", "Narration", "Debit", "Credit", "Running Balance"],
      ["01/12/2026", "01/12/2026", "TT REF 8801 AL FAJR", "", "48,237.00", "58,237.00"],
      ["02/12/2026", "02/12/2026", "CHQ 700218", "36,540.00", "", "21,697.00"],
      ["", "", "TECHLINE DISTRIBUTION", "", "", ""],
      ["03/12/2026", "03/12/2026", "CHARGES", "52.50", "0.00", "21,644.50"],
      ["", "", "Closing balance", "", "", "21,644.50"],
    ]);
    expect(r.lines).toEqual([
      { date: "2026-12-01", description: "TT REF 8801 AL FAJR", reference: "", amount: 48237 },
      { date: "2026-12-02", description: "CHQ 700218 TECHLINE DISTRIBUTION", reference: "", amount: -36540 },
      { date: "2026-12-03", description: "CHARGES", reference: "", amount: -52.5 },
    ]);
    expect([r.opening, r.closing, r.problems]).toEqual([10_000, 21_644.5, []]);
  });

  it("newest first is turned round, also when all lines are of one day", () => {
    const r = read([
      ["Date", "Description", "Amount", "Balance"],
      ["05-Dec-2026", "third", "-5.000", "95.000"],
      ["05-Dec-2026", "second", "(20.000)", "100.000"],
      ["05-Dec-2026", "first", "70.000", "120.000"],
    ]);
    expect(r.lines.map((l) => l.description)).toEqual(["first", "second", "third"]);
    expect([r.opening, r.closing]).toEqual([50, 95]);
  });

  it("one amount column with Cr and Dr beside it or in it, and a balance brought forward", () => {
    const side = read([
      ["Date", "Details", "Amount", "Dr/Cr"],
      ["2026-12-01", "Balance B/F", "500.00", "Cr"],
      ["2026-12-01", "in", "100.00", "CR"],
      ["2026-12-02", "out", "40.00", "DR"],
    ]);
    expect([side.lines.map((l) => l.amount), side.opening, side.closing]).toEqual([[100, -40], 500, 560]);
    const inside = read([
      ["Date", "Details", "Amount"],
      ["2026-12-01", "in", "100.00 Cr"],
      ["2026-12-02", "out", "40.00 Dr"],
    ]);
    expect([inside.lines.map((l) => l.amount), inside.opening, inside.closing]).toEqual([[100, -40], null, null]);
  });

  it("an overdrawn account, Arabic headings and figures, and a payee called Total", () => {
    const r = read([
      ["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
      ["٠١/١٢/٢٠٢٦", "TOTAL ENERGIES FUEL", "١٥٠٫٥٠٠", "", "٥٠٫٥٠٠ Dr"],
      ["٠٢/١٢/٢٠٢٦", "ايداع نقدي", "", "٢٠٠", "١٤٩٫٥٠٠ Cr"],
      ["المجموع", "", "١٥٠٫٥٠٠", "٢٠٠", ""],
    ]);
    expect(r.lines.map((l) => l.amount)).toEqual([-150.5, 200]);
    expect([r.opening, r.closing]).toEqual([100, 149.5]);
  });

  it("says what it could not read, and what it has to be told", () => {
    const r = read([["Date", "Description", "Debit", "Credit"], ["soon", "x", "5", ""], ["2026-12-01", "y", "five", ""], ["2026-12-02", "z", "", "5"]]);
    expect([r.lines.length, r.problems.map((p) => p.no)]).toEqual([1, [2, 3]]);
    expect(columnsMissing({ date: 0 })).toMatch(/money in/);
    expect(columnsMissing({ in: 0 })).toMatch(/date/);
    expect(columnsMissing({ date: 0, in: 1 })).toBeNull();
  });

  it("leaves out what an earlier statement had, but keeps a second payment that looks the same", () => {
    const l = { date: "2026-12-01", description: "POS  Fuel", reference: "", amount: -50 };
    const r = leaveOutKnown([l, l, { ...l, date: "2026-12-02" }], [{ ...l, description: "pos fuel" }]);
    expect([r.fresh.length, r.known.length]).toEqual([2, 1]);
  });
});

describe("finding the same money in the books", () => {
  const bank = (id: number, amount: number, text: string, date = "2026-12-10") => ({ id, amount, text, date });
  it("goes by amount, then number, then name, then day", () => {
    const s = suggest(
      [bank(1, 500, "TT REF 8801 AL FAJR LOGISTICS"), bank(2, 500, "INWARD TRANSFER MARINA BAY"), bank(3, -75, "FEE")],
      [bank(11, 500, "Marina Bay Properties payment", "2026-12-09"), bank(12, 500, "Al Fajr Logistics TT 8801", "2026-12-01"), bank(13, 75, "Interest")],
    );
    expect(s.get(1)).toEqual({ bookId: 12, sure: true, why: "reference" });
    expect(s.get(2)).toEqual({ bookId: 11, sure: true, why: "name" });
    expect(s.has(3)).toBe(false); // in is not out
  });
  it("is not sure when two fit as well, finds a cheque by its number, and looks only near the day", () => {
    const two = suggest([bank(1, 50, "TRANSFER")], [bank(11, 50, "A"), bank(12, 50, "B", "2026-12-11")]);
    expect(two.get(1)).toMatchObject({ bookId: 11, sure: false });
    expect(suggest([bank(1, -50, "CHQ 004417")], [bank(11, -50, "Cheque 4417 (PV-1)"), bank(12, -50, "other")]).get(1)).toEqual({ bookId: 11, sure: true, why: "reference" });
    expect(suggest([bank(1, 50, "x")], [bank(11, 50, "x", "2026-10-01")]).size).toBe(0);
    // one entry is never given to two lines
    expect([...suggest([bank(1, 50, "x"), bank(2, 50, "y")], [bank(11, 50, "z")]).values()]).toEqual([{ bookId: 11, sure: false, why: "amount" }]);
  });
  it("works out what the bank should have", () => {
    expect(standing({ books: 1000.125, outstanding: 200.1, ahead: 50, closing: 850.025 })).toEqual({ atBank: 850.025, difference: 0 });
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("bank statements against the books (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let A: typeof import("@/app/(app)/bank/actions");
  let W: typeof import("@/app/(app)/bank/statement-actions");
  let I: typeof import("@/app/(app)/invoices/actions");
  let IC: typeof import("@/app/(app)/invoices/correct-actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let BC: typeof import("@/app/(app)/bills/correct-actions");
  let SD: typeof import("@/lib/statement-data");
  let POST: typeof import("@/app/api/bank-statement/route").POST;
  const tag = `ZZST${Date.now()}`;
  const people: Record<string, number> = {};
  let orgId = 0, customerId = 0, bank = 0, cash = 0, today = "", sid = 0;
  const day = (add: number) => new Date(Date.parse(`${today}T00:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const csv = (opening: number, lines: [string, string, number][], shown?: number) => {
    let b = opening;
    return ["Date,Description,Debit,Credit,Balance", ...lines.map(([d, t, a], i) => { b = Math.round((b + a) * 1000) / 1000; return `${d},${t},${a < 0 ? -a : ""},${a > 0 ? a : ""},${shown != null && i === lines.length - 1 ? shown : b}`; })].join("\n");
  };
  const send = async (text: string, ask: Record<string, unknown> = {}, name = "statement.csv") => {
    const form = new FormData();
    form.set("file", new File([text], name));
    form.set("ask", JSON.stringify({ account: bank, ...ask }));
    const res = await POST({ formData: async () => form } as never);
    return { status: res.status, ...((await res.json()) as Record<string, never>) } as { status: number; id?: number; error?: string; stop?: string | null; note?: string | null; count?: number; known?: number; opening?: number; closing?: number; fromFile?: boolean };
  };
  const sheet = async (id = sid) => (await SD.statementSheet(db as never, id))!;
  const invoice = async (price: number) => (await I.createInvoice({ companyId: customerId, issueDate: day(-30), termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Goods", qty: 1, unitPrice: price, taxCode: "SR", lineKind: "product" }] })).id;
  const pay = async (amount: number, paidOn: string, reference: string) => I.recordPayment(await invoice(amount), { paidOn, amount, method: "bank", reference, bankAccountId: bank });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    A = await import("@/app/(app)/bank/actions");
    W = await import("@/app/(app)/bank/statement-actions");
    I = await import("@/app/(app)/invoices/actions");
    IC = await import("@/app/(app)/invoices/correct-actions");
    B = await import("@/app/(app)/bills/actions");
    BC = await import("@/app/(app)/bills/correct-actions");
    SD = await import("@/lib/statement-data");
    ({ POST } = await import("@/app/api/bank-statement/route"));
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [orgId, day(-200)]);
    mockOrg.id = orgId;
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
    for (const role of ["owner", "accountant", "sales"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    customerId = await newContact({ name: `${tag} Fajr Logistics` }, "customer");
    const accounts = await (await import("@/lib/bank-data")).moneyAccounts();
    bank = accounts.find((a) => a.kind === "bank")!.id;
    cash = accounts.find((a) => a.kind === "cash")!.id;
    // the evening before the first statement the bank had 10,000 and so had the books
    await A.createBankMove({ kind: "owner_in", movedOn: day(-60), amount: 10_000, toAccountId: bank, ownerAccount: "share_capital" });
  });
  afterAll(() => {
    mockOrg.id = 0;
  });

  it("shows what it read before it keeps anything, and refuses a file that does not add up", async () => {
    const lines: [string, string, number][] = [[day(-20), "TT 8801 FAJR LOGISTICS", 1000], [day(-19), "CHARGES", -52.5]];
    const p = await send(csv(10_000, lines));
    expect(p).toMatchObject({ status: 200, count: 2, opening: 10_000, closing: 10_947.5, fromFile: true, stop: null, note: null });
    expect(await SD.statementList(bank)).toEqual([]);
    expect((await send(csv(10_000, lines, 9999))).stop).toMatch(/do not follow/);
    expect((await send(csv(10_000, lines, 9999), { save: true })).error).toMatch(/do not follow/);
    expect((await send("a,b\n1,2\nx,y")).status).toBe(200); // nothing known in it: asks for the columns
    expect((await send("%PDF", {}, "s.pdf")).error).toMatch(/PDF/);
    expect((await send(csv(1, lines), { account: cash })).error).toMatch(/Only a bank/);
    // without balances the books say where it starts
    const bare = await send(`Date,Description,Amount\n${day(-20)},x,5`);
    expect(bare).toMatchObject({ fromFile: false, opening: 10_000, closing: 10_005 });
    expect(await send(`Date,Description,Amount\n${day(-20)},x,5`, { opening: 7 })).toMatchObject({ opening: 7, closing: 12 });
  });

  it("matches, enters what is missing, and finishes only when nothing is left between the two", async () => {
    const a = await pay(1000, day(-21), "TT 8801");
    await pay(300, day(-18), "one");
    await pay(200, day(-18), "two");
    await pay(75, day(-11), "late transfer"); // reaches the bank after the statement
    const saved = await send(csv(10_000, [[day(-20), "TT REF 8801 INWARD", 1000], [day(-17), "DEPOSIT", 500], [day(-15), "CHARGES", -52.5], [day(-12), "CASH WITHDRAWAL", -400], [day(-10), "INTEREST", 1.25]]), { save: true });
    sid = saved.id!;
    const s = await sheet();
    expect([s.todo, s.startGap, s.books, s.closing]).toEqual([5, 0, 11_575, 11_048.75]);
    expect(s.lines[0].suggestion).toMatchObject({ sure: true, why: "reference", row: { amount: 1000 } });
    expect((await W.matchSure(sid)).n).toBe(1);
    await expect(W.finishStatement(sid)).rejects.toThrow(/4 lines/);
    // one deposit of the bank, two receipts in the books
    const options = await W.findEntries(s.lines[1].id, "");
    const [one, two, late] = [300, 200, 75].map((x) => options.find((o) => o.amount === x)!.id);
    await expect(W.matchLine(s.lines[1].id, [one])).rejects.toThrow(/bank shows/);
    await W.matchLine(s.lines[1].id, [one, two]);
    await expect(W.matchLine(s.lines[1].id, [late])).rejects.toThrow(/bank shows/);
    // the fee with its VAT, a withdrawal and interest, straight from the lines
    const fee = await B.createExpense({ paidOn: day(-15), category: "bank", paidTo: "Bank", description: "Bank charge", amount: 50, taxCode: "SR", method: "bank", reference: "CHARGES", bankAccountId: bank });
    expect(await W.matchNew(s.lines[2].id, { sourceType: "expense", id: fee.id })).toEqual({ matched: true });
    const out = await A.createBankMove({ kind: "transfer", movedOn: day(-12), amount: 400, fromAccountId: bank, toAccountId: cash });
    expect(await W.matchNew(s.lines[3].id, { sourceType: "bank_move", id: out.id })).toEqual({ matched: true });
    const wrong = await A.createBankMove({ kind: "interest", movedOn: day(-10), amount: 1.2, toAccountId: bank });
    expect(await W.matchNew(s.lines[4].id, { sourceType: "bank_move", id: wrong.id })).toEqual({ matched: false });
    await A.cancelBankMove(wrong.id, "wrong amount");
    const interest = await A.createBankMove({ kind: "interest", movedOn: day(-9), amount: 1.25, toAccountId: bank }); // booked after the last day of the statement
    await W.matchNew(s.lines[4].id, { sourceType: "bank_move", id: interest.id });
    const now = await sheet();
    expect([now.todo, now.difference, now.outstandingSum, now.ahead]).toEqual([0, 0, 75, 1.25]);
    expect(now.outstanding.map((r) => r.amount)).toEqual([75]);
    // taking a match off leaves it open again
    await W.unmatchLine(s.lines[0].id);
    await expect(W.finishStatement(sid)).rejects.toThrow(/One line/);
    await W.matchSure(sid);
    await W.finishStatement(sid);
    expect((await (await import("@/lib/bank-data")).moneyAccounts(bank))[0]).toMatchObject({ agreedTo: day(-10), openStatement: null });
    await expect(W.unmatchLine(s.lines[0].id)).rejects.toThrow(/agreed/);
    expect(a.number).toBeTruthy();
  });

  it("what was agreed does not change behind its back", async () => {
    const s = await sheet();
    const receipt = s.lines[0].matched[0].sourceId!;
    await expect(I.voidPayment(receipt, "by mistake")).rejects.toThrow(/agreed up to/);
    await expect(A.cancelBankMove(s.lines[3].matched[0].sourceId!, "by mistake")).rejects.toThrow(/agreed up to/);
    await expect(IC.editReceipt(receipt, { paidOn: day(-21), amount: 900, method: "bank", reference: "TT 8801", bankAccountId: bank }, { reason: "wrong amount", version: 0 })).rejects.toThrow(/agreed up to/);
    expect((await sheet()).difference).toBe(0);
    // another day or another category leaves the money where it is: the match moves to the new entry
    await IC.editReceipt(receipt, { paidOn: day(-22), amount: 1000, method: "bank", reference: "TT 8801", bankAccountId: bank }, { reason: "wrong day", version: 0 });
    const exp = s.lines[2].matched[0].sourceId!;
    await BC.editExpense(exp, { paidOn: day(-15), category: "other", paidTo: "Bank", description: "Bank charge", amount: 50, taxCode: "SR", method: "bank", reference: "CHARGES", bankAccountId: bank }, { reason: "wrong category", version: 0 });
    const after = await sheet();
    expect([after.difference, after.todo, after.lines[0].matched[0].date]).toEqual([0, 0, day(-22)]);
    // an entry put in later for an earlier day waits for the next statement, and this one still agrees
    await pay(10, day(-14), "found later");
    expect(await sheet()).toMatchObject({ difference: 0, outstandingSum: 85 });
  });

  it("the next statement follows on: overlapping lines are left out, and a gap is said", async () => {
    const next: [string, string, number][] = [[day(-10), "INTEREST", 1.25], [day(-8), "LATE TRANSFER", 75], [day(-7), "FOUND LATER", 10]];
    const p = await send(csv(11_047.5, next));
    expect(p).toMatchObject({ count: 2, known: 1, opening: 11_048.75, closing: 11_133.75, stop: null, note: null });
    expect((await send(csv(11_000, [[day(-6), "x", 5]]))).note).toMatch(/may be missing/);
    expect((await send(csv(11_047.5, next.slice(0, 1)))).stop).toMatch(/already/);
    const second = (await send(csv(11_047.5, next), { save: true })).id!;
    expect((await send(csv(1, [[day(-1), "y", 5]]), { save: true })).error).toMatch(/Finish the statement/);
    await expect(W.matchSure(sid)).rejects.toThrow(/agreed/);
    await W.matchSure(second);
    expect(await sheet(second)).toMatchObject({ todo: 0, difference: 0, startGap: 0, latest: true });
    await W.finishStatement(second);
    // only the last one opens again
    await expect(W.reopenStatement(sid)).rejects.toThrow(/later statement/);
    await W.reopenStatement(second);
    const l = (await sheet(second)).lines[1];
    await I.voidPayment(l.matched[0].sourceId!, "never happened"); // open: the match goes with it
    expect(await sheet(second)).toMatchObject({ todo: 1, difference: 10 });
    expect(await W.removeStatement(second)).toEqual({ account: bank });
    await W.reopenStatement(sid);
    await W.finishStatement(sid);
  });

  it("a cheque that came back is on the statement twice", async () => {
    const p = await I.recordPayment(await invoice(600), { paidOn: day(-6), amount: 600, method: "cheque", cheque: { number: "004417", bank: "", dueOn: day(-6) } });
    const [c] = await adminQuery<{ id: number }>("SELECT id FROM cheques WHERE payment_id = $1", [p.id]);
    await A.clearCheque(c.id, { on: day(-5), bankAccountId: bank });
    await A.returnCheque(c.id, { on: day(-3), reason: "no funds" });
    const id = (await send(csv(11_048.75, [[day(-8), "LATE TRANSFER", 75], [day(-5), "CHQ DEP 4417", 600], [day(-3), "RETURNED CHQ 4417", -600]]), { save: true })).id!;
    expect((await W.matchSure(id)).n).toBe(3);
    expect(await sheet(id)).toMatchObject({ todo: 0, difference: 0, outstandingSum: 0 });
    await W.finishStatement(id);
  });

  it("an older entry that was still on its way explains a start that is apart", async () => {
    const [card] = await db.insert(schema.bankAccounts).values({ name: `${tag} second`, kind: "bank", accountId: (await adminQuery<{ id: number }>("INSERT INTO accounts (organization_id, code, name, type) SELECT organization_id, '1199', 'Second bank', type FROM accounts WHERE organization_id = $1 AND system_key = 'bank' RETURNING id", [orgId]))[0].id }).returning();
    await A.createBankMove({ kind: "owner_in", movedOn: day(-40), amount: 500, toAccountId: card.id });
    await A.createBankMove({ kind: "owner_in", movedOn: day(-22), amount: 80, toAccountId: card.id, notes: "slow" });
    await A.createBankMove({ kind: "interest", movedOn: day(-20), amount: 3, toAccountId: card.id });
    const id = (await send(csv(500, [[day(-20), "INTEREST", 3]]), { account: card.id, save: true })).id!;
    await W.matchSure(id);
    const apart = await sheet(id);
    expect([apart.todo, apart.difference, apart.startGap, apart.earlier.map((r) => r.amount)]).toEqual([0, -80, -80, [80, 500]]);
    await W.setWaiting(id, apart.earlier[0].id, true);
    expect(await sheet(id)).toMatchObject({ difference: 0, startGap: 0, outstandingSum: 80, waiting: [apart.earlier[0].id] });
    await W.finishStatement(id);
    const next = (await send(csv(503, [[day(-12), "OWNER", 80]]), { account: card.id, save: true })).id!;
    const s = await sheet(next);
    expect([s.startGap, s.outstandingSum, s.lines[0].suggestion?.row.amount]).toEqual([0, 80, 80]);
    await W.matchSure(next);
    expect(await sheet(next)).toMatchObject({ difference: 0, outstandingSum: 0 });
  });

  it("is for the owner and the accountant, and for this company only", async () => {
    const id = (await SD.statementList(bank))[0].id;
    await as("sales");
    expect((await send(csv(1, [[day(-1), "y", 5]]))).status).toBe(401);
    await expect(W.reopenStatement(id)).rejects.toThrow(/may not/);
    await expect(W.findEntries(1, "")).rejects.toThrow(/may not/);
    await as("owner");
    await W.reopenStatement(id);
    await as("accountant");
    const other = (await createTestOrg({ name: `${tag} other` }))[0].id;
    const { withOrg } = await import("@/lib/org");
    expect(await withOrg(other, (tx) => SD.statementSheet(tx, id))).toBeNull();
    expect(await withOrg(other, (tx) => SD.statementAccount(tx, bank))).toBeNull();
  });

  it("leaves books the nightly checks agree with", async () => {
    await (await import("./helpers/books")).booksAgree(orgId);
  });
});
