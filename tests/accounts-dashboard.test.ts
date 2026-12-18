import "dotenv/config";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("the overview's figures", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("@/lib/accounts-dashboard");
  const tag = `ZZDB${Date.now()}`;

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("@/lib/accounts-dashboard");
  });

  it("runs every query, whatever the period", async () => {
    const [from, to] = ["2000-01-01", "2099-12-31"];
    const results = await Promise.all([D.booksState(1), D.ledgerBalances(1), D.ledgerResult(1, from, to), D.ledgerVat(1, from, to), D.salesBetween(from, to), D.moneyBetween(from, to), D.salesByMonth(from, to), D.ledgerByMonth(1, from, to), D.moneyByMonth(from, to), D.topCustomers(from, to), D.topSuppliers(from, to), D.costsByCategory(from, to), D.soldWithoutCost(from, to)]);
    expect(results.length).toBe(13);
  });

  it("works out sales and money from the documents", async () => {
    const [c] = await db.insert(schema.companies).values({ name: `${tag} C`, nameNorm: `${tag.toLowerCase()} c` }).returning({ id: schema.companies.id });
    const day = "2091-03-15";
    const [i] = await db.insert(schema.invoices).values({ number: `${tag}-1`, companyId: c.id, issueDate: day, supplyDate: day, termsDays: 0, dueDate: day, customerName: tag, vatPct: 5, subtotal: 1000, vatAmount: 50, total: 1050 }).returning({ id: schema.invoices.id });
    await db.insert(schema.creditNotes).values({ number: `${tag}-C`, invoiceId: i.id, issueDate: "2091-03-20", reason: "test", subtotal: 200, vatAmount: 10, total: 210 });
    await db.insert(schema.payments).values({ number: `${tag}-R`, companyId: c.id, paidOn: "2091-03-21", amount: 300, method: "cash" });
    await db.insert(schema.payments).values({ number: `${tag}-V`, companyId: c.id, paidOn: "2091-03-22", amount: 999, method: "cash", voidedAt: new Date() });
    expect(await D.salesBetween("2091-03-01", "2091-03-31")).toEqual({ net: 800, count: 1 });
    expect((await D.moneyBetween("2091-03-01", "2091-03-31")).in).toBe(300);
    expect((await D.salesByMonth("2091-03-01", "2091-03-31"))[0].net).toBe(800);
    expect((await D.topCustomers("2091-03-01", "2091-03-31"))[0]).toMatchObject({ name: tag, net: 1000, n: 1 });
    expect((await D.soldWithoutCost("2091-03-01", "2091-03-31"))[0]).toMatchObject({ number: `${tag}-1` });
  });
});
