import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Who sees which sales records: own deals only, shared deals, "All data" users and admins.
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

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("record visibility (needs the dev database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let pool: typeof import("@/db").pool;
  let inArray: typeof import("drizzle-orm").inArray;
  let and: typeof import("drizzle-orm").and;
  let eq: typeof import("drizzle-orm").eq;
  let A: typeof import("@/app/(app)/crm/actions");
  let Q: typeof import("@/app/(app)/quotes/actions");
  let S: typeof import("@/lib/sales-data");
  let QD: typeof import("@/lib/quotes-data");
  let V: typeof import("@/lib/auth/visibility");
  let CD: typeof import("@/lib/contacts/data");
  let userIds: number[] = [];
  let ali: number, sara: number, manager: number, boss: number;
  const tag = `ZZVIS${Date.now()}`;

  const as = async (id: number, role: "admin" | "sales" = "sales") => {
    cookieValue = await new SignJWT({ name: `u${id}`, email: `u${id}@example.test`, role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const own = (id: number) => ({ id, seesAll: false });
  const contactsFor = async (id: number) => (await CD.listAllContacts(own(id), { sales: true, suppliers: false }, { q: tag, view: "all", sort: "name", dir: "asc", page: 1, size: 50 })).rows;

  beforeAll(async () => {
    ({ db, schema, pool } = await import("@/db"));
    ({ inArray, and, eq } = await import("drizzle-orm"));
    A = await import("@/app/(app)/crm/actions");
    Q = await import("@/app/(app)/quotes/actions");
    S = await import("@/lib/sales-data");
    QD = await import("@/lib/quotes-data");
    V = await import("@/lib/auth/visibility");
    CD = await import("@/lib/contacts/data");
    const mk = async (name: string, role: "admin" | "sales", dataScope: "own" | "all") =>
      (
        await db
          .insert(schema.users)
          .values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role, dataScope })
          .returning({ id: schema.users.id })
      )[0].id;
    ali = await mk("ali", "sales", "own");
    sara = await mk("sara", "sales", "own");
    manager = await mk("manager", "sales", "all");
    boss = await mk("boss", "admin", "own"); // admins see everything whatever this says
    userIds = [ali, sara, manager, boss];
    const { dubaiToday } = await import("@/lib/dates");
    await db.insert(schema.attendancePunches).values(userIds.map((userId) => ({ userId, day: dubaiToday() })));
  });

  afterAll(async () => {
    const names = await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts);
    const ids = names.filter((n) => n.name.includes(tag)).map((n) => n.id);
    if (ids.length) {
      const deals = await db.select({ id: schema.deals.id }).from(schema.deals).where(inArray(schema.deals.companyId, ids));
      if (deals.length) {
        await db.delete(schema.tasks).where(and(eq(schema.tasks.relatedType, "deal"), inArray(schema.tasks.relatedId, deals.map((d) => d.id))));
        await db.delete(schema.quotes).where(inArray(schema.quotes.dealId, deals.map((d) => d.id)));
      }
      await db.delete(schema.contacts).where(inArray(schema.contacts.id, ids));
    }
    await db.delete(schema.tasks).where(inArray(schema.tasks.createdBy, userIds));
    await db.delete(schema.attendancePunches).where(inArray(schema.attendancePunches.userId, userIds));
    await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await pool.end();
  });

  it("keeps a salesman's deal, company, contacts and quotes away from other salesmen", async () => {
    await as(ali);
    const { id } = await A.createDeal({ companyName: `${tag} Alpha LLC`, contactName: "Omar", requirement: "20 laptops" });
    await Q.addItem(id, { description: "Laptop", qty: 20, unitPriceAed: 2000 });
    const quote = await Q.createQuote(id);
    const deal = (await S.getDeal(id, own(ali)))!;

    // Ali sees all of it
    expect((await S.listDeals(own(ali))).some((d) => d.id === id)).toBe(true);
    expect((await contactsFor(ali)).some((c) => c.id === deal.companyId)).toBe(true);
    expect((await S.listPeople(own(ali), tag)).rows.some((c) => c.name === "Omar" && c.companyId === deal.companyId)).toBe(true);
    expect((await QD.listQuotes(own(ali))).some((q) => q.id === quote.id)).toBe(true);

    // Sara sees none of it, in lists, searches and by opening the link
    expect((await S.listDeals(own(sara))).some((d) => d.id === id)).toBe(false);
    expect(await S.getDeal(id, own(sara))).toBeNull();
    expect(await V.canSeeCompany(own(sara), deal.companyId)).toBe(false);
    expect((await contactsFor(sara)).some((c) => c.id === deal.companyId)).toBe(false);
    expect((await S.listPeople(own(sara), tag)).rows.some((c) => c.companyId === deal.companyId)).toBe(false);
    expect(await CD.pickContacts(own(sara), { sales: true, suppliers: false }, "customer", `${tag} Alpha`)).toHaveLength(0);
    expect((await QD.listQuotes(own(sara))).some((q) => q.id === quote.id)).toBe(false);
    expect(await QD.getQuote(quote.id, own(sara))).toBeNull();

    // and cannot change it by calling the actions directly
    await as(sara);
    await expect(A.moveDeal(id, "contacted")).rejects.toThrow(/not assigned to you/);
    await expect(A.logActivity(id, { type: "note", body: "hi" })).rejects.toThrow(/not assigned to you/);
    await expect(Q.addItem(id, { description: "x", qty: 1, unitPriceAed: 1 })).rejects.toThrow(/not assigned to you/);
    await expect(Q.setQuoteStatus(quote.id, "sent")).rejects.toThrow(/not assigned to you/);
    await expect(A.addPerson(deal.companyId, { name: "Spy" })).rejects.toThrow(/not assigned to you/);
    // nor share it with herself
    await expect(A.setAssignees(id, [sara])).rejects.toThrow(/Only an admin/);
  });

  it("shows everything to admins and 'All data' users", async () => {
    await as(ali);
    const { id } = await A.createDeal({ companyName: `${tag} Beta LLC`, requirement: "x" });
    const all = { id: manager, seesAll: true };
    expect((await S.listDeals(all)).some((d) => d.id === id)).toBe(true);
    expect(await S.getDeal(id, all)).not.toBeNull();
    // the access check reads the scope from the database
    await as(manager);
    expect((await V.currentViewer()).seesAll).toBe(true);
    await as(boss, "admin");
    expect((await V.currentViewer()).seesAll).toBe(true);
    await as(sara);
    expect((await V.currentViewer()).seesAll).toBe(false);
  });

  it("shares the deal and everything on it once the admin adds a second salesman", async () => {
    await as(ali);
    const { id } = await A.createDeal({ companyName: `${tag} Gamma LLC`, requirement: "x" });
    await Q.addItem(id, { description: "Monitor", qty: 2, unitPriceAed: 500 });
    const quote = await Q.createQuote(id);
    const companyId = (await S.getDeal(id, own(ali)))!.companyId;

    await as(boss, "admin");
    await A.setAssignees(id, [ali, sara]);

    expect(await S.getDeal(id, own(sara))).not.toBeNull();
    expect(await V.canSeeCompany(own(sara), companyId)).toBe(true);
    expect(await QD.getQuote(quote.id, own(sara))).not.toBeNull();
    // and she can work on it
    await as(sara);
    await A.logActivity(id, { type: "call", outcome: "connected", followUp: "2030-01-15", body: "Called the buyer" });
    await Q.addItem(id, { description: "Cable", qty: 2, unitPriceAed: 20 });

    // taking her off hides it again
    await as(boss, "admin");
    await A.setAssignees(id, [ali]);
    expect(await S.getDeal(id, own(sara))).toBeNull();
  });

  it("only shows a company's other deals to the people on them", async () => {
    await as(ali);
    const first = await A.createDeal({ companyName: `${tag} Delta LLC`, requirement: "first" });
    const companyId = (await S.getDeal(first.id, own(ali)))!.companyId;
    await as(boss, "admin");
    const second = await A.createDeal({ companyId, requirement: "second", ownerIds: [sara] });
    // Sara sees the company through her deal, but not Ali's deal there
    expect((await S.dealsOfContact(own(sara), companyId)).map((d) => d.id)).toEqual([second.id]);
    expect((await S.contactHistory(own(sara), companyId)).every((a) => a.dealId !== first.id)).toBe(true);
  });

  it("says who has a customer instead of letting a second salesman take it", async () => {
    await as(ali);
    await A.createDeal({ companyName: `${tag} Epsilon LLC`, requirement: "x" });
    await as(sara);
    await expect(A.createDeal({ companyName: `${tag} epsilon llc`, requirement: "y" })).rejects.toThrow(/already a customer, handled by .*ali/);
    // and the form names who has it, without opening it to her
    const r = await (await import("@/app/(app)/contacts/actions")).saveContact({ contact: { name: `${tag} Epsilon L.L.C` } });
    expect(r).toMatchObject({ similar: [{ why: "Same name", mine: false, owner: expect.stringMatching(/ali/) }] });
  });

  it("gives a salesman's new deal to them, whoever they pick", async () => {
    await as(ali);
    const { id } = await A.createDeal({ companyName: `${tag} Zeta LLC`, requirement: "x", ownerIds: [sara] });
    const d = (await S.getDeal(id, own(ali)))!;
    expect(d.assignees.map((a) => a.id)).toEqual([ali]);
  });
});
