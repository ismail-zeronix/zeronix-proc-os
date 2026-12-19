import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newContact } from "./helpers/contacts";
import { adminQuery, createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers({ host: "demo.test" }) }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
const sent = vi.hoisted(() => [] as { to: string; subject: string; lines: string[] }[]);
vi.mock("@/lib/platform-mail", () => ({
  platformMailReady: () => true,
  sendPlatformMail: async (m: { to: string; subject: string; lines: string[] }) => (sent.push(m), true),
}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;
const TODAY = "2026-12-19";

describe("the months of the books", () => {
  it("offers the first month that is over and not closed", async () => {
    const { monthsOf, monthToClose } = await import("@/lib/month-end");
    const months = monthsOf("2026-09-15", TODAY);
    expect(months).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(monthToClose(months, null, TODAY)).toBe("2026-09");
    expect(monthToClose(months, "2026-09-30", TODAY)).toBe("2026-10");
    // closed in the middle of a month: that month is still to be closed
    expect(monthToClose(months, "2026-10-15", TODAY)).toBe("2026-10");
    expect(monthToClose(months, "2026-11-30", TODAY)).toBe("2026-11");
    expect(monthToClose(["2026-12"], null, TODAY)).toBe("2026-12");
  });
});

describe.skipIf(!live)("month end and the nightly books check (throwaway organisation)", () => {
  let A: typeof import("@/app/(app)/bank/actions");
  let I: typeof import("@/app/(app)/invoices/actions");
  let J: typeof import("@/app/(app)/journals/actions");
  let V: typeof import("@/app/(app)/vat/actions");
  let SA: typeof import("@/app/(app)/settings/book-actions");
  let M: typeof import("@/lib/month-end");
  let C: typeof import("@/lib/ledger/checks");
  let BC: typeof import("@/lib/books-check");
  let runAsOrg: typeof import("@/db").runAsOrg;
  const tag = `ZZME${Date.now()}`;
  const people: Record<string, number> = {};
  const acc: Record<string, number> = {};
  let orgId = 0, customerId = 0, bank = 0, today = "", journal = 0;
  /** The month before this one, and the one before that. */
  let last = "", before = "", lastEnd = "", beforeEnd = "";

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const access = async () => (await (await import("@/lib/auth/session")).loadAccess())!;
  const steps = async (month: string) => {
    const m = (await M.monthEnd(await access(), month))!;
    return { ...m, of: Object.fromEntries(m.steps.map((s) => [s.key, s])) };
  };
  /** The night of today, or so many days later. */
  const on = (add: number) => new Date(Date.parse(`${today}T00:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);
  const bell = () => adminQuery<{ user_id: number; title: string; open: boolean }>("SELECT user_id, title, resolved_at IS NULL AS open FROM notifications WHERE organization_id = $1 AND rule = 'books_check' ORDER BY id", [orgId]);
  const night = (d: string) => runAsOrg(orgId, () => BC.checkBooks(d));
  const invoice = async (price: number, issueDate: string) => (await I.createInvoice({ companyId: customerId, issueDate, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Work", qty: 1, unitPrice: price, taxCode: "SR", lineKind: "service" }] })).id;

  beforeAll(async () => {
    process.env.PLATFORM_NOTIFY_EMAIL = "owner@platform.test";
    const { db, schema } = await import("@/db");
    ({ runAsOrg } = await import("@/db"));
    A = await import("@/app/(app)/bank/actions");
    I = await import("@/app/(app)/invoices/actions");
    J = await import("@/app/(app)/journals/actions");
    V = await import("@/app/(app)/vat/actions");
    SA = await import("@/app/(app)/settings/book-actions");
    M = await import("@/lib/month-end");
    C = await import("@/lib/ledger/checks");
    BC = await import("@/lib/books-check");
    const { addDays } = await import("@/lib/quotation");
    today = (await import("@/lib/dates")).dubaiToday();
    lastEnd = addDays(`${today.slice(0, 7)}-01`, -1);
    last = lastEnd.slice(0, 7);
    beforeEnd = addDays(`${last}-01`, -1);
    before = beforeEnd.slice(0, 7);
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    for (const role of ["owner", "accountant", "sales"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
    customerId = await newContact({ name: `${tag} Customer` }, "customer");
    bank = (await (await import("@/lib/bank-data")).moneyAccounts()).find((a) => a.kind === "bank")!.id;
    for (const r of await adminQuery<{ id: number; k: string }>("SELECT id, system_key AS k FROM accounts WHERE organization_id = $1 AND system_key IS NOT NULL", [orgId])) acc[r.k] = r.id;
  });
  afterAll(() => {
    mockOrg.id = 0;
    delete process.env.PLATFORM_NOTIFY_EMAIL;
  });

  it("has nothing to say before the books start", async () => {
    expect(await M.monthEnd(await access())).toBeNull();
    expect(await C.booksChecks(orgId)).toEqual({ start: null, checks: [] });
    expect(await night(today)).toBeNull();
    // one month a VAT period, so last month has a return to file
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2, vat_period_months = 1 WHERE organization_id = $1", [orgId, `${before}-01`]);
  });

  it("names what is still open in a month", async () => {
    await A.createBankMove({ kind: "owner_in", movedOn: `${before}-05`, amount: 5000, toAccountId: bank });
    const inv = await invoice(1000, `${last}-03`);
    await I.recordPayment(inv, { paidOn: `${last}-04`, amount: 1050, method: "cheque", cheque: { number: "000201", bank: "ENBD", dueOn: lastEnd } });
    const m = await steps(last);
    expect([m.over, m.closed, m.from, m.to]).toEqual([true, false, `${last}-01`, lastEnd]);
    expect(m.alsoCloses).toHaveLength(1);
    expect(Object.fromEntries(Object.entries(m.of).map(([k, s]) => [k, s.state]))).toMatchObject({ invoice: "done", bills: "look", cheques: "open", bank: "open", journals: "look", books: "done", vat: "open", reports: "look" });
    expect(m.of.bank.hint).toMatch(/never agreed/);
    expect(m.of.cheques.hint).toMatch(/1 cheque is dated up to .*Customer/);
    // the month before: no cheque, its own VAT period
    const b = await steps(before);
    expect([b.of.cheques.state, b.of.vat.state, b.alsoCloses]).toEqual(["done", "open", []]);
    // this month cannot be closed yet, and a month that is not there falls back to the one to work on
    expect((await steps(today.slice(0, 7))).over).toBe(false);
    expect((await steps("1999-01")).month).toBe(before);
  });

  it("a statement agreed to the last day settles the bank step", async () => {
    await adminQuery("INSERT INTO bank_statements (organization_id, bank_account_id, from_on, to_on, opening, closing, status) VALUES ($1, $2, $3, $4, 0, 5000, 'done')", [orgId, bank, `${before}-01`, beforeEnd]);
    expect((await steps(before)).of.bank.state).toBe("done");
    expect((await steps(last)).of.bank.hint).toMatch(/agreed up to/);
  });

  it("closes the month through the lock date, and a VAT return can still be filed after it", async () => {
    await SA.setLockDate(lastEnd, "Month end");
    const m = await steps(last);
    expect([m.closed, (await steps(before)).closed, m.months.filter((x) => x.closed)]).toEqual([true, true, expect.arrayContaining([expect.objectContaining({ month: last })])]);
    await expect(A.createBankMove({ kind: "interest", movedOn: lastEnd, amount: 1, toAccountId: bank })).rejects.toThrow(/locked/);
    await V.fileVatReturn({ from: `${before}-01`, to: beforeEnd });
    const { id } = await V.fileVatReturn({ from: `${last}-01`, to: lastEnd });
    const [e] = await adminQuery<{ date: string }>("SELECT date::text FROM journal_entries WHERE organization_id = $1 AND source_type = 'vat_settlement' AND source_id = $2", [orgId, id]);
    expect(e.date).toBe(`${today.slice(0, 7)}-01`);
    expect((await steps(last)).of.vat.state).toBe("done");
    expect(C.booksOff((await C.booksChecks(orgId)).checks)).toEqual([]);
    expect((await adminQuery<{ d: string }>("SELECT lock_date::text AS d FROM accounting_settings WHERE organization_id = $1", [orgId]))[0].d).toBe(lastEnd);
  });

  it("says nothing on a night when everything agrees", async () => {
    expect(await night(on(0))).toEqual({ off: 0 });
    expect(await night(on(0))).toBeNull();
    expect(await bell()).toEqual([]);
    expect(sent).toEqual([]);
    const { listTenants } = await import("@/platform/tenants");
    expect((await listTenants(orgId))[0]).toMatchObject({ books_off: 0, books_since: null });
  });

  it("tells the owner, the accountant and the platform once when a journal breaks the link with the papers", async () => {
    // a journal on receivables with no invoice behind it
    journal = (await J.postJournal({ date: today, memo: "Wrong account", lines: [{ accountId: acc.ar, debit: 300, credit: 0, partyId: customerId, partyType: "customer" }, { accountId: acc.other_income, debit: 0, credit: 300 }] } as never)).id;
    expect(await night(on(1))).toEqual({ off: 1 });
    const rows = await bell();
    expect(rows.map((r) => r.user_id).sort()).toEqual([people.owner, people.accountant].sort());
    expect(rows[0].title).toBe("The books do not agree: Customers owe us");
    expect(sent).toHaveLength(1);
    expect(sent[0].lines.join(" ")).toMatch(/Customers owe us: off by AED 300\.00/);
    // the next night it is still wrong: nobody is told twice
    expect(await night(on(2))).toEqual({ off: 1 });
    expect([(await bell()).length, sent.length]).toEqual([2, 1]);
    const { listTenants, getTenant } = await import("@/platform/tenants");
    expect((await listTenants(orgId))[0]).toMatchObject({ books_off: 1, books_since: on(1) });
    expect((await getTenant(orgId))!.books!.checks.find((c) => c.key === "ar")!.difference).toBe(300);
    expect((await steps(last)).of.books).toMatchObject({ state: "open", hint: "Does not agree: Customers owe us" });
  });

  it("the alert goes away the night it is put right, and a new mistake is a new alert", async () => {
    await J.reverseJournal(journal, { reason: "wrong account" });
    expect(await night(on(3))).toEqual({ off: 0 });
    expect((await bell()).every((r) => !r.open)).toBe(true);
    await J.postJournal({ date: today, memo: "Again", lines: [{ accountId: acc.vat_output, debit: 0, credit: 5 }, { accountId: acc.other_income, debit: 5, credit: 0 }] } as never);
    expect(await night(on(4))).toEqual({ off: 1 });
    expect((await bell()).filter((r) => r.open).map((r) => r.title)).toEqual(Array(2).fill("The books do not agree: VAT not filed yet"));
  });

  it("is not for sales, and one company never sees the result of another", async () => {
    await as("sales");
    const { requirePage } = await import("@/lib/access/guard");
    await expect(requirePage("books.edit")).rejects.toThrow("notFound");
    const other = (await createTestOrg({ name: `${tag} other` }))[0].id;
    expect(await runAsOrg(other, () => BC.lastBooksCheck())).toBeNull();
    expect((await runAsOrg(orgId, () => BC.lastBooksCheck()))!.off).toBe(1);
  });
});
