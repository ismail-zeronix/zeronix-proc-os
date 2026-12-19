import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { currencyFormat } from "@/lib/currency";
import { firstProblem, fiscalYear, readDraft, startFeatures, startMoney, stepProblem, typedAmount, wants, type SetupFacts } from "@/lib/onboarding/draft";
import { sampleInvoice } from "@/lib/onboarding/sample";
import { FEATURES } from "@/modules";
import { adminQuery, createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("server-only", () => ({}));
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

const ALL = FEATURES.map((f) => f.key);
const facts = (o: Partial<SetupFacts> = {}): SetupFacts => ({
  country: "AE",
  tax: "AE_VAT",
  currency: currencyFormat("AED"),
  today: "2026-12-19",
  allowed: ALL,
  room: 2,
  booksFrom: null,
  quote: { prefix: "QT", year: "yyyy", digits: 4, yearly: true, next: 1 },
  invoice: { prefix: "INV", year: "none", digits: 5, yearly: false, next: 1 },
  myEmail: "me@example.test",
  ...o,
});
const OMAN = { country: "OM", tax: "OM_VAT" as const, currency: currencyFormat("OMR") };
const whole = {
  legalName: "Sample Trading LLC",
  name: "Sample",
  region: "dubai",
  address: "Office 1, Deira",
  phone: "+971 4 000 0000",
  email: "info@example.test",
  industry: "it_trading",
  vat: "yes",
  trn: "100-0000-0000-0003",
  vatFrom: "2020-01-01",
  start: "new",
  startDate: "2026-12-01",
  bank: "50,000",
  cash: "1500.50",
  capital: "30000",
  quotePrefix: "QT",
  quoteNext: "1",
  invoicePrefix: "INV",
  invoiceNext: "118",
  bankName: "Sample Bank",
  iban: "AE07 0331 2345 6789 0123 456",
};

describe("the set-up wizard's answers", () => {
  it("open whatever was saved, and empty what cannot be read", () => {
    const d = readDraft({ step: 99, legalName: 5, team: "x", vat: "maybe", color: "red", lang: "fr", address: "  A  " }, { legalName: "Known" });
    expect(d).toMatchObject({ step: 0, legalName: "", team: [], vat: "", color: "#1f3a68", lang: "en", address: "A" });
    expect(readDraft(null, { name: "Known" }).name).toBe("Known");
  });

  it("say what is missing, step by step, and nothing once complete", () => {
    expect(firstProblem(readDraft({}), facts())?.step).toBe(0);
    expect(firstProblem(readDraft(whole), facts())).toBeNull();
    const bad = (p: object, f = facts()) => firstProblem(readDraft({ ...whole, ...p }), f);
    expect(bad({ address: "" })?.step).toBe(0);
    expect(bad({ industry: "" })?.step).toBe(1);
    expect(bad({ trn: "" })?.text).toMatch(/TRN/);
    expect(bad({ trn: "123" })?.step).toBe(2);
    expect(bad({ vatFrom: "2017-12-31" })?.text).toMatch(/1 January 2018|01 Jan 2018|1 Jan 2018/);
    expect(bad({ vat: "unsure", trn: "", vatFrom: "" })).toBeNull();
    expect(bad({ startDate: "2026-12-20" })?.text).toMatch(/future/);
    expect(bad({ start: "moving", startDate: "2027-01-01" })).toBeNull();
    expect(bad({ bank: "10.555" })?.text).toMatch(/2 decimals/);
    expect(bad({ bank: "abc" })?.text).toMatch(/not a number/);
    expect(bad({ capital: "60000" })?.text).toMatch(/more than the money/);
    expect(bad({ invoiceNext: "0" })?.step).toBe(4);
    expect(bad({ invoicePrefix: "فا" })?.step).toBe(4);
    expect(bad({ iban: "12" })?.step).toBe(4);
    expect(bad({ bankName: "" })?.text).toMatch(/name of the bank/);
    expect(bad({ team: [{ name: "A", email: "me@example.test", role: "sales" }] })?.text).toMatch(/You are in already/);
    expect(bad({ team: ["a", "b", "c"].map((x) => ({ name: x, email: `${x}@example.test`, role: "sales" })) })?.text).toMatch(/room for 2 more/);
    // an empty line is not a person
    expect(bad({ team: [{ name: "", email: "", role: "sales" }] })).toBeNull();
  });

  it("follow the country: the number of Oman, three decimals, its own regions", () => {
    const f = facts(OMAN);
    const om = { ...whole, region: "muscat", trn: "OM1100012345", vatFrom: "2021-04-16", iban: "" };
    expect(firstProblem(readDraft({ ...om, bank: "10.555", capital: "" }), f)).toBeNull();
    expect(stepProblem("company", readDraft({ ...om, region: "dubai" }), f)).toMatch(/governorate/);
    expect(stepProblem("tax", readDraft({ ...om, trn: whole.trn }), f)).not.toBeNull();
    expect(stepProblem("tax", readDraft({ ...om, vatFrom: "2021-04-15" }), f)).toMatch(/2021/);
  });

  it("read amounts as typed, and split what the owner put in", () => {
    expect([typedAmount("1,234.5"), typedAmount(""), typedAmount("-5"), typedAmount("1e5")]).toEqual([1234.5, 0, NaN, NaN]);
    expect(startMoney(readDraft(whole), { decimals: 2 })).toEqual({ bank: 50000, cash: 1500.5, capital: 30000, owner: 21500.5 });
    expect(startMoney(readDraft({ ...whole, capital: "" }), { decimals: 2 }).owner).toBe(0);
    expect(startMoney(readDraft({ ...whole, capital: "0" }), { decimals: 2 })).toMatchObject({ capital: 0, owner: 51500.5 });
  });

  it("switch on what was answered, inside what the plan allows", () => {
    const d = readDraft(whole);
    expect(wants(d, "serials", ALL)).toBe(true);
    expect(wants(readDraft({ ...whole, answers: { stock: false } }), "serials", ALL)).toBe(false);
    expect(startFeatures(readDraft({ ...whole, answers: { projects: true } }), ALL)).toContain("projects");
    expect(startFeatures(d, ["stock"])).toEqual(["stock"]);
    // a delivery note needs an order, so asking for one brings the other
    expect(startFeatures(readDraft({ ...whole, industry: "consulting", answers: { delivery: true } }), ALL)).toEqual(expect.arrayContaining(["orders", "delivery"]));
  });

  it("draw the sample invoice in the company's own money, number and tax", () => {
    const a = sampleInvoice(readDraft(whole), facts());
    expect(a.data.number).toBe("INV-00118");
    expect(a.data).toMatchObject({ noVat: false, vatPct: 5 });
    expect(a.brand.trn).toBe("100000000000003");
    const b = sampleInvoice(readDraft({ ...whole, vat: "no", industry: "building_materials" }), facts(OMAN));
    expect(b.data).toMatchObject({ noVat: true, vatAmount: 0, subtotal: 437, total: 437 });
    expect(b.brand).toMatchObject({ trn: "", book: { code: "OMR", decimals: 3, vatFrom: null } });
    expect([fiscalYear({ yearStart: "1" }, "2026-03-01"), fiscalYear({ yearStart: "4" }, "2026-03-01")]).toEqual([2026, 2025]);
  });
});

describe("setting a company up", async () => {
  const { db, runAsOrg, schema } = await import("@/db");
  const W = await import("@/app/(setup)/welcome/actions");
  const { loadSetup } = await import("@/lib/onboarding/setup");
  const { loadAccess } = await import("@/lib/auth/session");
  const tag = `ZZSET${Date.now()}`;
  const orgs: number[] = [];

  const company = async (name: string, country: string, people: ("owner" | "sales")[] = ["owner"], o: { userLimit?: number } = {}) => {
    const [org] = await createTestOrg({ name: `${tag} ${name}`, country, vatFrom: country === "OM" ? "2021-04-16" : undefined, userLimit: o.userLimit ?? 5 });
    orgs.push(org.id);
    await adminQuery("UPDATE organizations SET base_currency = $2, tax_regime = $3, setup_state = 'open' WHERE id = $1", [org.id, country === "OM" ? "OMR" : "AED", country === "OM" ? "OM_VAT" : "AE_VAT"]);
    const ids: number[] = [];
    for (const role of people) {
      const [u] = await runAsOrg(org.id, () => db.insert(schema.users).values({ name: role, email: `${tag}-${name}-${role}@example.test`.toLowerCase(), passwordHash: "x", role }).returning({ id: schema.users.id }));
      ids.push(u.id);
    }
    return { id: org.id, ids };
  };
  const as = async (org: number, id: number) => {
    mockOrg.id = org;
    cookieValue = await new SignJWT({ name: "x", email: "x@example.test", role: "owner", sv: 1, org }).setProtectedHeader({ alg: "HS256" }).setSubject(String(id)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const one = async <T extends Record<string, unknown>>(q: string, ...p: unknown[]) => (await adminQuery<T>(q, p))[0];
  const state = async (org: number) => (await one<{ s: string }>("SELECT setup_state AS s FROM organizations WHERE id = $1", org)).s;
  const balance = async (org: number, key: string) =>
    Number((await one<{ b: number }>("SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = $1 AND a.system_key = $2", org, key)).b);
  let today = "";
  beforeAll(async () => {
    today = (await import("@/lib/dates")).dubaiToday();
  });
  afterAll(async () => {
    mockOrg.id = 0;
    cookieValue = undefined;
    for (const id of orgs) await adminQuery("SELECT platform_delete_org($1)", [id]).catch(() => {});
  });

  it("saves everything together for a new business in the UAE", async () => {
    const c = await company("uae", "AE", ["owner", "sales"], { userLimit: 3 });
    await as(c.id, c.ids[0]);
    const { draft, facts: f } = await loadSetup((await loadAccess())!);
    expect(draft).toMatchObject({ name: `${tag} uae`, region: "dubai", invoiceNext: "1", startDate: today });
    expect(f).toMatchObject({ room: 1, booksFrom: null });
    const input = { ...draft, ...whole, startDate: today, preset: "bold", lang: "both", legalNameAr: "شركة", vatMonths: "1", team: [{ name: "Accounts", email: `${tag}-acc@example.test`, role: "accountant" }] };
    const r = await W.completeSetup(input);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.result.invites).toMatchObject([{ role: "Accountant", emailed: false }]);
    expect(r.result.invites[0].url).toMatch(/\/invite\//);
    expect(await state(c.id)).toBe("done");
    const org = await one<Record<string, unknown>>("SELECT name, legal_name, emirate, vat_from::text, industry FROM organizations WHERE id = $1", c.id);
    expect(org).toEqual({ name: "Sample", legal_name: "Sample Trading LLC", emirate: "dubai", vat_from: "2020-01-01", industry: "it_trading" });
    const set = Object.fromEntries((await adminQuery<{ key: string; value: string }>("SELECT key, value FROM settings WHERE organization_id = $1", [c.id])).map((s) => [s.key, s.value]));
    expect(set).toMatchObject({ quote_trn: "100000000000003", paper_lang: "both", company_ar: "شركة", "feature.stock": "on", "feature.projects": "off", setup_draft: "" });
    expect(JSON.parse(set.doc_style).all.preset).toBe("bold");
    const books = await one<Record<string, unknown>>("SELECT cutover_date::text, stock_start::text, vat_period_months FROM accounting_settings WHERE organization_id = $1", c.id);
    expect(books).toEqual({ cutover_date: today, stock_start: today, vat_period_months: 1 });
    // money in, against the capital and the owner's account; the books balance
    expect([await balance(c.id, "bank"), await balance(c.id, "cash"), await balance(c.id, "share_capital"), await balance(c.id, "owner_current"), await balance(c.id, "opening_equity")]).toEqual([50000, 1500.5, -30000, -21500.5, 0]);
    expect(await one("SELECT name, iban FROM bank_accounts WHERE organization_id = $1 AND kind = 'bank'", c.id)).toEqual({ name: "Sample Bank", iban: "AE070331234567890123456" });
    const { peekNumber } = await import("@/lib/doc-numbers");
    expect(await peekNumber("invoice")).toBe("INV-00118");
    // once only
    expect(await W.completeSetup(input)).toMatchObject({ ok: false });
  });

  it("saves nothing at all when one part is refused, and keeps the answers", async () => {
    const c = await company("half", "AE");
    await as(c.id, c.ids[0]);
    // the number is taken only at the very end of the checks: an invoice with it is there already
    await runAsOrg(c.id, async () => {
      const [co] = await db.insert(schema.contacts).values({ name: `${tag} customer`, nameNorm: `${tag} customer`.toLowerCase() }).returning({ id: schema.contacts.id });
      await db.insert(schema.invoices).values({ companyId: co.id, number: "INV-00118", kind: "sale", issueDate: today, supplyDate: today, dueDate: today, termsDays: 0, vatPct: 0, customerName: "x", customerAddress: "", customerTrn: "", subtotal: 0, vatAmount: 0, total: 0 } as never);
    });
    await W.saveSetup({ ...whole, step: 3 });
    const r = await W.completeSetup({ ...whole, startDate: today });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/INV-00118 is already used/) });
    expect(await state(c.id)).toBe("open");
    expect(await one("SELECT name, industry FROM organizations WHERE id = $1", c.id)).toEqual({ name: `${tag} half`, industry: null });
    expect((await one<{ n: number }>("SELECT count(*)::int n FROM journal_entries WHERE organization_id = $1", c.id)).n).toBe(0);
    const { draft } = await loadSetup((await loadAccess())!);
    expect(draft).toMatchObject({ step: 3, legalName: "Sample Trading LLC", bank: "50,000" });
  });

  it("sets up a company in Oman that is not registered and moves from another system", async () => {
    const c = await company("oman", "OM");
    await as(c.id, c.ids[0]);
    const r = await W.completeSetup({ ...whole, region: "muscat", industry: "building_materials", vat: "unsure", trn: "", vatFrom: "", iban: "", bankName: "", start: "moving", startDate: today, bank: "99", cash: "", capital: "" });
    expect(r).toMatchObject({ ok: true, result: { moving: true, invites: [] } });
    expect(await one("SELECT vat_from, emirate FROM organizations WHERE id = $1", c.id)).toEqual({ vat_from: null, emirate: "muscat" });
    // the balances and the shelf come with the import, so neither is made up here
    expect(await one("SELECT cutover_date::text, stock_start FROM accounting_settings WHERE organization_id = $1", c.id)).toEqual({ cutover_date: today, stock_start: null });
    expect(await balance(c.id, "bank")).toBe(0);
    const units = await one<{ value: string }>("SELECT value FROM settings WHERE organization_id = $1 AND key = 'list.units'", c.id);
    expect(JSON.parse(units.value).slice(0, 3)).toEqual(["bag", "ton", "m2"]);
  });

  it("can be put off, and is refused to anyone but the owner and admins", async () => {
    const c = await company("later", "AE", ["owner", "sales"]);
    await as(c.id, c.ids[1]);
    await expect(W.saveSetup({})).rejects.toThrow(/may not/);
    await as(c.id, c.ids[0]);
    await W.setupLater({ legalName: "Later LLC" });
    expect(await state(c.id)).toBe("later");
    expect((await loadSetup((await loadAccess())!)).draft.legalName).toBe("Later LLC");
    expect(await W.completeSetup({ ...whole, startDate: today, invoiceNext: "1" })).toMatchObject({ ok: true });
    expect(await state(c.id)).toBe("done");
    // nothing is kept after it is finished
    await W.saveSetup({ legalName: "Too late" });
    expect((await one<{ value: string }>("SELECT value FROM settings WHERE organization_id = $1 AND key = 'setup_draft'", c.id)).value).toBe("");
  });
});
