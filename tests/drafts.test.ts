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

describe.skipIf(!live)("drafts of new documents, and an invoice paid on the spot (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/invoices/actions");
  let P: typeof import("@/app/(app)/bills/actions");
  let Q: typeof import("@/app/(app)/quotes/actions");
  let W: typeof import("@/app/(app)/drafts/actions");
  let R: typeof import("@/lib/drafts");
  const tag = `ZZDRF${Date.now()}`;
  let orgId = 0;
  let today = "";
  let companyId = 0;
  const people: Record<string, number> = {};
  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: "sales", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const form = (extra: object = {}) => ({ companyId, issueDate: today, termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Goods", lineKind: "product" as const, qty: 2, unitPrice: 100 }], ...extra });
  const draft = (id: number | null, words: string, kind: "invoice" | "bill" | "quote" = "invoice") => W.saveDraft({ id, kind, label: tag, total: 210, values: { words } });
  const balance = async (key: string) => Number((await db.execute<{ n: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float n FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`)).rows[0].n);

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/invoices/actions");
    P = await import("@/app/(app)/bills/actions");
    Q = await import("@/app/(app)/quotes/actions");
    W = await import("@/app/(app)/drafts/actions");
    R = await import("@/lib/drafts");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    mockOrg.id = orgId;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    await db.update(schema.accountingSettings).set({ cutoverDate: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" }).onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value: "100000000000003" } });
    for (const role of ["accountant", "owner", "store"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    companyId = (await db.insert(schema.contacts).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, region: "Dubai" }).returning({ id: schema.contacts.id }))[0].id;
  });

  it("keeps one draft while it is typed, for its writer only", async () => {
    const first = (await draft(null, "one"))!;
    expect(await draft(first.id, "two")).toEqual(first);
    expect(await R.listDrafts(people.accountant, "invoice")).toHaveLength(1);
    expect(await R.openDraft(people.accountant, "invoice", first.id, 1)).toEqual({ id: first.id, data: { words: "two" } });
    // another shape of the form, another kind, another person: not offered
    expect(await R.openDraft(people.accountant, "invoice", first.id, 2)).toBeNull();
    expect(await R.openDraft(people.accountant, "bill", first.id, 1)).toBeNull();
    expect(await R.openDraft(people.owner, "invoice", first.id, 1)).toBeNull();
    await as("owner");
    expect(await draft(first.id, "stolen")).toBeNull();
    await W.deleteDraft("invoice", first.id);
    await as("accountant");
    expect(await R.openDraft(people.accountant, "invoice", first.id, 1)).toMatchObject({ data: { words: "two" } });
    await W.deleteDraft("invoice", first.id);
    expect(await R.listDrafts(people.accountant, "invoice")).toEqual([]);
    // gone means gone: a tab left open does not bring it back
    expect(await draft(first.id, "three")).toBeNull();
  });

  it("needs the right to make that document", async () => {
    await as("store");
    await expect(draft(null, "x")).rejects.toThrow();
    await as("accountant");
  });

  it("a draft is used up by its document, and never issues two", async () => {
    const d = (await draft(null, "one"))!;
    const before = (await db.select({ id: schema.invoices.id }).from(schema.invoices)).length;
    await A.createInvoice(form(), { draftId: d.id });
    await expect(A.createInvoice(form(), { draftId: d.id })).rejects.toThrow(/already used or deleted/);
    expect((await db.select({ id: schema.invoices.id }).from(schema.invoices)).length).toBe(before + 1);
    // refused for another reason: the draft is still there
    const keep = (await draft(null, "two"))!;
    await expect(A.createInvoice(form({ companyId: 2_000_000_000 }), { draftId: keep.id })).rejects.toThrow();
    expect(await R.openDraft(people.accountant, "invoice", keep.id, 1)).not.toBeNull();

    const b = (await draft(null, "bill", "bill"))!;
    const bill = { supplierId: companyId, supplierRef: `${tag}-1`, billDate: today, termsDays: 0, category: "rent", vatPct: 5, lines: [{ description: "Rent", qty: 1, unitCost: 400 }] };
    await P.createBill(bill, b.id);
    await expect(P.createBill({ ...bill, supplierRef: `${tag}-2` }, b.id)).rejects.toThrow(/already used or deleted/);
  });

  it("an invoice paid on the spot has its receipt on the same day, for all of it", async () => {
    const [ar, cash] = [await balance("ar"), await balance("cash")];
    const r = await A.createInvoice(form(), { paid: { method: "cash" } });
    expect(r.receipt).toBeTruthy();
    const [p] = await db.select().from(schema.payments).where(D.eq(schema.payments.number, r.receipt!));
    expect(p).toMatchObject({ amount: 210, paidOn: today, method: "cash", companyId });
    expect(await balance("ar")).toBe(ar);
    expect((await balance("cash")) - cash).toBe(210);
    const { collectTitle } = await import("@/lib/ledger/notes");
    expect(await db.select().from(schema.tasks).where(D.eq(schema.tasks.title, collectTitle(r.number)))).toEqual([]);
    // a bank transfer needs its reference, and then nothing is issued at all
    const n = (await db.select({ id: schema.invoices.id }).from(schema.invoices)).length;
    await expect(A.createInvoice(form(), { paid: { method: "bank" } })).rejects.toThrow(/bank reference/);
    expect((await db.select({ id: schema.invoices.id }).from(schema.invoices)).length).toBe(n);
  });

  it("a quote takes 12.5 of something", async () => {
    await as("owner");
    const q = await Q.saveQuote(null, { companyId, dealId: null, personId: null, ownerId: people.owner, validUntil: today, termsDays: 0, vatPct: 5, terms: "", notes: "", lines: [{ description: "Ready mix concrete, m3", qty: 12.5, unitPriceAed: 20, costAed: null, supplierName: "" }] });
    const [row] = await db.select().from(schema.quotes).where(D.eq(schema.quotes.id, q.id));
    expect(row).toMatchObject({ subtotal: 250, total: 262.5 });
    expect((await db.select().from(schema.quoteItems).where(D.eq(schema.quoteItems.quoteId, q.id)))[0].qty).toBe(12.5);
  });
});
