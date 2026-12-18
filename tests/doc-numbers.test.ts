import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { formatNumber, formatProblem, seqOf, type NumberFormat } from "@/lib/doc-number-format";
import { closeAdmin, createTestOrg } from "./helpers/orgs";

vi.mock("server-only", () => ({}));

const f = (prefix: string, year: NumberFormat["year"], digits: number, yearly = year !== "none"): NumberFormat => ({ prefix, year, digits, yearly });

describe("how a number is written", () => {
  it("puts prefix, year and running number together", () => {
    expect(formatNumber(f("QT", "yyyy", 4), 2027, 43)).toBe("QT-2027-0043");
    expect(formatNumber(f("QT", "yy", 4), 2027, 43)).toBe("QT-27-0043");
    expect(formatNumber(f("DN", "none", 5), 2027, 218)).toBe("DN-00218");
    expect(formatNumber(f("INV/", "yyyy", 4), 2027, 43)).toBe("INV/2027/0043");
    expect(formatNumber(f("", "none", 3), 2027, 7)).toBe("007");
    expect(formatNumber(f("QT", "yyyy", 4), 2027, 12345)).toBe("QT-2027-12345");
  });

  it("reads the running number back, only from a number written the same way", () => {
    expect(seqOf(f("QT", "yyyy", 4), 2027, "QT-2027-0043")).toBe(43);
    expect(seqOf(f("QT", "yyyy", 4), 2026, "QT-2027-0043")).toBeNull();
    expect(seqOf(f("INV", "none", 5), 2027, "INV-00012A")).toBeNull();
  });

  it("refuses a yearly restart without the year, and odd prefixes", () => {
    expect(formatProblem(f("QT", "none", 4, true))).toMatch(/year must be in the number/);
    expect(formatProblem(f("Q T", "yyyy", 4))).toMatch(/prefix/);
    expect(formatProblem(f("QT", "yyyy", 0))).toMatch(/digits/);
    expect(formatProblem(f("QT", "yyyy", 4))).toBeNull();
  });
});

const live = !!process.env.DATABASE_URL;

describe.skipIf(!live)("numbers in the database (one company of its own)", () => {
  let schema: typeof import("@/db").schema;
  let withOrg: typeof import("@/lib/org").withOrg;
  let N: typeof import("@/lib/doc-numbers");
  let orgId = 0;
  let userId = 0;
  let companyId = 0;
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  const take = (key: "journal" | "quote" | "invoice", date = today) => withOrg(orgId, (tx) => N.takeNumber(tx, key, date));

  beforeAll(async () => {
    ({ schema } = await import("@/db"));
    ({ withOrg } = await import("@/lib/org"));
    N = await import("@/lib/doc-numbers");
    orgId = (await createTestOrg({ name: `ZZNUM${Date.now()}` }))[0].id;
    await withOrg(orgId, async (tx) => {
      userId = (await tx.insert(schema.users).values({ name: "Numbers", email: `zznum${Date.now()}@example.test`, passwordHash: "x", role: "owner" }).returning({ id: schema.users.id }))[0].id;
      companyId = (await tx.insert(schema.companies).values({ name: "Number Customer", nameNorm: "number customer" }).returning({ id: schema.companies.id }))[0].id;
    });
  });

  afterAll(async () => {
    await closeAdmin();
  });

  it("starts at 1, never gives a number twice, and a failed save gives it back", async () => {
    expect(await take("journal")).toBe(`JV-${year}-0001`);
    await expect(
      withOrg(orgId, async (tx) => {
        await N.takeNumber(tx, "journal", today);
        throw new Error("save failed");
      }),
    ).rejects.toThrow("save failed");
    expect(await take("journal")).toBe(`JV-${year}-0002`);
    const both = await Promise.all([1, 2, 3].map(() => take("journal")));
    expect(new Set(both).size).toBe(3);
    expect(both.map((n) => Number(n.slice(-4))).sort()).toEqual([3, 4, 5]);
  });

  it("starts again in a new financial year when the number carries the year", async () => {
    expect(await take("journal", `${year + 1}-01-02`)).toBe(`JV-${year + 1}-0001`);
    expect(await take("journal")).toBe(`JV-${year}-0006`);
  });

  it("passes over a number somebody already used, so a sale is never stopped", async () => {
    await withOrg(orgId, (tx) => tx.insert(schema.quotes).values({ number: `QT-${year}-0001`, validUntil: today, companyId }));
    expect(await take("quote")).toBe(`QT-${year}-0002`);
  });

  it("changes the format from the next document on, and refuses what would be wrong", async () => {
    const save = (key: "quote" | "invoice", input: Parameters<typeof N.saveSeries>[2]) => withOrg(orgId, (tx) => N.saveSeries(tx, key, input, { id: userId }));
    expect(await save("quote", { prefix: "Q", year: "yy", digits: 3, yearly: true, next: 10 })).toEqual({ next: `Q-${String(year % 100).padStart(2, "0")}-010` });
    expect(await take("quote")).toBe(`Q-${String(year % 100).padStart(2, "0")}-010`);
    await expect(save("quote", { prefix: "QT", year: "yyyy", digits: 4, yearly: true, next: 1 })).rejects.toThrow(/already used/);
    await expect(save("quote", { prefix: "QT", year: "none", digits: 4, yearly: true, next: 50 })).rejects.toThrow(/year must be in the number/);
    // invoices are tax papers: a gap needs a reason
    expect(await take("invoice")).toBe("INV-00001");
    await expect(save("invoice", { prefix: "INV", year: "none", digits: 5, yearly: false, next: 40 })).rejects.toThrow(/say why/);
    await save("invoice", { prefix: "INV", year: "none", digits: 5, yearly: false, next: 40, reason: "Carried on from the old system" });
    expect(await take("invoice")).toBe("INV-00040");
    const said = await withOrg(orgId, (tx) => tx.select({ summary: schema.auditLog.summary }).from(schema.auditLog));
    expect(said.some((a) => a.summary.includes("Carried on from the old system"))).toBe(true);
  });

  it("shows every document's line, with the next number", async () => {
    const rows = await withOrg(orgId, () => N.listSeries());
    expect(rows.find((r) => r.key === "invoice")).toMatchObject({ prefix: "INV", next: 41, last: null });
  });
});
