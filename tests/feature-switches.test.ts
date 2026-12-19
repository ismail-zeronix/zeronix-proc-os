import { newContact } from "./helpers/contacts";
import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestOrg, setTestAccess } from "./helpers/orgs";
import { FEATURES } from "@/modules";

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
// every query of the test runs in the throwaway organisation once it exists (runAsOrg still wins, as in the app)
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;
const ALL = FEATURES.map((f) => f.key as string);

/** A feature switched off must leave no trace in the other apps' server actions either (screens are checked by hand). */
describe.skipIf(!live)("switched-off features in the other apps (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/invoices/actions");
  let P: typeof import("@/app/(app)/bills/actions");
  let Q: typeof import("@/app/(app)/quotes/actions");
  let S: typeof import("@/app/(app)/crm/actions");
  let O: typeof import("@/app/(app)/orders/actions");
  let orgId = 0, admin = 0, companyId = 0, supplierId = 0;
  const tag = `ZZSW${Date.now()}`;
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
  const without = (...off: string[]) => setTestAccess(orgId, { features: ALL.filter((k) => !off.includes(k)) });
  const tasksFor = async (number: string) => (await db.select({ id: schema.tasks.id }).from(schema.tasks).where(D.eq(schema.tasks.title, `Collect payment: ${number}`))).length;
  const invoice = () => A.createInvoice({ companyId, issueDate: today, termsDays: 30, customerAddress: "Muscat", vatPct: 5, lines: [{ description: "Cement", qty: 10, unitPrice: 20, lineKind: "product", taxCode: "SR" }] });
  const quote = (dealId: number | null) => ({ companyId, dealId, ownerId: admin, validUntil: later, termsDays: 30, vatPct: 5, lines: [{ description: "Tiles", qty: 5, unitPriceAed: 40, costAed: 30 }] });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/invoices/actions");
    P = await import("@/app/(app)/bills/actions");
    Q = await import("@/app/(app)/quotes/actions");
    S = await import("@/app/(app)/crm/actions");
    O = await import("@/app/(app)/orders/actions");
    const L = await import("@/lib/ledger/setup");
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await L.ledgerReady(orgId);
    mockOrg.id = orgId;
    admin = (await db.insert(schema.users).values({ name: tag, email: `${tag}@example.test`, passwordHash: "x", role: "admin" }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: admin, day: today });
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
    cookieValue = await new SignJWT({ name: tag, email: `${tag}@example.test`, role: "admin" }).setProtectedHeader({ alg: "HS256" }).setSubject(String(admin)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
    companyId = await newContact({ name: `${tag} Customer`, street: "Muscat" }, "customer");
    supplierId = await newContact({ name: `${tag} Supplier` }, "supplier");
  });

  afterAll(() => {
    mockOrg.id = 0;
  });

  it("makes a collect-payment task for a new invoice only while Tasks is on", async () => {
    await without();
    const a = await invoice();
    expect(await tasksFor(a.number)).toBe(1);
    await without("tasks");
    const b = await invoice();
    expect(await tasksFor(b.number)).toBe(0);
    await without();
  });

  it("offers no deals on a quote and refuses a new deal link while CRM is off; a quote keeps the deal it had", async () => {
    await without();
    const { id: dealId } = await S.createDeal({ companyId, companyName: "", contactName: "Salim", requirement: "tiles" });
    const q = await Q.saveQuote(null, quote(dealId));
    expect((await Q.customerChoices(companyId)).deals.map((d) => d.id)).toContain(dealId);
    await without("crm");
    expect((await Q.customerChoices(companyId)).deals).toEqual([]);
    await expect(Q.saveQuote(null, quote(dealId))).rejects.toThrow(/CRM is off/);
    await expect(Q.saveQuote(q.id, { ...quote(dealId), notes: "still fine" })).resolves.toMatchObject({ id: q.id });
    await expect(Q.saveQuote(null, quote(null))).resolves.toMatchObject({ number: expect.stringMatching(/^QT-/) });
    await without();
  });

  it("refuses to link a bill to a sales order while Sales orders is off", async () => {
    await without();
    const q = await Q.saveQuote(null, quote(null));
    const o = await O.convertQuoteToOrder(q.id, { termsDays: 30 });
    const bill = (supplierRef: string) => ({ supplierId, supplierRef, billDate: today, termsDays: 30, category: "cogs", orderId: o.id, lines: [{ description: "Tiles", qty: 5, unitCost: 30 }], vatPct: 5 });
    await without("orders");
    await expect(P.createBill(bill("T-1"))).rejects.toThrow(/Sales orders is off/);
    await without();
    await expect(P.createBill(bill("T-2"))).resolves.toMatchObject({ number: expect.stringMatching(/^BL-/) });
  });
});
