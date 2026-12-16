import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { blankDoc, blankLine, checks, convert, duplicate, linesFrom, pastedLines, restore, saleLines, sums, withCost, withMargin, withPrice, type DocRules } from "@/components/doc-editor/state";
import { DOC_EDITOR_DEFAULTS, parseDocEditor } from "@/lib/doc-editor-settings";
import { draftQuoteDoc, draftSaleDoc } from "@/lib/draft-doc";
import { discountNote } from "@/lib/quotation";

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
vi.mock("@/lib/org", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/org")>();
  return { ...real, currentOrgId: async () => mockOrg.id || real.DEFAULT_ORG_ID };
});

const rules: DocRules = { itemsOnly: false, ourTrn: "100000000000003", stockStart: null, targetMargin: 15 };
const customer = { id: 1, name: "Customer" };

describe("the document editor's rules", () => {
  it("saves and posts the price after the discount, and reads it back as list price and discount", () => {
    const s = blankDoc("quote", { lines: [blankLine(1, { name: "Switch", qty: "2.5", price: "100", disc: "10" })] });
    expect(saleLines(s)[0]).toMatchObject({ qty: 2.5, unitPrice: 90, listPrice: 100, discountPct: 10 });
    const t = sums(s);
    expect([t.gross, t.discount, t.tax.subtotal, t.tax.vat, t.tax.total]).toEqual([250, 25, 225, 11.25, 236.25]);
    const [l] = linesFrom([{ description: "Switch\n24 ports", qty: 2.5, unitPrice: 90, listPrice: 100, discountPct: 10 }]);
    expect([l.name, l.text, l.price, l.disc]).toEqual(["Switch", "24 ports", "100", "10"]);
    expect(discountNote({ listPrice: 1250, discountPct: 5 })).toBe("List price 1,250.00 less 5%");
    expect(discountNote({ listPrice: 1250, discountPct: null })).toBe("");
  });

  it("puts each line under its heading, and a heading has no amount", () => {
    const s = blankDoc("invoice", { lines: [blankLine(1, { name: "Loose", price: "10" }), blankLine(2, { heading: true, name: "Network" }), blankLine(3, { name: "Switch", price: "20" })] });
    expect(saleLines(s).map((l) => [l.description, l.section])).toEqual([["Loose", ""], ["Switch", "Network"]]);
    expect([sums(s).lines, sums(s).tax.subtotal]).toEqual([2, 30]);
    expect(linesFrom(saleLines(s)).map((l) => [!!l.heading, l.name])).toEqual([[false, "Loose"], [true, "Network"], [false, "Switch"]]);
  });

  it("keeps cost, margin and price in step, with margin on the sale price", () => {
    const l = withCost(blankLine(1), "80", 25);
    expect([l.price, l.margin]).toEqual(["100", "20"]);
    expect(withMargin(l, "50").price).toBe("160");
    expect(withPrice(l, { disc: "10" }).margin).toBe("11.1");
  });

  it("says first what stops the document, and only warns about margin and the credit limit", () => {
    expect(checks(blankDoc("invoice", { date: "2026-12-08" }), rules).why).toBe("Pick the customer");
    const s = blankDoc("invoice", { company: customer, address: "Dubai", date: "2026-12-08", lines: [blankLine(1, { name: "Laptop", price: "100", cost: "95" })] });
    const c = checks(s, { ...rules, owed: 950, creditLimit: 1000 });
    expect(c.why).toBeNull();
    expect(c.list.filter((x) => x.tone === "warn").map((x) => x.text)).toEqual(["Margin below target (5% < 15%)", "Over the customer's credit limit"]);
    expect(checks(s, { ...rules, targetMargin: 0 }).list.some((x) => x.tone === "warn")).toBe(false);
    expect(checks(s, { ...rules, itemsOnly: true }).why).toBe("Pick every line from Items");
    // changing a saved one never asks about the limit again
    expect(checks(s, { ...rules, edit: true, owed: 950, creditLimit: 1000 }).list.some((x) => /credit limit/.test(x.text))).toBe(false);
  });

  it("changes a quote to an invoice and back with the customer and every line", () => {
    const q = blankDoc("quote", { company: customer, vatPct: 0, lines: [blankLine(1, { name: "Export laptop", price: "100", disc: "5", cost: "70" })] });
    const i = convert(q, "invoice").state;
    expect([i.type, i.company?.id, i.lines[0].taxCode, sums(i).tax.total]).toEqual(["invoice", 1, "ZR", 95]);
    const back = convert(i, "quote");
    expect([back.state.vatPct, sums(back.state).tax.total, back.note]).toEqual([0, 95, null]);
    const mixed = convert({ ...i, lines: [...i.lines, blankLine(2, { name: "Local", price: "10", taxCode: "SR" })] }, "quote");
    expect(mixed.note).toMatch(/one VAT rate/);
  });

  it("duplicates without what belongs to the old document, and brings a draft back as typed", () => {
    const s = blankDoc("invoice", { company: customer, date: "2026-12-01", customerRef: "PO-1", lines: [blankLine(7, { name: "Laptop", price: "1,200.5", serials: "SN1" })] });
    const d = duplicate(s);
    expect([d.date, d.customerRef, d.lines[0].serials, d.lines[0].price]).toEqual(["", "", "", "1,200.5"]);
    const r = restore(blankDoc("invoice", { date: "2026-12-08", invoiceTerms: "Default" }), JSON.parse(JSON.stringify(d)));
    expect([r.date, r.invoiceTerms, r.company?.name, r.lines[0].price, r.lines[0].key]).toEqual(["2026-12-08", "Default", "Customer", "1,200.5", 1]);
    // damaged or old drafts never break the page
    expect(restore(blankDoc("quote"), "nonsense").lines.length).toBe(1);
    expect(restore(blankDoc("quote"), { lines: [null, 5], termsDays: "x" }).termsDays).toBe(0);
  });

  it("reads rows pasted from Excel", () => {
    expect(pastedLines("Item\tQty\tPrice\n1\tSwitch 24 port\t2\tAED 1,250.50\t900\nCable\n")).toEqual([
      { name: "Switch 24 port", qty: "2", price: "1250.5", cost: "900" },
      { name: "Cable", qty: "1", price: "", cost: "" },
    ]);
  });

  it("draws the paper from what is typed: no number yet, the discount under its line, and never the internal notes", () => {
    const facts = { bank: null, number: null, createdAt: null, preparedBy: "Sara", authors: [{ id: 7, name: "Omar", email: "", jobTitle: "", phone: "", mobile: "" }] };
    const typed = { company: { id: 1, name: "Buyer LLC" }, ownerId: 7, vatPct: 5, notes: "Cost is 80, do not go under 90", lines: [blankLine(1, { name: "Cable", qty: "12.5", price: "10", disc: "10", cost: "5", taxCode: "SR" })] };
    const order = draftSaleDoc(blankDoc("order", typed), facts);
    expect(order).toMatchObject({ title: "PROFORMA INVOICE", number: "DRAFT", subtotal: 112.5, total: 118.13 });
    expect(order.items[0].description).toContain("10%");
    const quote = draftQuoteDoc(blankDoc("quote", typed), facts);
    expect(quote).toMatchObject({ number: "DRAFT", total: 118.13, author: { name: "Omar" } });
    expect(JSON.stringify([order, quote])).not.toMatch(/do not go under/);
    const invoice = draftSaleDoc(blankDoc("invoice", { ...typed, date: "2026-12-09", termsDays: 30 }), { ...facts, number: "INV-9" });
    expect(invoice.notes![0]).toBe("Please pay by 8 Jan 2027 and quote INV-9 with your payment.");
    expect(draftSaleDoc(blankDoc("invoice", { vatPct: 5 }), facts).vatPct).toBe(5);
  });

  it("falls back to the standard settings when the saved ones cannot be read", () => {
    expect(parseDocEditor("")).toEqual(DOC_EDITOR_DEFAULTS);
    expect(parseDocEditor("{broken")).toEqual(DOC_EDITOR_DEFAULTS);
    expect(parseDocEditor('{"targetMargin":0,"discount":true}')).toEqual({ ...DOC_EDITOR_DEFAULTS, targetMargin: 0, discount: true });
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("saving from the document editor (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/accounts/actions");
  let E: typeof import("@/app/(app)/sales/editor-actions");
  let O: typeof import("@/app/(app)/sales/order-actions");
  let Q: typeof import("@/app/(app)/sales/quote-actions");
  let L: typeof import("@/lib/doc-drafts");
  let orgId = 0, admin = 0, seller = 0, companyId = 0, savedTrn: string | null = null;
  const tag = `ZZED${Date.now()}`;
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);

  const as = async (id: number, role: "admin" | "sales") => {
    cookieValue = await new SignJWT({ name: tag, email: `${tag}-${id}@example.test`, role }).setProtectedHeader({ alg: "HS256" }).setSubject(String(id)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const draft = (type: "quote" | "order" | "invoice" | "bill", over: Partial<Parameters<typeof E.saveDraft>[0]> = {}) => E.saveDraft({ id: null, type, docId: null, version: 0, title: tag, total: 105, data: { lines: [] }, ...over });
  const count = async (table: string) => Number((await db.execute<{ n: number }>(D.sql`SELECT count(*)::int n FROM ${D.sql.identifier(table)} WHERE ${table === "journal_entries" ? D.sql`organization_id = ${orgId}` : D.sql`company_id = ${companyId}`}`)).rows[0].n);
  const invoice = (draftId: number | null) => ({ companyId, issueDate: today, termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Laptop", qty: 1, unitPrice: 1000, lineKind: "product" as const }], draftId });
  const quote = (over: object = {}) => ({
    companyId,
    contactId: null,
    ownerId: admin,
    validUntil: later,
    termsDays: 30,
    vatPct: 5,
    lines: [
      { description: "Cable", qty: 12.5, unitPriceAed: 9, listPrice: 10, discountPct: 10, section: "Network", costAed: 6 },
      { description: "Installation", qty: 1, unitPriceAed: 500, lineKind: "service" as const, section: "Work" },
    ],
    terms: "Terms",
    notes: "",
    ...over,
  });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/accounts/actions");
    E = await import("@/app/(app)/sales/editor-actions");
    O = await import("@/app/(app)/sales/order-actions");
    Q = await import("@/app/(app)/sales/quote-actions");
    L = await import("@/lib/doc-drafts");
    orgId = (await db.insert(schema.organizations).values({ name: tag }).returning({ id: schema.organizations.id }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    const user = async (n: string, v: object) => (await db.insert(schema.users).values({ name: `${tag} ${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", role: "sales", ...v }).returning({ id: schema.users.id }))[0].id;
    admin = await user("a", { role: "admin", isAccountant: true });
    seller = await user("s", { apps: ["sales", "crm"] });
    await db.insert(schema.attendancePunches).values([
      { userId: admin, day: today },
      { userId: seller, day: today },
    ]);
    const [t] = await db.select().from(schema.settings).where(D.eq(schema.settings.key, "quote_trn"));
    savedTrn = t?.value ?? null;
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" }).onConflictDoUpdate({ target: schema.settings.key, set: { value: "100000000000003" } });
    await as(admin, "admin");
    companyId = (await A.createCustomerFromAccounts({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Customer`, address: "Dubai" })).id;
  });
  afterAll(async () => {
    mockOrg.id = 0;
    await db.update(schema.settings).set({ value: savedTrn ?? "" }).where(D.eq(schema.settings.key, "quote_trn"));
  });

  it("keeps a draft that is no document: no number, no entry, only its owner's", async () => {
    await as(admin, "admin");
    const before = [await count("invoices"), await count("journal_entries")];
    const d = (await draft("invoice"))!;
    expect((await draft("invoice", { id: d.id, total: 210 }))!.id).toBe(d.id);
    expect([await count("invoices"), await count("journal_entries")]).toEqual(before);
    expect((await L.myDrafts(orgId, admin, "invoice")).map((x) => [x.id, x.total])).toEqual([[d.id, 210]]);
    expect(await L.newDocDraft(orgId, seller, "invoice", d.id)).toBeNull();
    await as(seller, "sales");
    // nor can someone else write over it or delete it, and Sales has no invoice drafts
    expect(await draft("quote", { id: d.id })).toBeNull();
    await E.deleteDraft(d.id);
    await expect(draft("invoice")).rejects.toThrow();
    expect(await L.newDocDraft(orgId, admin, "invoice", d.id)).not.toBeNull();
    await as(admin, "admin");
    await E.deleteDraft(d.id);
    expect(await L.myDrafts(orgId, admin, "invoice")).toEqual([]);
  });

  it("issues one invoice from one draft, even when it is sent twice at once", async () => {
    await as(admin, "admin");
    const d = (await draft("invoice"))!;
    const before = await count("invoices");
    const r = await Promise.allSettled([A.createInvoice(invoice(d.id)), A.createInvoice(invoice(d.id))]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/already saved/);
    expect(await count("invoices")).toBe(before + 1);
    // an auto save that arrives late does not bring the draft back
    expect(await draft("invoice", { id: d.id })).toBeNull();
    expect(await L.newDocDraft(orgId, admin, "invoice", d.id)).toBeNull();
  });

  it("refuses to save over a change someone else made meanwhile", async () => {
    await as(admin, "admin");
    const i = await A.createInvoice(invoice(null));
    const opened = await L.docVersion(db, "invoice", i.id);
    const mine = (await draft("invoice", { docId: i.id, version: opened }))!;
    const change = (version: number, draftId: number | null = null) => A.updateInvoice(i.id, { ...invoice(draftId), reason: "Price agreed", version });
    await change(opened);
    await expect(change(opened, mine.id)).rejects.toThrow(/Someone else changed/);
    const now = await L.docVersion(db, "invoice", i.id);
    expect(await L.editDraft(orgId, admin, "invoice", i.id, now)).toMatchObject({ id: mine.id, stale: true });
    await change(now, mine.id);
    expect(await L.editDraft(orgId, admin, "invoice", i.id, now)).toBeNull();
  });

  it("keeps a quote's edits with the reason, and what changed", async () => {
    await as(admin, "admin");
    const q = await Q.saveQuote(null, quote());
    const E = await import("@/lib/doc-edit");
    expect(await E.revisionsOf("quote", q.id)).toEqual([]);
    await Q.saveQuote(q.id, { ...quote({ termsDays: 60 }), reason: "Customer asked" });
    const [r] = E.revisionViews(await E.revisionsOf("quote", q.id));
    expect([r.revision, r.reason, r.changes]).toEqual([1, "Customer asked", [{ field: "Payment terms", before: "30 days credit", after: "60 days credit" }]]);
  });

  it("carries decimals, discounts, sections and kinds from the quote to the order and its invoice", async () => {
    await as(admin, "admin");
    const q = await Q.saveQuote(null, quote());
    const o = await O.convertQuoteToOrder(q.id, { customerRef: "PO-9", termsDays: 30 });
    const want = [
      ["Cable", 12.5, 9, 10, 10, "Network"],
      ["Installation", 1, 500, null, null, "Work"],
    ];
    const ol = await db.select().from(schema.salesOrderItems).where(D.eq(schema.salesOrderItems.orderId, o.id)).orderBy(schema.salesOrderItems.id);
    expect(ol.map((l) => [l.description, l.qty, l.unitPrice, l.listPrice, l.discountPct, l.section])).toEqual(want);
    const i = await A.issueInvoice(o.id, { issueDate: today, termsDays: 30, customerAddress: "Dubai" });
    const AD = await import("@/lib/accounts-data");
    const inv = (await AD.getInvoice(i.id))!;
    expect([inv.subtotal, inv.vatAmount, inv.total]).toEqual([612.5, 30.63, 643.13]);
    const il = await db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, i.id)).orderBy(schema.invoiceItems.position);
    expect(il.map((l) => [l.description, l.qty, l.unitPrice, l.listPrice, l.discountPct, l.section])).toEqual(want);
    expect(il.map((l) => l.lineKind)).toEqual(["product", "service"]);
    const doc = await (await import("@/lib/doc-views")).invoiceDoc(inv);
    expect(doc.items[0].description).toContain("List price 10.00 less 10%");
    expect(doc.items.map((l) => l.section)).toEqual(["Network", "Work"]);
  });

  it("keeps Bank transfer as the terms from the quote to the order and the invoice, due on the invoice date", async () => {
    await as(admin, "admin");
    const q = await Q.saveQuote(null, quote({ termsDays: -1 }));
    const o = await O.convertQuoteToOrder(q.id, { customerRef: "PO-11", termsDays: -1 });
    const i = await A.issueInvoice(o.id, { issueDate: today, termsDays: -1, customerAddress: "Dubai" });
    const [inv] = await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, i.id));
    expect([inv.termsDays, inv.dueDate]).toEqual([-1, today]);
    const full = (await (await import("@/lib/accounts-data")).getInvoice(i.id))!;
    expect((await (await import("@/lib/doc-views")).invoiceDoc(full)).meta).toContainEqual(["Terms", "Bank transfer"]);
  });

  it("makes a direct sales order in one step, and nothing at all when a part of it fails", async () => {
    await as(admin, "admin");
    const orders = await count("sales_orders");
    const d = (await draft("order"))!;
    const r = await O.createOrder({ quote: quote({ draftId: d.id }), order: { customerRef: "PO-10", termsDays: 30 } });
    const [o] = await db.select().from(schema.salesOrders).where(D.eq(schema.salesOrders.id, r.id));
    expect([o.customerRef, o.total, o.status]).toEqual(["PO-10", 643.13, "open"]);
    const [q] = await db.select().from(schema.quotes).where(D.eq(schema.quotes.id, o.quoteId!));
    expect(q.status).toBe("accepted");
    const quotes = async () => Number((await db.execute<{ n: number }>(D.sql`SELECT count(*)::int n FROM quotes WHERE company_id = ${companyId}`)).rows[0].n);
    const before = await quotes();
    // the same draft again
    await expect(O.createOrder({ quote: quote({ draftId: d.id }), order: { customerRef: "PO-10", termsDays: 30 } })).rejects.toThrow(/already saved/);
    expect([await quotes(), await count("sales_orders")]).toEqual([before, orders + 1]);
  });

  it("lets only the accounts team set a credit limit", async () => {
    const C = await import("@/app/(app)/crm/actions");
    const [c] = await db.select().from(schema.companies).where(D.eq(schema.companies.id, companyId));
    const form = { name: c.name, industry: "", emirate: "", country: "AE", website: "", phone: c.phone, email: "", tradeLicenseNo: "", trn: "", address: "Dubai", source: "", notes: "" };
    const limit = async () => (await db.select({ v: schema.companies.creditLimit }).from(schema.companies).where(D.eq(schema.companies.id, companyId)))[0].v;
    await as(admin, "admin");
    await C.updateCompany(companyId, { ...form, creditLimit: 5000 });
    expect(await limit()).toBe(5000);
    expect((await E.customerInfo(companyId)).creditLimit).toBe(5000);
    await db.update(schema.companies).set({ ownerId: seller }).where(D.eq(schema.companies.id, companyId));
    await as(seller, "sales");
    await C.updateCompany(companyId, { ...form, creditLimit: 999999 }).catch(() => null);
    expect(await limit()).toBe(5000);
  });
});
