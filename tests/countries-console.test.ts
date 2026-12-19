import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const live = !!process.env.DATABASE_URL;

/** Console › Countries: where companies can be made, which accountant checked the tax, and the currency on documents. */
describe.skipIf(!live)("countries in the console (needs the dev database)", () => {
  const tag = `ZZCTY${Date.now()}`;
  let H: typeof import("./helpers/orgs");
  let P: typeof import("@/platform/countries");
  let admin: { id: number; name: string; email: string; sv: number };
  const last = async () => (await H.adminQuery<{ summary: string }>("SELECT summary FROM platform_audit_log WHERE action = 'country.save' ORDER BY id DESC LIMIT 1"))[0]?.summary;

  beforeAll(async () => {
    H = await import("./helpers/orgs");
    P = await import("@/platform/countries");
    const email = `${tag.toLowerCase()}@example.test`;
    const [{ id }] = await H.adminQuery<{ id: number }>("INSERT INTO platform_admins (name, email, password_hash, totp_secret) VALUES ('T', $1, 'x', 'x') RETURNING id", [email]);
    admin = { id, name: "T", email, sv: 1 };
  });
  afterAll(async () => {
    await H.adminQuery("DELETE FROM platform_countries");
    await H.closeAdmin();
  });

  it("offers every country until one is turned off, and never none", async () => {
    expect(await P.offeredCountries()).toEqual(["AE", "OM"]);
    await P.saveCountry(admin, { code: "OM", isOffered: false, checkedBy: "", checkedOn: null });
    expect(await P.offeredCountries()).toEqual(["AE"]);
    expect(await last()).toBe("Oman: not offered to new companies any more");
    await expect(P.saveCountry(admin, { code: "AE", isOffered: false, checkedBy: "", checkedOn: null })).rejects.toThrow(/At least one/);
    const { createTenant } = await import("@/platform/tenants");
    const company = (country: "AE" | "OM") => createTenant(admin, { name: `${tag} ${country}`, country, adminName: "Salim", adminEmail: `${tag.toLowerCase()}-${country}@example.test` });
    await expect(company("OM")).rejects.toThrow(/Oman is not offered now/);
    expect((await company("AE")).id).toBeGreaterThan(0);
    await P.saveCountry(admin, { code: "OM", isOffered: true, checkedBy: "", checkedOn: null });
    expect((await company("OM")).id).toBeGreaterThan(0);
  });

  it("keeps who checked the tax rules and when; the app may read it, not change it", async () => {
    const { countryChecked } = await import("@/lib/countries/checked");
    await expect(P.saveCountry(admin, { code: "AE", isOffered: true, checkedBy: "A. Auditor", checkedOn: null })).rejects.toThrow(/both/);
    await expect(P.saveCountry(admin, { code: "AE", isOffered: true, checkedBy: "A. Auditor", checkedOn: "2099-01-01" })).rejects.toThrow(/future/);
    expect(await countryChecked("AE")).toBe(false);
    await P.saveCountry(admin, { code: "AE", isOffered: true, checkedBy: "A. Auditor", checkedOn: "2026-12-01" });
    expect(await countryChecked("AE")).toBe(true);
    expect(await countryChecked("OM")).toBe(false);
    expect(await last()).toBe("United Arab Emirates: tax rules checked by A. Auditor on 2026-12-01");
    const { db, schema } = await import("@/db");
    await expect(db.update(schema.platformCountries).set({ isOffered: false })).rejects.toThrow();
  });

  it("gives each document its company's currency", async () => {
    const { withOrg } = await import("@/lib/org");
    const { schema } = await import("@/db");
    for (const [country, code] of [["AE", "AED"], ["OM", "OMR"]] as const) {
      const [{ id }] = await H.createTestOrg({ name: `${tag} ${code}`, country });
      await H.adminQuery("UPDATE organizations SET base_currency = $2 WHERE id = $1", [id, code]);
      const made = await withOrg(id, async (tx) => {
        const [u] = await tx.insert(schema.users).values({ organizationId: id, name: "U", email: `${tag.toLowerCase()}-${code}@example.test`, passwordHash: "x", role: "owner" }).returning({ id: schema.users.id });
        const [s] = await tx.insert(schema.contacts).values({ organizationId: id, name: "S", nameNorm: "S".toLowerCase() }).returning({ id: schema.contacts.id });
        return (await tx.insert(schema.bills).values({ organizationId: id, number: "B-1", supplierId: s.id, billDate: "2026-12-01", dueDate: "2026-12-01", category: "cogs", subtotal: 1, vatAmount: 0, total: 1, createdBy: u.id }).returning({ currency: schema.bills.currency }))[0];
      });
      expect(made.currency).toBe(code);
    }
    // every kind of document has the rule
    const on = await H.adminQuery<{ t: string }>("SELECT tgrelid::regclass::text AS t FROM pg_trigger WHERE tgname = 'doc_currency' ORDER BY 1");
    expect(on.map((x) => x.t)).toEqual(["advance_refunds", "bank_moves", "bills", "cheques", "credit_notes", "debit_notes", "invoices", "payments", "purchase_orders", "quotes", "sales_orders", "supplier_payments"]);
  });
});
