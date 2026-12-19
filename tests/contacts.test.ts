import "dotenv/config";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addressLine, addressText, hasAddress } from "@/lib/contacts/address";
import { countryName, termsOf } from "@/lib/contacts/country";
import { cleanTaxNumber, normName, phoneTail } from "@/lib/contacts/match";
import { partyOf } from "@/lib/contacts/party";
import { adminQuery, createTestOrg } from "./helpers/orgs";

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
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []));

describe("contact rules (no database)", () => {
  it("only lib/contacts/save.ts writes contacts and their two roles", () => {
    const write = /\.(insert|update|delete)\(schema\.(contacts|contactCustomers|contactSuppliers)\)|(INSERT INTO|UPDATE|DELETE FROM)\s+"?(contacts|contact_customers|contact_suppliers)\b/;
    const writers = files("src").filter((f) => write.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/"));
    expect(writers).toEqual(["src/lib/contacts/save.ts"]);
  });

  it("tells the same company from another", () => {
    expect(normName("Al Noor Trading L.L.C.")).toBe(normName("AL NOOR  trading llc"));
    expect(cleanTaxNumber("100-2003 0040-0500")).toBe("100200300400500");
    expect(cleanTaxNumber("om1100045612")).toBe("OM1100045612");
    expect(phoneTail("+971 50 123 4567")).toBe(phoneTail("050-1234567"));
    expect(phoneTail("123")).toBe("");
  });

  it("uses the words and tax number rules of the contact's own country, not ours", () => {
    expect(termsOf("AE").taxId).toBe("TRN");
    expect(termsOf("OM").taxId).toBe("VATIN");
    expect(termsOf("OM").region).toBe("Governorate");
    expect(termsOf("AE").taxIdProblem("12345")).toMatch(/15 digits/);
    expect(termsOf("OM").taxIdProblem("OM1100045612")).toBeNull();
    expect(termsOf("OM").taxIdProblem("100200300400500")).toBeTruthy();
    // a country whose rules are not built in takes any number
    expect(termsOf("DE")).toMatchObject({ taxId: "Tax number", regions: null });
    expect(termsOf("DE").taxIdProblem("DE811128135")).toBeNull();
    expect(countryName("SA")).toBe("Saudi Arabia");
  });

  it("writes an address once, without repeating the city in the region", () => {
    const a = { street: "Office 204, Sample Tower", area: "Business Bay", city: "Dubai", region: "Dubai", postcode: "12345", country: "AE" };
    expect(hasAddress({ ...a, street: "", area: "", city: "", region: "" })).toBe(false);
    const text = addressText(a);
    expect(text.match(/Dubai/g)).toHaveLength(1);
    expect(text.split("\n")[0]).toBe("Office 204, Sample Tower");
    expect(addressLine(a)).not.toContain("\n");
    expect(partyOf({ ...a, name: "X", nameAr: "س", paperLang: "", taxNumber: "1" })).toEqual({ name: "X", nameAr: "س", paperLang: "", address: text, trn: "1", country: "AE" });
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("one record per contact (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let C: typeof import("@/app/(app)/contacts/actions");
  let A: typeof import("@/app/(app)/invoices/actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let CD: typeof import("@/lib/contacts/data");
  let orgId = 0;
  const who = { owner: 0, accountant: 0, sara: 0, omar: 0 };
  const tag = `ZZCON${Date.now()}`;
  const today = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);

  const as = async (k: keyof typeof who, role: "admin" | "sales" | "accountant") => {
    cookieValue = await new SignJWT({ name: k, email: `${tag}-${k}@example.test`, role }).setProtectedHeader({ alg: "HS256" }).setSubject(String(who[k])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const saved = (r: Awaited<ReturnType<typeof C.saveContact>>) => {
    if (!("saved" in r)) throw new Error(`asked: ${JSON.stringify(r.similar)}`);
    return r.saved.id;
  };
  const roles = async (id: number) => {
    const c = await CD.getContact(id);
    return { customer: !!c?.customer, supplier: !!c?.supplier };
  };
  const bill = (supplierId: number, unitCost = 100) =>
    B.createBill({ supplierId, supplierRef: `${tag}-${Math.random().toString(36).slice(2, 8)}`, billDate: today, termsDays: 30, category: "cogs", lines: [{ description: "Goods", qty: 1, unitCost, taxCode: "ZR" }] });
  const invoice = (companyId: number, unitPrice = 100) => A.createInvoice({ companyId, issueDate: today, termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Work", qty: 1, unitPrice, lineKind: "service", taxCode: "ZR" }] });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    C = await import("@/app/(app)/contacts/actions");
    A = await import("@/app/(app)/invoices/actions");
    B = await import("@/app/(app)/bills/actions");
    CD = await import("@/lib/contacts/data");
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    // the books are on from the start of the year
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [orgId, `${today.slice(0, 4)}-01-01`]);
    const mk = async (k: keyof typeof who, role: "admin" | "sales" | "accountant", dataScope: "own" | "all") => {
      who[k] = (await db.insert(schema.users).values({ name: k, email: `${tag}-${k}@example.test`, passwordHash: "x", role, dataScope }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: who[k], day: today });
    };
    await mk("owner", "admin", "all");
    await mk("accountant", "accountant", "all");
    await mk("sara", "sales", "own");
    await mk("omar", "sales", "own");
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
  });

  afterAll(() => {
    mockOrg.id = 0;
  });

  it("asks about one that looks the same, and adds it anyway when told to", async () => {
    await as("accountant", "accountant");
    const first = saved(await C.saveContact({ contact: { name: "Al Noor Trading LLC", taxNumber: "100-2003-0040-0500", phone: "+971 50 123 4567" }, customer: {} }));
    const by = async (contact: Parameters<typeof C.saveContact>[0]["contact"]) => {
      const r = await C.saveContact({ contact, supplier: {} });
      return "similar" in r ? r.similar.map((s) => [s.id, s.why]) : "saved";
    };
    expect(await by({ name: "AL NOOR trading L.L.C" })).toEqual([[first, "Same name"]]);
    expect(await by({ name: "Quite Another Name", taxNumber: "100200300400500" })).toEqual([[first, "Same tax number"]]);
    expect(await by({ name: "Quite Another Name", phone: "0501234567" })).toEqual([[first, "Same phone"]]);
    const second = saved(await C.saveContact({ contact: { name: "Al Noor Trading LLC" }, supplier: {}, anyway: true }));
    expect(second).not.toBe(first);
    // an ordinary edit of one of the two does not ask again
    expect("saved" in (await C.saveContact({ id: second, contact: { name: "Al Noor Trading LLC", city: "Dubai" } }))).toBe(true);
  });

  it("makes the same contact a supplier too, and shows both balances without setting them off", async () => {
    await as("accountant", "accountant");
    const id = saved(await C.saveContact({ contact: { name: "Both Ways", street: "Dubai" }, customer: { termsDays: 30, creditLimit: 5000 } }));
    expect(await roles(id)).toEqual({ customer: true, supplier: false });
    await C.takeContact(id, "supplier");
    expect(await roles(id)).toEqual({ customer: true, supplier: true });
    await invoice(id, 1000);
    await bill(id, 400);
    expect(await CD.contactPosition(id)).toMatchObject({ theyOwe: 1000, weOwe: 400 });
    const v = { id: who.accountant, seesAll: true };
    const list = await CD.listAllContacts(v, { sales: true, suppliers: true }, { view: "both", sort: "name", dir: "asc", page: 1, size: 50 });
    expect(list.rows.map((c) => c.id)).toEqual([id]);
    expect(list.rows[0]).toMatchObject({ theyOwe: 1000, weOwe: 400, isCustomer: true, isSupplier: true, mine: true });
    // in the ledger the two stay apart: receivable 1000, payable 400
    const r = await db.execute<{ type: string; n: number }>(D.sql`SELECT l.party_type AS type, sum(l.debit - l.credit)::float AS n FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.party_id = ${id} AND a.system_key IN ('ar', 'ap') GROUP BY 1 ORDER BY 1`);
    expect(r.rows).toEqual([{ type: "customer", n: 1000 }, { type: "supplier", n: -400 }]);
    // and neither role can be taken away while its documents are there
    await expect(C.saveContact({ id, contact: { name: "Both Ways" }, customer: null })).rejects.toThrow(/stay a customer/);
    await expect(C.saveContact({ id, contact: { name: "Both Ways" }, supplier: null })).rejects.toThrow(/stay a supplier/);
  });

  it("makes a prospect a customer with the first invoice, and a supplier with the first bill", async () => {
    await as("accountant", "accountant");
    const id = saved(await C.saveContact({ contact: { name: "Prospect", street: "Dubai" } }));
    expect(await roles(id)).toEqual({ customer: false, supplier: false });
    await invoice(id);
    expect(await roles(id)).toEqual({ customer: true, supplier: false });
    await bill(id);
    expect(await roles(id)).toEqual({ customer: true, supplier: true });
  });

  it("changes only what it is given, and keeps a role nobody mentioned", async () => {
    await as("accountant", "accountant");
    const name = "Partial";
    const id = saved(await C.saveContact({ contact: { name, phone: "04 111 2222", notes: "Ask for Huda" }, customer: { termsDays: 45, creditLimit: 900 }, supplier: { bankName: "ENBD", iban: "AE07" } }));
    await C.saveContact({ id, contact: { name, city: "Ajman" } });
    expect(await CD.getContact(id)).toMatchObject({ phone: "04 111 2222", notes: "Ask for Huda", city: "Ajman", customer: { termsDays: 45, creditLimit: 900 }, supplier: { bankName: "ENBD", iban: "AE07" } });
    await C.saveContact({ id, contact: { name }, customer: null, supplier: null });
    expect(await roles(id)).toEqual({ customer: false, supplier: false });
  });

  it("writes a change of bank details in the log with the old and the new account", async () => {
    await as("accountant", "accountant");
    const id = saved(await C.saveContact({ contact: { name: "Bank" }, supplier: { bankName: "ENBD", iban: "AE111" } }));
    await C.saveContact({ id, contact: { name: "Bank" }, supplier: { bankName: "ENBD", iban: "AE999" } });
    const rows = await db.select().from(schema.auditLog).where(D.and(D.eq(schema.auditLog.entityId, id), D.eq(schema.auditLog.action, "contact.bank")));
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(who.accountant);
    expect(JSON.stringify(rows[0])).toContain("AE111");
    expect(JSON.stringify(rows[0])).toContain("AE999");
  });

  it("checks a tax number by the contact's country, and leaves an old wrong one alone until it is touched", async () => {
    await as("accountant", "accountant");
    await expect(C.saveContact({ contact: { name: "Bad", taxNumber: "123" }, customer: {} })).rejects.toThrow(/15 digits/);
    const om = saved(await C.saveContact({ contact: { name: "Omani", country: "OM", taxNumber: "OM1100099999" }, customer: {} }));
    expect(await CD.getContact(om)).toMatchObject({ country: "OM", taxNumber: "OM1100099999" });
    await expect(C.saveContact({ id: om, contact: { name: "Omani", country: "AE" } })).rejects.toThrow(/15 digits/);
    const [old] = await adminQuery<{ id: number }>("INSERT INTO contacts (organization_id, name, name_norm, country, tax_number) VALUES ($1, $2, $3, 'AE', '999') RETURNING id", [orgId, "Old", "old"]);
    await C.saveContact({ id: old.id, contact: { name: "Old", taxNumber: "999", phone: "04 333 4444" } });
    expect(await CD.getContact(old.id)).toMatchObject({ phone: "04 333 4444", taxNumber: "999" });
  });

  it("keeps a salesperson's customers theirs, and shows the buyer only the supplier side", async () => {
    await as("sara", "sales");
    const hers = saved(await C.saveContact({ contact: { name: "Saras Own" }, customer: {} }));
    const omar = { id: who.omar, seesAll: false };
    const sara = { id: who.sara, seesAll: false };
    expect((await CD.pickContacts(sara, { sales: true, suppliers: false }, "customer", "Saras")).map((c) => c.id)).toEqual([hers]);
    expect(await CD.pickContacts(omar, { sales: true, suppliers: false }, "customer", "Saras")).toEqual([]);
    await as("omar", "sales");
    // he is told somebody has it, and who, but may not open or change it
    expect(await C.saveContact({ contact: { name: "Saras Own" }, customer: {} })).toMatchObject({ similar: [{ id: hers, mine: false, owner: "sara" }] });
    await expect(C.saveContact({ id: hers, contact: { name: "Mine now" } })).rejects.toThrow(/not assigned to you/);
    await expect(C.contactForm(hers)).rejects.toThrow(/not assigned to you/);
    await expect(C.takeContact(hers, "customer")).rejects.toThrow(/not assigned to you/);
    // a sales role has no say over suppliers
    await expect(C.saveContact({ contact: { name: "Vendor" }, supplier: {} })).rejects.toThrow(/may not add suppliers/);
    // somebody who may see suppliers, but only their own customers, sees what a shared contact is owed and not what it owes
    await as("accountant", "accountant");
    await C.takeContact(hers, "supplier");
    const row = (await CD.listAllContacts(omar, { sales: true, suppliers: true }, { q: "Saras Own", view: "all", sort: "name", dir: "asc", page: 1, size: 50 })).rows[0];
    expect(row).toMatchObject({ id: hers, mine: false, isSupplier: true });
  });

  it("keeps a contact that is only a supplier from a role without the right to suppliers", async () => {
    await as("accountant", "accountant");
    const vendor = saved(await C.saveContact({ contact: { name: "Only A Vendor" }, supplier: { iban: "AE55" } }));
    const keeper = { id: who.omar, seesAll: true };
    const find = (suppliers: boolean) => CD.pickContacts(keeper, { sales: true, suppliers }, "customer", "Only A Vendor");
    expect(await find(false)).toEqual([]);
    expect((await find(true)).map((c) => c.id)).toEqual([vendor]);
    const page = { q: "Only A Vendor", view: "all", sort: "name", dir: "asc", page: 1, size: 50 } as const;
    expect((await CD.listAllContacts(keeper, { sales: true, suppliers: false }, page)).rows).toEqual([]);
    // once they buy from us too, they are a customer like any other
    await C.takeContact(vendor, "customer");
    expect((await find(false)).map((c) => c.id)).toEqual([vendor]);
  });

  it("makes every list export, for somebody who sees everything and for somebody who sees their own", async () => {
    const X = await import("@/lib/list-exports");
    const all = (await db.execute<{ id: number }>(D.sql`SELECT id FROM contacts ORDER BY id LIMIT 20`)).rows.map((r) => r.id);
    for (const key of ["customers", "quotes", "orders", "invoices", "credit-notes", "debit-notes", "receipts", "suppliers", "bills", "vouchers", "journals"])
      for (const seesAll of [true, false]) expect(await X.listReport(key, all, { id: who.sara, seesAll }), key).toBeTruthy();
  });

  it("deletes a contact nobody did business with, and keeps one that is in the books", async () => {
    await as("accountant", "accountant");
    const free = saved(await C.saveContact({ contact: { name: "Nothing Yet" }, customer: {} }));
    const used = saved(await C.saveContact({ contact: { name: "Billed Us" }, supplier: {} }));
    await bill(used);
    await as("owner", "admin");
    const { deleteCompany, addPerson } = await import("@/app/(app)/crm/actions");
    await addPerson(free, { name: "Huda" });
    await deleteCompany(free);
    expect(await CD.getContact(free)).toBeNull();
    await expect(deleteCompany(used)).rejects.toThrow(/a bill on record/);
  });
});
