import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { booksAgree } from "./helpers/books";
import { newContact } from "./helpers/contacts";
import { adminQuery, createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers({ host: "demo.test" }) }));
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

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("merging two records of one company (throwaway organisation)", () => {
  let C: typeof import("@/app/(app)/contacts/actions");
  let I: typeof import("@/app/(app)/invoices/actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let P: typeof import("@/app/(app)/crm/actions");
  let D: typeof import("@/app/(app)/drafts/actions");
  let M: typeof import("@/lib/contacts/merge");
  const tag = "ZZMG" + Date.now();
  const people: Record<string, number> = {};
  let orgId = 0, otherOrg = 0, keep = 0, gone = 0, today = "", draft = 0, inv = 0;

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: tag + "-" + who + "@example.test", role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const invoice = async (companyId: number, price: number) => (await I.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Work", qty: 1, unitPrice: price, taxCode: "SR", lineKind: "service" }] })).id;
  const bill = (supplierId: number, supplierRef: string, total: number) => B.createBill({ supplierId, supplierRef, billDate: today, termsDays: 0, category: "rent", lines: [{ description: "Rent", qty: 1, unitCost: total, taxCode: "SR" }] });
  const contact = async (id: number) => (await import("@/lib/contacts/data")).getContact(id);
  const party = async () => (await adminQuery<{ p: number; n: string }>("SELECT party_id AS p, sum(debit - credit)::float::text AS n FROM journal_lines WHERE organization_id = $1 AND party_type = 'customer' GROUP BY 1 ORDER BY 1", [orgId])).map((r) => [r.p, Number(r.n)]);

  beforeAll(async () => {
    const { db, schema } = await import("@/db");
    C = await import("@/app/(app)/contacts/actions");
    I = await import("@/app/(app)/invoices/actions");
    B = await import("@/app/(app)/bills/actions");
    P = await import("@/app/(app)/crm/actions");
    D = await import("@/app/(app)/drafts/actions");
    M = await import("@/lib/contacts/merge");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    otherOrg = (await createTestOrg({ name: tag + "B" }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    for (const role of ["owner", "accountant", "sales"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: tag + "-" + role + "@example.test", passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await adminQuery("UPDATE accounting_settings SET cutover_date = $2 WHERE organization_id = $1", [orgId, today.slice(0, 8) + "01"]);
    await as("owner");
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" });
    keep = await newContact({ name: tag + " Al Noor Trading", country: "AE", phone: "04 111 2222", notes: "Pays on Sunday" }, "customer");
    gone = await newContact({ name: tag + " Al Noor Trading LLC", country: "AE", phone: "04 333 4444", email: "accounts@alnoor.test", taxNumber: "100200300400503", street: "Office 5", city: "Dubai", notes: "Ask for Huda" }, "customer");
  });
  afterAll(() => {
    mockOrg.id = 0;
  });

  it("knows every column that points at a contact or a person", async () => {
    const r = await adminQuery<{ t: string; c: string; to: string }>(
      "SELECT k.conrelid::regclass::text AS t, a.attname AS c, k.confrelid::regclass::text AS to FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey) AND a.attname <> 'organization_id' WHERE k.contype = 'f' AND k.confrelid IN ('contacts'::regclass, 'contact_people'::regclass)",
    );
    const own = M.CONTACT_OWN as readonly string[];
    expect(r.filter((x) => x.to === "contacts" && !own.includes(x.t)).map((x) => x.t + "." + x.c).sort()).toEqual(M.CONTACT_COLUMNS.map((x) => x.join(".")).sort());
    expect(r.filter((x) => x.to === "contacts" && own.includes(x.t)).map((x) => x.t).sort()).toEqual([...own].sort());
    expect(r.filter((x) => x.to === "contact_people").map((x) => x.t).sort()).toEqual([...M.PERSON_TABLES].sort());
  });

  it("shows what would move before anything does", async () => {
    inv = await invoice(gone, 1000);
    await I.recordPayment(inv, { paidOn: today, amount: 50, method: "cash" });
    await invoice(keep, 200);
    await bill(gone, "S-1", 100);
    await P.addPerson(gone, { name: "Huda", email: "huda@alnoor.test" } as never);
    await P.addPerson(keep, { name: "Huda", email: "huda@alnoor.test" } as never);
    await P.addPerson(gone, { name: "Omar" } as never);
    draft = (await D.saveDraft({ id: null, kind: "invoice", label: "x", total: 1, values: { company: { id: gone, name: "old" }, note: "n" } }))!.id;
    await adminQuery("INSERT INTO tasks (organization_id, title, created_by, assigned_to, related_type, related_id) VALUES ($1, 'Call them', $2, $2, 'company', $3)", [orgId, people.owner, gone]);
    expect((await C.likelyDoubles(keep)).map((s) => s.id)).toEqual([gone]);
    const p = await C.planMerge(keep, gone);
    expect(p.problem).toBeNull();
    expect(p.moves).toEqual(["1 invoice", "1 payment received", "1 bill or expense", "2 people"]);
    expect(p.taken).toEqual(["Email", "Address", "Tax number"]);
    expect(p.differ.map((d) => d.label)).toEqual(["Name", "Phone"]);
    expect(await contact(gone)).not.toBeNull();
  });

  it("only for people who may delete customers and see all of them, inside their own company", async () => {
    await as("sales");
    await expect(C.mergeContact(keep, gone)).rejects.toThrow();
    await as("owner");
    await expect(C.mergeContact(keep, keep)).rejects.toThrow(/same one/);
    mockOrg.id = otherOrg;
    const far = await (async () => {
      const { runAsOrg, db, schema } = await import("@/db");
      return runAsOrg(otherOrg, async () => (await db.insert(schema.contacts).values({ name: "Far away", nameNorm: "far away", country: "AE" }).returning({ id: schema.contacts.id }))[0].id);
    })();
    mockOrg.id = orgId;
    await expect(C.mergeContact(keep, far)).rejects.toThrow();
    expect((await adminQuery("SELECT 1 FROM contacts WHERE id = $1", [far])).length).toBe(1);
  });

  it("refuses two tax numbers, and the same supplier invoice on both", async () => {
    const other = await newContact({ name: tag + " Somebody else", country: "AE", taxNumber: "100999888777003" }, "supplier");
    expect((await C.planMerge(gone, other)).problem).toMatch(/two different tax numbers/);
    await expect(C.mergeContact(gone, other)).rejects.toThrow(/two companies/);
    const twin = await newContact({ name: tag + " Twin", country: "AE" }, "supplier");
    await bill(twin, "S-1", 100);
    await expect(C.mergeContact(gone, twin)).rejects.toThrow(/S-1 is entered twice/);
  });

  it("a posted line still cannot change outside a merge", async () => {
    await expect(adminQuery("UPDATE journal_lines SET party_id = $2 WHERE organization_id = $1 AND party_id = $3", [orgId, keep, gone])).rejects.toThrow(/cannot be changed/);
  });

  it("moves everything, keeps the books, and leaves one record", async () => {
    const before = await party();
    expect(before).toEqual([[keep, 210], [gone, 1000]]);
    const doc = async () => (await adminQuery<{ n: string }>("SELECT row_to_json(i)::jsonb - 'company_id' - 'updated_at' AS n FROM invoices i WHERE id = $1", [inv]))[0].n;
    const paper = await doc();
    await C.mergeContact(keep, gone);
    expect(await party()).toEqual([[keep, 1210]]);
    expect(await doc()).toEqual(paper);
    expect(await contact(gone)).toBeNull();
    const c = (await contact(keep))!;
    expect(c).toMatchObject({ name: tag + " Al Noor Trading", phone: "04 111 2222", email: "accounts@alnoor.test", taxNumber: "100200300400503", street: "Office 5", notes: "Pays on Sunday\n\nAsk for Huda" });
    expect([!!c.customer, !!c.supplier]).toEqual([true, true]);
    expect((await (await import("@/lib/contacts/data")).contactPosition(keep))).toMatchObject({ theyOwe: 1210, weOwe: 105 });
    expect((await adminQuery<{ name: string }>("SELECT name FROM contact_people WHERE company_id = $1 ORDER BY name", [keep])).map((r) => r.name)).toEqual(["Huda", "Omar"]);
    expect((await adminQuery<{ d: unknown }>("SELECT data -> 'values' AS d FROM doc_drafts WHERE id = $1", [draft]))[0].d).toEqual({ company: { id: keep, name: tag + " Al Noor Trading" }, note: "n" });
    expect((await adminQuery<{ r: number }>("SELECT related_id AS r FROM tasks WHERE organization_id = $1 AND title = 'Call them'", [orgId]))[0].r).toBe(keep);
    const [note] = await adminQuery<{ body: string }>("SELECT body FROM activities WHERE company_id = $1 AND body LIKE '%merged into%'", [keep]);
    expect(note.body).toContain("Phone there: 04 333 4444");
    // nothing that can be empty-handed later: no line anywhere still names the old record
    expect(await adminQuery("SELECT 1 FROM journal_lines WHERE organization_id = $1 AND party_id = $2 AND party_type IS NOT NULL", [orgId, gone])).toEqual([]);
    await booksAgree(orgId);
  });

  it("an old link finds its way, also after a second merge", async () => {
    expect(await M.mergedInto(gone)).toBe(keep);
    expect(await M.mergedInto(keep)).toBeNull();
    const last = await newContact({ name: tag + " Al Noor", country: "AE" }, "customer");
    await C.mergeContact(last, keep);
    expect(await M.mergedInto(gone)).toBe(last);
    expect((await contact(last))!.taxNumber).toBe("100200300400503");
    mockOrg.id = otherOrg;
    expect(await M.mergedInto(gone)).toBeNull();
    mockOrg.id = orgId;
    await booksAgree(orgId);
  });

  it("owners of both look after the one, and what does not fit the country goes into the note", async () => {
    const { db, schema } = await import("@/db");
    const { saveOwners } = await import("@/lib/contacts/save");
    const a = await newContact({ name: tag + " Muscat One", country: "AE", street: "Here", city: "Dubai" }, "customer");
    const b = await newContact({ name: tag + " Muscat Two", country: "OM", taxNumber: "OM1100045612", street: "There", city: "Muscat" }, "supplier");
    await db.transaction((tx) => saveOwners(tx, a, [people.owner]));
    await db.transaction((tx) => saveOwners(tx, b, [people.sales, people.owner]));
    const p = await C.planMerge(a, b);
    expect(p.differ.map((d) => d.label)).toEqual(["Name", "Address", "Country", "Tax number"]);
    await C.mergeContact(a, b);
    const O = schema.companyOwners;
    const rows = await db.select({ id: O.userId, at: O.position }).from(O).where((await import("drizzle-orm")).eq(O.companyId, a));
    expect(rows.sort((x, y) => x.at - y.at).map((r) => r.id)).toEqual([people.owner, people.sales]);
    expect(await contact(a)).toMatchObject({ country: "AE", taxNumber: "", ownerId: people.owner });
    const [note] = await adminQuery<{ body: string }>("SELECT body FROM activities WHERE company_id = $1", [a]);
    expect(note.body).toContain("Tax number there: OM1100045612");
  });
});
