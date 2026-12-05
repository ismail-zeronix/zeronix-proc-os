import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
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

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("customer and supplier phones (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let A: typeof import("@/app/(app)/accounts/actions");
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let PP: typeof import("@/lib/party-phone");
  const tag = `ZZPH${Date.now()}`;
  // numbers unique to this run, so a rerun never meets its own leftovers
  const base = 5_0000_0000 + (Date.now() % 9_000_000) * 10;
  const num = (i: number) => `05${String(base + i).slice(1)}`;
  const e164 = (i: number) => `+9715${String(base + i).slice(1)}`;

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    A = await import("@/app/(app)/accounts/actions");
    P = await import("@/app/(app)/accounts/purchase-actions");
    PP = await import("@/lib/party-phone");
    const S = await import("@/lib/ledger/setup");
    const orgId = (await db.insert(schema.organizations).values({ name: tag, emirate: "dubai" }).returning({ id: schema.organizations.id }))[0].id;
    await S.ledgerReady(orgId);
    mockOrg.id = orgId;
    const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
    const user = (await db.insert(schema.users).values({ name: tag, email: `${tag}@example.test`, passwordHash: "x", role: "sales", apps: ["accounts", "procurement"], isAccountant: true }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: user, day: today });
    cookieValue = await new SignJWT({ name: tag, email: `${tag}@example.test`, role: "sales" }).setProtectedHeader({ alg: "HS256" }).setSubject(String(user)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  });

  afterAll(() => {
    mockOrg.id = 0;
  });

  it("stores a customer's phone in one standard form and refuses a second customer with it, however it is typed", async () => {
    const c = await A.createCustomerFromAccounts({ name: `${tag} Alpha`, phone: num(1) });
    const [row] = await db.select().from(schema.companies).where((await import("drizzle-orm")).eq(schema.companies.id, c.id));
    expect(row.phoneE164).toBe(e164(1));
    expect(row.country).toBe("AE");
    await expect(A.createCustomerFromAccounts({ name: `${tag} Beta`, phone: e164(1).replace("+", "00") })).rejects.toThrow(/already belongs to customer/);
  });

  it("needs a phone, checks it for the country, and keeps a foreign customer outside the UAE", async () => {
    await expect(A.createCustomerFromAccounts({ name: `${tag} Gamma` })).rejects.toThrow(/Enter the phone/);
    await expect(A.createCustomerFromAccounts({ name: `${tag} Gamma`, phone: "050 12" })).rejects.toThrow(/Too short/);
    const c = await A.createCustomerFromAccounts({ name: `${tag} Gamma`, country: "SA", phone: "050 123 4567", emirate: "Dubai" });
    expect(c.emirate).toBe("Outside UAE");
    const [row] = await db.select().from(schema.companies).where((await import("drizzle-orm")).eq(schema.companies.id, c.id));
    expect(row.phoneE164).toBe("+966501234567");
  });

  it("lets a supplier share a customer's number, but not another supplier's; the supplier phone is required", async () => {
    await A.createCustomerFromAccounts({ name: `${tag} Delta`, phone: num(2) });
    const sid = await P.createSupplierFromAccounts({ name: `${tag} Delta Trading`, phone: num(2), supplies: "HP toner, Canon" });
    expect(sid).toBeGreaterThan(0);
    await expect(P.createSupplierFromAccounts({ name: `${tag} Epsilon`, phone: num(2) })).rejects.toThrow(/already belongs to supplier/);
    await expect(P.createSupplierFromAccounts({ name: `${tag} Epsilon` })).rejects.toThrow(/Enter the phone/);
    // saving the same supplier again with its own number is fine
    await P.saveSupplierFromAccounts(sid, { name: `${tag} Delta Trading`, phone: e164(2), supplies: "HP toner" });
    expect((await P.supplierForEdit(sid)).supplies).toBe("HP toner");
  });

  it("an automatic record keeps a taken or broken number without the unique key", async () => {
    expect((await PP.softPartyPhone("customer", num(1))).phoneE164).toBe("");
    expect(await PP.softPartyPhone("customer", "12ab")).toEqual({ phone: "12ab", phoneE164: "" });
    expect((await PP.softPartyPhone("customer", num(9))).phoneE164).toBe(e164(9));
  });
});
