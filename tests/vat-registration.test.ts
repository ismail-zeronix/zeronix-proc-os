import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rightsOf } from "@/lib/access/resolve";
import { registeredOn, type Book } from "@/lib/book";
import { billTax, costsWithVat } from "@/lib/purchases";
import { addDays } from "@/lib/quotation";
import { SALES_BEFORE_VAT, withoutVat, type Report } from "@/lib/reports";
import { NO_VAT, rateOnDay } from "@/lib/tax/doc-tax";
import { FEATURES } from "@/modules";

/** A company that is not registered for VAT, and one that registers later (organizations.vat_from). */
const AED: Book = { code: "AED", decimals: 2, vatFrom: null, tax: "AE_VAT", country: "AE" } as Book;
const OMR: Book = { code: "OMR", decimals: 3, vatFrom: null, tax: "OM_VAT", country: "OM" } as Book;

const mockOrg = vi.hoisted(() => ({ id: 0 }));
let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }) }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

describe("registered for VAT, by the document's own day", () => {
  it("is never registered without a date, and from that day on with one", () => {
    expect(registeredOn(AED, "2026-12-19")).toBe(false);
    const later = { ...AED, vatFrom: "2026-06-01" };
    expect(registeredOn(later, "2026-05-31")).toBe(false);
    expect(registeredOn(later, "2026-06-01")).toBe(true);
  });

  it("gives a paper the rate of its own day", () => {
    const later = { ...AED, vatFrom: "2026-06-01" };
    expect(rateOnDay(AED, { vatPct: 5, day: "2026-01-01" }, "2026-12-01")).toBe(0);
    // quoted before registering, sold after: VAT comes on top
    expect(rateOnDay(later, { vatPct: 0, day: "2026-05-20" }, "2026-06-10")).toBe(5);
    // an export quoted at 0% after registering stays at 0%
    expect(rateOnDay(later, { vatPct: 0, day: "2026-06-05" }, "2026-06-10")).toBe(0);
  });

  it("puts the supplier's VAT into the cost, adding up to exactly what they ask", () => {
    const lines = [{ qty: 3, unitCost: 33.33 }, { qty: 7, unitCost: 1.11 }, { qty: 1, unitCost: 0.05 }];
    // 107.81 and 5% of it: 113.2005
    for (const [book, total] of [[AED, 113.2], [OMR, 113.201]] as const) {
      const t = billTax(costsWithVat(lines, book).map((l) => ({ ...l, taxCode: NO_VAT })), book);
      expect(t).toMatchObject({ vat: 0, total: t.subtotal });
      expect(t.total).toBe(total);
    }
    // the VAT printed on the supplier's paper wins over 5%
    expect(billTax(costsWithVat(lines, AED, 5.4).map((l) => ({ ...l, taxCode: NO_VAT })), AED).total).toBe(113.21);
  });

  it("takes the VAT rights from everybody, and nothing else", () => {
    const all = new Set(FEATURES.map((f) => f.key));
    const withVat = rightsOf("accountant", null, all);
    const without = rightsOf("accountant", null, all, false);
    expect([...withVat].filter((r) => !without.has(r)).sort()).toEqual(["vat.make", "vat.see"]);
    expect(rightsOf("owner", null, all, false).has("vat.see")).toBe(false);
  });

  it("takes the VAT columns out of a report, unless there is VAT in it", () => {
    const report = (vat: number): Report => ({
      title: "Invoices",
      period: "x",
      kpis: [{ label: "Before VAT", value: 100, kind: "money" }, { label: "VAT", value: vat, kind: "money" }, { label: "With VAT", value: 100 + vat, kind: "money" }, { label: "Sales", value: 100, kind: "money", hint: "before VAT" }],
      tables: [
        { title: "List", columns: [{ label: "Invoice" }, { label: "Before VAT", kind: "money" }, { label: "VAT", kind: "money" }, { label: "Total", kind: "money" }], rows: [["INV-1", 100, vat, 100 + vat]], total: ["Total", 100, vat, 100 + vat], note: "Sales by invoice date, before VAT." },
        { title: "P&L", columns: [{ label: "" }, { label: "Before VAT", kind: "money" }], rows: [[SALES_BEFORE_VAT, 100]] },
      ],
    });
    const plain = withoutVat(report(0));
    expect(plain.kpis.map((k) => [k.label, k.hint])).toEqual([["Total", undefined], ["Sales", undefined]]);
    expect(plain.tables[0]).toMatchObject({ columns: [{ label: "Invoice" }, { label: "Total" }], rows: [["INV-1", 100]], total: ["Total", 100], note: "Sales by invoice date." });
    expect(plain.tables[1]).toMatchObject({ columns: [{ label: "" }, { label: "Amount" }], rows: [["Sales (invoiced)", 100]] });
    expect(JSON.stringify(plain)).not.toMatch(/VAT/);
    const taxed = report(5);
    expect(withoutVat(taxed)).toBe(taxed);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("a company that is not registered for VAT (needs the dev database)", () => {
  const tag = `ZZVAT${Date.now()}`;
  let H: typeof import("./helpers/orgs");
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let I: typeof import("@/app/(app)/invoices/actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let Q: typeof import("@/app/(app)/quotes/actions");
  let O: typeof import("@/app/(app)/orders/actions");
  let eq: typeof import("drizzle-orm").eq;
  let today = "";
  let tomorrow = "";
  let org = 0;
  let owner = 0;
  let customer = 0;
  let supplier = 0;
  let quoteId = 0;
  let orderId = 0;

  const access = async () => {
    const a = await (await import("@/lib/auth/session")).loadAccess();
    if (!a) throw new Error("no access");
    return a;
  };
  const setVatFrom = async (value: string) => (await import("@/lib/settings/values")).saveValues(await access(), { "org.vatFrom": value });
  /** What the books hold on the VAT accounts. */
  const onVat = async () =>
    (await H.adminQuery<{ n: number }>("SELECT count(*)::int AS n FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id LEFT JOIN tax_codes t ON t.id = l.tax_code_id WHERE e.organization_id = $1 AND (a.system_key LIKE 'vat%' OR t.code <> 'OS')", [org]))[0].n;

  beforeAll(async () => {
    H = await import("./helpers/orgs");
    ({ db, schema } = await import("@/db"));
    ({ eq } = await import("drizzle-orm"));
    I = await import("@/app/(app)/invoices/actions");
    B = await import("@/app/(app)/bills/actions");
    Q = await import("@/app/(app)/quotes/actions");
    O = await import("@/app/(app)/orders/actions");
    today = (await import("@/lib/dates")).dubaiToday();
    tomorrow = addDays(today, 1);
    (await import("@/lib/org-config")).setOrgConfigCache(false);
    [{ id: org }] = await H.createTestOrg({ name: `${tag} Small Shop`, vatFrom: null });
    mockOrg.id = org;
    owner = (await db.insert(schema.users).values({ name: `${tag} owner`, email: `${tag.toLowerCase()}@example.test`, passwordHash: "x", role: "owner" }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: owner, day: today });
    customer = (await db.insert(schema.contacts).values({ name: `${tag} Customer LLC`, nameNorm: `${tag.toLowerCase()} customer`, street: "Office 1, Dubai" }).returning({ id: schema.contacts.id }))[0].id;
    supplier = (await db.insert(schema.contacts).values({ name: `${tag} Supplier LLC`, nameNorm: `${tag} Supplier LLC`.toLowerCase() }).returning({ id: schema.contacts.id }))[0].id;
    // the books are on from the start of the year
    await (await import("@/lib/ledger/setup")).ledgerReady(org);
    await H.adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [org, `${today.slice(0, 4)}-01-01`]);
    cookieValue = await new SignJWT({ name: "o", email: `${tag.toLowerCase()}@example.test`, role: "owner", org })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(owner))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  });
  afterAll(async () => {
    mockOrg.id = 0;
    await H.closeAdmin();
  });

  it("sees no VAT pages and no VAT questions", async () => {
    const a = await access();
    expect(a).toMatchObject({ orgId: org, vat: false });
    expect(a.rights.has("vat.see")).toBe(false);
    const { pagesFor } = await import("@/modules/menu");
    expect(pagesFor(a).some((p) => p.href === "/vat")).toBe(false);
    const { canOpenReport } = await import("@/lib/report-run");
    expect(canOpenReport("vat-return", a)).toBe(false);
    expect(canOpenReport("pl", a)).toBe(true);
  });

  it("issues a plain invoice with no tax number and no VAT, whatever the form sends", async () => {
    const r = await I.createInvoice({ companyId: customer, issueDate: today, termsDays: 0, vatPct: 5, lines: [{ description: "Cable", qty: 2, unitPrice: 50, taxCode: "SR" }] });
    const { getInvoice } = await import("@/lib/accounts-data");
    const inv = (await getInvoice(r.id))!;
    expect(inv).toMatchObject({ subtotal: 100, vatAmount: 0, total: 100, vatPct: 0 });
    expect(inv.items[0].taxCode).toBe(NO_VAT);
    const { invoiceDoc } = await import("@/lib/doc-views");
    expect(await invoiceDoc(inv)).toMatchObject({ title: { en: "INVOICE" }, noVat: true, vatPerLine: false, total: 100 });
    expect(await onVat()).toBe(0);
    expect((await H.adminQuery<{ n: number }>("SELECT count(*)::int AS n FROM journal_entries WHERE organization_id = $1", [org]))[0].n).toBeGreaterThan(0);
  });

  it("makes the supplier's VAT part of the cost, and an expense is what was paid", async () => {
    const b = await B.createBill({ supplierId: supplier, supplierRef: "S-1", billDate: today, termsDays: 0, category: "cogs", addVat: true, lines: [{ description: "Cable", qty: 2, unitCost: 30, taxCode: "SR" }] });
    const { getBill } = await import("@/lib/purchases-data");
    const bill = (await getBill(b.id))!;
    expect(bill).toMatchObject({ subtotal: 63, vatAmount: 0, total: 63 });
    expect(bill.items[0]).toMatchObject({ unitCost: 31.5, taxCode: NO_VAT });
    expect(bill.notes).toMatch(/VAT of AED 3\.00 is part of the cost/);
    // left unticked, the prices already hold the VAT
    const plain = await B.createBill({ supplierId: supplier, supplierRef: "S-2", billDate: today, termsDays: 0, category: "cogs", lines: [{ description: "Plug", qty: 1, unitCost: 10 }] });
    expect(await getBill(plain.id)).toMatchObject({ total: 10, vatAmount: 0, notes: "" });
    expect(await onVat()).toBe(0);
  });

  it("quotes and orders without VAT", async () => {
    const q = await Q.saveQuote(null, { companyId: customer, ownerId: owner, validUntil: tomorrow, termsDays: 0, vatPct: 5, lines: [{ description: "Router", qty: 1, unitPriceAed: 200 }] });
    quoteId = q.id;
    const [row] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
    expect(row).toMatchObject({ vatPct: 0, vatAmount: 0, total: 200 });
    const o = await O.convertQuoteToOrder(quoteId, { customerRef: "", termsDays: 0 });
    orderId = o.id;
    const [order] = await db.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId));
    expect(order).toMatchObject({ vatPct: 0, total: 200 });
  });

  it("guards the registration date", async () => {
    await expect(setVatFrom("2017-12-31")).rejects.toThrow(/began on/);
    // today's invoice went out without VAT
    await expect(setVatFrom(today)).rejects.toThrow(/was issued without VAT/);
    await setVatFrom(tomorrow);
    expect((await access()).vat).toBe(false);
  });

  it("after registering, an invoice carries VAT and needs the tax number, and older papers stay as they were", async () => {
    // the company registered from today: the first invoice moves to yesterday, as if today had come
    const yesterday = addDays(today, -1);
    await H.adminQuery("UPDATE invoices SET issue_date = $2, supply_date = $2 WHERE organization_id = $1", [org, yesterday]);
    await H.adminQuery("UPDATE sales_orders SET created_at = created_at - interval '1 day' WHERE organization_id = $1", [org]);
    await setVatFrom(today);
    expect(await access()).toMatchObject({ vat: true });
    expect((await access()).rights.has("vat.see")).toBe(true);
    await O.markDelivered(orderId, { deliveredOn: today, receivedBy: "Guard" });
    await expect(I.issueInvoice(orderId, { issueDate: today, termsDays: 0 })).rejects.toThrow(/tax number/i);
    await H.adminQuery("INSERT INTO settings (organization_id, key, value) VALUES ($1, 'quote_trn', '100000000000077')", [org]);
    const r = await I.issueInvoice(orderId, { issueDate: today, termsDays: 0 });
    const { getInvoice } = await import("@/lib/accounts-data");
    const inv = (await getInvoice(r.id))!;
    // the order said 200 without VAT: VAT is added on top
    expect(inv).toMatchObject({ subtotal: 200, vatAmount: 10, total: 210, vatPct: 5 });
    const { invoiceDoc } = await import("@/lib/doc-views");
    expect(await invoiceDoc(inv)).toMatchObject({ title: { en: "TAX INVOICE" }, noVat: false });
    // the invoice of the day before is still a plain one
    const [old] = await db.select({ id: schema.invoices.id }).from(schema.invoices).where(eq(schema.invoices.issueDate, yesterday));
    expect(await invoiceDoc((await getInvoice(old.id))!)).toMatchObject({ title: { en: "INVOICE" }, noVat: true });
    // and the company cannot un-register under an invoice that has VAT on it
    await expect(setVatFrom("")).rejects.toThrow(/has VAT on it/);
    await expect(setVatFrom(tomorrow)).rejects.toThrow(/has VAT on it/);
  });

  it("starts the first return on the day of registration", async () => {
    const { vatReturnFor } = await import("@/lib/ledger/vat");
    const r = await vatReturnFor(db, org, `${today.slice(0, 4)}-01-01`, today);
    expect(r).toMatchObject({ ledger: 10, difference: 0 });
    expect(r.boxes.totalOutput).toBe(10);
  });

  it("the console can create one: no date, and no tax number even if one was typed", async () => {
    const mail = `${tag.toLowerCase()}-admin@example.test`;
    const [{ id }] = await H.adminQuery<{ id: number }>("INSERT INTO platform_admins (name, email, password_hash, totp_secret) VALUES ('T', $1, 'x', 'x') RETURNING id", [mail]);
    const { createTenant } = await import("@/platform/tenants");
    const make = (name: string, vatRegistered?: boolean) => createTenant({ id, name: "T", email: mail, sv: 1 }, { name: `${tag} ${name}`, country: "OM", trn: "OM1100012345", vatRegistered, adminName: "Salim", adminEmail: `${tag.toLowerCase()}-${name}@example.test` });
    const no = await make("no", false);
    const yes = await make("yes");
    const row = async (org: number) => (await H.adminQuery<{ vat: string | null; trn: string | null }>("SELECT o.vat_from::text AS vat, (SELECT value FROM settings WHERE organization_id = o.id AND key = 'quote_trn') AS trn FROM organizations o WHERE o.id = $1", [org]))[0];
    expect((await row(no.id)).vat).toBeNull();
    expect((await row(no.id)).trn || "").toBe("");
    expect(await row(yes.id)).toEqual({ vat: "2021-04-16", trn: "OM1100012345" });
  });

  it("leaves books the nightly checks agree with", async () => {
    await (await import("./helpers/books")).booksAgree(org);
  });
});
