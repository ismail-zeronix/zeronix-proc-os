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

describe.skipIf(!live)("starting stock after the books (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let J: typeof import("@/app/(app)/journals/actions");
  let INV: typeof import("@/app/(app)/stock/actions");
  const tag = `ZZSTL${Date.now()}`;
  let orgId = 0;
  let today = "";
  let item = 0;
  let meId = 0;
  const acc = async (key: string) => (await db.select({ id: schema.ledgerAccounts.id }).from(schema.ledgerAccounts).where(D.and(D.eq(schema.ledgerAccounts.organizationId, orgId), D.eq(schema.ledgerAccounts.systemKey, key))))[0].id;
  const balance = async (key: string) =>
    Number((await db.execute<{ b: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`)).rows[0].b);

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    J = await import("@/app/(app)/journals/actions");
    INV = await import("@/app/(app)/stock/actions");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    mockOrg.id = orgId;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    const start = new Date(Date.parse(`${today}T00:00:00Z`) - 20 * 86_400_000).toISOString().slice(0, 10);
    await db.update(schema.accountingSettings).set({ cutoverDate: start }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const me = (meId = (await db.insert(schema.users).values({ name: tag, email: `${tag}@example.test`, passwordHash: "x", role: "accountant" }).returning({ id: schema.users.id }))[0].id);
    await db.insert(schema.attendancePunches).values({ userId: me, day: today });
    cookieValue = await new SignJWT({ name: tag, email: `${tag}@example.test`, role: "sales", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(me)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
    item = (await (await import("@/app/(app)/items/actions")).saveItem({ name: `${tag} Cable`, trackStock: true })).id;
  });

  it("counts what the books already held, and only the difference goes to cost of goods sold", async () => {
    await J.postClosingStock({ date: today, value: 300 });
    const cogs0 = await balance("cogs");
    await INV.startStock({ date: today, lines: [{ itemId: item, qty: 10, unitCost: 50, serials: [] }] });
    expect(await balance("inventory")).toBe(500);
    expect(Math.round((await balance("cogs")) - cogs0)).toBe(-200);
  });

  it("undone and started with an empty shelf, Inventory goes to nothing", async () => {
    await INV.undoStockStart("wrong count");
    expect(await balance("inventory")).toBe(300);
    const r = await INV.startStock({ date: today, lines: [] });
    expect(r.number).toMatch(/^SA-/);
    expect(await balance("inventory")).toBe(0);
    await INV.undoStockStart("wrong again");
    expect(await balance("inventory")).toBe(300);
  });

  it("will not start before the last change to the value of the stock", async () => {
    const before = new Date(Date.parse(`${today}T00:00:00Z`) - 5 * 86_400_000).toISOString().slice(0, 10);
    await expect(INV.startStock({ date: before, lines: [] })).rejects.toThrow(/changed the value of your stock/);
  });

  it("refuses an opening balance for stock once the shelf was counted on a later day", async () => {
    await INV.startStock({ date: today, lines: [{ itemId: item, qty: 1, unitCost: 50, serials: [] }] });
    const { postOpeningTx } = await import("@/lib/import-center/agreement");
    const rows = [{ name: "Stock on hand", debit: 700, credit: 0, accountId: await acc("inventory") }];
    await expect(db.transaction((tx) => postOpeningTx(tx, orgId, meId, rows, { accept: true, stocked: true }))).rejects.toThrow(/Stock on hand.*stock was counted/);
  });

  it("leaves books the nightly checks agree with", async () => {
    await (await import("./helpers/books")).booksAgree(orgId);
  });
});
