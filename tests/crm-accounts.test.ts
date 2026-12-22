import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { OLD_ADDRESSES } from "../next.config";
import { customerGaps, trnProblem } from "@/lib/sales";
import type { RoleKey } from "@/modules/roles";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }) }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

/** Where Next sends a path: the first rule whose source matches (":path*" = the rest of the path). */
function redirected(path: string): string | null {
  for (const r of OLD_ADDRESSES) {
    const [src, query] = [r.source, r.destination];
    if (src.endsWith("/:path*")) {
      const base = src.slice(0, -"/:path*".length);
      if (path.startsWith(base + "/")) return query.replace(":path*", path.slice(base.length + 1));
    } else if (path === src) return query;
  }
  return null;
}

describe("old addresses", () => {
  it("send old Sales, Accounts, Inventory and Admin links to their new homes", () => {
    expect(redirected("/sales/deals/12")).toBe("/crm/deals/12");
    expect(redirected("/sales/pipeline")).toBe("/crm/deals");
    expect(redirected("/sales/companies/3")).toBe("/contacts/3");
    expect(redirected("/sales/quotes/7")).toBe("/quotes/7");
    expect(redirected("/accounts/invoices/9")).toBe("/invoices/9");
    expect(redirected("/accounts/payments/4")).toBe("/payments-in/4");
    expect(redirected("/accounts/payments-made/new")).toBe("/payments-out/new");
    expect(redirected("/accounts/to-invoice")).toBe("/orders?view=delivered");
    expect(redirected("/accounts/settings/opening")).toBe("/journals/opening");
    expect(redirected("/accounts/settings/bank")).toBe("/settings/accounting");
    expect(redirected("/inventory/items/5")).toBe("/items/5");
    expect(redirected("/admin/users/2")).toBe("/settings/people");
    expect(redirected("/admin/settings/numbering")).toBe("/settings/numbers");
    expect(redirected("/accounts")).toBe("/accounting");
  });

  it("lists what a customer lacks, and which gaps block the invoice", () => {
    const AE = { code: "AED", tax: "AE_VAT", country: "AE" } as const;
    const OM = { code: "OMR", tax: "OM_VAT", country: "OM" } as const;
    expect(trnProblem("", AE)).toBeNull();
    expect(trnProblem("100-2003-0040-0500", AE)).toBeNull();
    expect(trnProblem("12345", AE)).toMatch(/15 digits/);
    expect(trnProblem("100200300400500", OM)).toMatch(/VATIN/);
    const bare = { taxNumber: "", street: "", area: "", city: "", region: "", postcode: "", country: "" };
    const g = customerGaps({ ...bare, country: "AE" }, null);
    expect(g.find((x) => x.key === "trn")?.label).toMatch(/^TRN/);
    expect(customerGaps({ ...bare, country: "OM", street: "x" }, null).find((x) => x.key === "trn")?.label).toMatch(/^VATIN/);
    expect(g.map((x) => [x.key, x.blocksInvoice])).toEqual([["address", true], ["trn", false], ["contact", false]]);
    expect(customerGaps({ ...bare, country: "AE", taxNumber: "100200300400500", region: "Dubai" }, { email: "a@b.ae", phone: "", whatsapp: "" })).toEqual([]);
  });

  it("leaves the pages of today alone", () => {
    for (const p of ["/quotes/7", "/orders", "/customers/5", "/invoices", "/settings", "/settings/numbers", "/salesforce", "/items/3"]) expect(redirected(p), p).toBeNull();
  });

  it("only points at pages that exist", async () => {
    const { existsSync } = await import("node:fs");
    for (const r of OLD_ADDRESSES) {
      const to = r.destination.split("?")[0].replace("/:path*", "");
      const page = to === "/" ? "src/app/(app)/(home)/page.tsx" : to.startsWith("/settings/") ? "src/app/(app)/settings/[page]/page.tsx" : `src/app/(app)${to}/page.tsx`;
      expect(existsSync(page), `${r.source} → ${r.destination}`).toBe(true);
    }
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("Accounts levels (needs the dev database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let pool: typeof import("@/db").pool;
  let D: typeof import("drizzle-orm");
  let S: typeof import("@/app/(app)/crm/actions");
  let Q: typeof import("@/app/(app)/quotes/actions");
  let O: typeof import("@/app/(app)/orders/actions");
  let A: typeof import("@/app/(app)/invoices/actions");
  let AD: typeof import("@/lib/accounts-data");
  let seller = 0, colleague = 0, accountant = 0;
  let userIds: number[] = [];
  let today = "";
  const tag = `ZZCRMACC${Date.now()}`;

  const as = async (id: number) => {
    cookieValue = await new SignJWT({ name: `${tag}-${id}`, email: `${tag}-${id}@example.test`, role: "sales" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };

  beforeAll(async () => {
    ({ db, schema, pool } = await import("@/db"));
    D = await import("drizzle-orm");
    S = await import("@/app/(app)/crm/actions");
    Q = await import("@/app/(app)/quotes/actions");
    O = await import("@/app/(app)/orders/actions");
    A = await import("@/app/(app)/invoices/actions");
    AD = await import("@/lib/accounts-data");
    today = (await import("@/lib/dates")).dubaiToday();
    const mk = async (name: string, role: RoleKey) =>
      (await db.insert(schema.users).values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role }).returning({ id: schema.users.id }))[0].id;
    seller = await mk("seller", "sales");
    colleague = await mk("colleague", "sales");
    accountant = await mk("accountant", "accountant");
    userIds = [seller, colleague, accountant];
    await db.insert(schema.attendancePunches).values(userIds.map((userId) => ({ userId, day: today })));
  });

  afterAll(async () => {
    const { inArray, like, and, eq } = D;
    const cids = (await db.select({ id: schema.contacts.id }).from(schema.contacts).where(like(schema.contacts.name, `${tag}%`))).map((c) => c.id);
    if (cids.length) {
      await db.delete(schema.salesOrders).where(inArray(schema.salesOrders.companyId, cids));
      const deals = await db.select({ id: schema.deals.id }).from(schema.deals).where(inArray(schema.deals.companyId, cids));
      if (deals.length) await db.delete(schema.tasks).where(and(eq(schema.tasks.relatedType, "deal"), inArray(schema.tasks.relatedId, deals.map((d) => d.id))));
      await db.delete(schema.contacts).where(inArray(schema.contacts.id, cids));
    }
    await db.delete(schema.attendancePunches).where(inArray(schema.attendancePunches.userId, userIds));
    await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await pool.end();
  });

  const orderOf = async (label: string) => {
    await as(seller);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} ${label} LLC`, region: "Dubai", contactName: "Omar", requirement: "switches" });
    await Q.addItem(dealId, { description: "Switch", qty: 2, costAed: 400, unitPriceAed: 500 });
    const q = await Q.createQuote(dealId, { vatPct: 5 });
    const o = await O.convertQuoteToOrder(q.id, { termsDays: 30 });
    return { dealId, quoteId: q.id, orderId: o.id };
  };

  it("lets Sales quote, order and invoice its own deals (an invoice still needs our tax number)", async () => {
    const { orderId, quoteId } = await orderOf("Own");
    // the quote page shows what happened to it: made, then its order
    const steps = (await (await import("@/lib/doc-timeline")).docTimeline("quote", quoteId)).map((s) => s.label);
    expect(steps[0]).toBe("Quote made");
    expect(steps.at(-1)).toMatch(/^Order .+ made$/);
    // the customer's sheet beside the Customers list
    const access = (await (await import("@/lib/auth/session")).loadAccess())!;
    const [{ companyId }] = await db.select({ companyId: schema.quotes.companyId }).from(schema.quotes).where(D.eq(schema.quotes.id, quoteId));
    const sheet = await (await import("@/lib/contact-sheet")).contactSheet(access, companyId!);
    expect(sheet?.name).toBe(`${tag} Own LLC`);
    expect(sheet?.sales).toBe(true);
    await O.markDelivered(orderId, { deliveredOn: today, receivedBy: "Store" });
    await expect(A.issueInvoice(orderId, { issueDate: today, termsDays: 30 })).rejects.toThrow(/tax number/);
  });

  it("keeps a colleague's orders private in Sales, open to Accounts", async () => {
    const { orderId, quoteId } = await orderOf("Private");
    await as(colleague);
    await expect(O.markDelivered(orderId, { deliveredOn: today })).rejects.toThrow(/not assigned to you/);
    await expect(Q.setQuoteStatus(quoteId, "sent")).rejects.toThrow(/not assigned to you/);
    await as(accountant);
    await O.markDelivered(orderId, { deliveredOn: today, receivedBy: "Gate" });
    const [o] = await db.select({ status: schema.salesOrders.status }).from(schema.salesOrders).where(D.eq(schema.salesOrders.id, orderId));
    expect(o.status).toBe("delivered");
  });

  it("lists a won company as a customer, only for people who may see it", async () => {
    const { dealId } = await orderOf("Customer");
    const [deal] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const ids = async (v: { id: number; seesAll: boolean }) => (await AD.listCustomers(v)).map((c) => c.id);
    expect(await ids({ id: seller, seesAll: false })).toContain(deal.companyId);
    expect(await ids({ id: colleague, seesAll: false })).not.toContain(deal.companyId);
    expect(await ids({ id: accountant, seesAll: true })).toContain(deal.companyId);
  });

  it("lets finance fix billing details without CRM, and keeps the company owner", async () => {
    const { dealId } = await orderOf("Billing");
    const [deal] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const [before] = await db.select().from(schema.contacts).where(D.eq(schema.contacts.id, deal.companyId));
    await as(accountant);
    const { saveContact } = await import("@/app/(app)/contacts/actions");
    await saveContact({ id: deal.companyId, contact: { name: before.name, taxNumber: "100200300400500", street: "Office 12, Al Quoz 3" }, anyway: true });
    const [after] = await db.select().from(schema.contacts).where(D.eq(schema.contacts.id, deal.companyId));
    expect(after).toMatchObject({ taxNumber: "100200300400500", street: "Office 12, Al Quoz 3", ownerId: before.ownerId });
    await as(colleague);
    await expect(saveContact({ id: deal.companyId, contact: { name: before.name } })).rejects.toThrow(/not assigned to you/);
  });

  it("marks a deal won safely: same company, winning quote accepted, missing details become a task", async () => {
    await as(seller);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} Winner LLC`, contactName: "Rania", requirement: "printers" });
    await Q.addItem(dealId, { description: "Printer", qty: 1, unitPriceAed: 900 });
    const q = await Q.createQuote(dealId, { vatPct: 5 });
    const [before] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const check = await S.wonCheck(dealId);
    expect(check.company.id).toBe(before.companyId);
    expect(check.gaps.map((g) => g.key)).toEqual(expect.arrayContaining(["address", "trn", "contactReach"]));
    await expect(S.markDealWon(dealId, {})).rejects.toThrow(/winning quote/);
    const r = await S.markDealWon(dealId, { quoteId: q.id });
    expect(r.gaps.length).toBeGreaterThan(0);
    const [deal] = await db.select({ stage: schema.deals.stage, companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    expect(deal).toEqual({ stage: "won", companyId: before.companyId });
    const [quote] = await db.select({ status: schema.quotes.status }).from(schema.quotes).where(D.eq(schema.quotes.id, q.id));
    expect(quote.status).toBe("accepted");
    const tasks = await db.select({ title: schema.tasks.title, priority: schema.tasks.priority }).from(schema.tasks).where(D.and(D.eq(schema.tasks.relatedType, "deal"), D.eq(schema.tasks.relatedId, dealId)));
    expect(tasks.some((t) => t.title.startsWith("Complete customer details") && t.priority === "high")).toBe(true);
    // the same company now shows as a customer in Sales: nothing was copied
    expect((await AD.listCustomers({ id: seller, seesAll: false })).filter((c) => c.id === before.companyId)).toHaveLength(1);
    await expect(S.markDealWon(dealId, { terms: "PO 55" })).rejects.toThrow(/already won/);
  });

  it("wins without a quote when the terms are written down, and refuses an order for a bad TRN", async () => {
    await as(seller);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} Terms LLC`, region: "Dubai", contactName: "Ali", requirement: "cables" });
    await S.markDealWon(dealId, { terms: "PO 77, AED 4,000, 30 days" });
    const { id: d2 } = await S.createDeal({ companyName: `${tag} BadTrn LLC`, region: "Dubai", contactName: "Sami", requirement: "toner" });
    const [c] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, d2));
    await db.update(schema.contacts).set({ taxNumber: "12345" }).where(D.eq(schema.contacts.id, c.companyId));
    await Q.addItem(d2, { description: "Toner", qty: 1, unitPriceAed: 100 });
    const q = await Q.createQuote(d2, { vatPct: 5 });
    await expect(O.convertQuoteToOrder(q.id, { termsDays: 30 })).rejects.toThrow(/15 digits/);
  });

  it("makes an instant quote for a customer with no deal, private to its salesperson and whoever typed it", async () => {
    await as(seller);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} Instant LLC`, region: "Dubai", contactName: "Huda", requirement: "first deal" });
    const [d] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const base = { companyId: d.companyId, validUntil: "2099-12-31", termsDays: 15, vatPct: 0, lines: [{ description: "Toner", qty: 3, costAed: 80, unitPriceAed: 100 }], terms: "Prices in AED.", notes: "repeat order" };
    // typed by the seller, in the colleague's name, with no deal
    const q = await Q.saveQuote(null, { ...base, ownerId: colleague });
    const [row] = await db.select().from(schema.quotes).where(D.eq(schema.quotes.id, q.id));
    // the seller may not see cost (Sales role): the cost they send is ignored
    expect(row).toMatchObject({ dealId: null, companyId: d.companyId, ownerId: colleague, createdBy: seller, termsDays: 15, vatPct: 0, subtotal: 300, vatAmount: 0, total: 300, costTotal: null, status: "draft" });
    const QD = await import("@/lib/quotes-data");
    expect((await QD.listQuotes({ id: colleague, seesAll: false })).some((x) => x.id === q.id)).toBe(true);
    expect((await QD.listQuotes({ id: seller, seesAll: false })).some((x) => x.id === q.id)).toBe(true);
    expect((await QD.listQuotes({ id: accountant, seesAll: false })).some((x) => x.id === q.id)).toBe(false);
    // the accountant adds the cost; the seller's next edit keeps it
    await as(accountant);
    await Q.saveQuote(q.id, { ...base, ownerId: colleague });
    await as(seller);
    const e = await Q.saveQuote(q.id, { ...base, ownerId: colleague, lines: [{ description: "Toner", qty: 4, unitPriceAed: 100 }] });
    expect(e.number).toBe(q.number);
    const [kept] = await db.select({ costTotal: schema.quotes.costTotal }).from(schema.quotes).where(D.eq(schema.quotes.id, q.id));
    expect(kept.costTotal).toBe(320);
    // then it becomes an order: no deal involved
    const o = await O.convertQuoteToOrder(q.id, { termsDays: 15 });
    const [order] = await db.select().from(schema.salesOrders).where(D.eq(schema.salesOrders.id, o.id));
    expect(order).toMatchObject({ dealId: null, companyId: d.companyId, subtotal: 400, total: 400 });
    const OD = await import("@/lib/orders-data");
    expect((await OD.listOrders({ id: colleague, seesAll: false })).some((x) => x.id === o.id)).toBe(true);
    // the first deal is untouched by the instant quote
    const [deal] = await db.select({ stage: schema.deals.stage }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    expect(deal.stage).toBe("new");
  });

  it("links a quote to a lead's deal and keeps one quote in play", async () => {
    await as(seller);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} Lead LLC`, region: "Dubai", contactName: "Faris", requirement: "switch" });
    const { id: otherDeal } = await S.createDeal({ companyName: `${tag} Other LLC`, region: "Dubai", contactName: "Omar", requirement: "x" });
    const [d] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const base = { companyId: d.companyId, ownerId: seller, validUntil: "2099-12-31", termsDays: 30, vatPct: 5, lines: [{ description: "Switch", qty: 1, unitPriceAed: 1000 }] };
    await expect(Q.saveQuote(null, { ...base, dealId: otherDeal })).rejects.toThrow(/another customer/);
    await Q.saveQuote(null, { ...base, dealId });
    const [deal] = await db.select({ valueAed: schema.deals.valueAed }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    expect(deal.valueAed).toBe(1000);
    await expect(Q.saveQuote(null, { ...base, dealId })).rejects.toThrow(/already open/);
    await expect(Q.saveQuote(null, { ...base, lines: [{ description: "Free", qty: 1, unitPriceAed: 0 }] })).rejects.toThrow(/selling price/);
  });

  it("lets a salesperson edit a quote in their name for a customer they cannot pick themselves", async () => {
    await as(colleague);
    const { id: dealId } = await S.createDeal({ companyName: `${tag} Theirs LLC`, region: "Dubai", contactName: "Nora", requirement: "-" });
    const [d] = await db.select({ companyId: schema.deals.companyId }).from(schema.deals).where(D.eq(schema.deals.id, dealId));
    const base = { companyId: d.companyId, ownerId: seller, validUntil: "2099-12-31", termsDays: 0, vatPct: 5, lines: [{ description: "Cable", qty: 2, unitPriceAed: 20 }] };
    const q = await Q.saveQuote(null, base);
    await as(seller);
    await expect(Q.customerChoices(d.companyId)).rejects.toThrow(/not yours/);
    expect((await Q.customerChoices(d.companyId, q.id)).contacts.length).toBe(1);
    const e = await Q.saveQuote(q.id, { ...base, lines: [{ description: "Cable", qty: 3, unitPriceAed: 20 }] });
    expect(e.number).toBe(q.number);
    await expect(Q.saveQuote(null, base)).rejects.toThrow(/not yours/);
  });
});
