import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { countryName, termsOf } from "@/lib/contacts/country";
import { getContact, type Contact } from "@/lib/contacts/data";
import type { ContactFields } from "@/lib/contacts/fields";
import { cleanTaxNumber } from "@/lib/contacts/match";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { removeMerged, saveCustomer, saveOwners, saveSupplier, updateContact } from "./save";

/**
 * Two records of the same company made one: every paper, person, deal, note and ledger line of `gone` moves to `keep`,
 * and `gone` is removed. What is printed on issued papers stays as it was. tests/merge-contacts.test.ts fails when a
 * new table points at contacts and is not named here.
 */

/** Every column that points at a contact and simply moves. */
export const CONTACT_COLUMNS = [
  ["invoices", "company_id"],
  ["payments", "company_id"],
  ["quotes", "company_id"],
  ["sales_orders", "company_id"],
  ["deals", "company_id"],
  ["bills", "supplier_id"],
  ["supplier_payments", "supplier_id"],
  ["purchase_orders", "supplier_id"],
  ["contact_people", "company_id"],
  ["activities", "company_id"],
] as const;
/** Those with rules of their own: one row a contact. */
export const CONTACT_OWN = ["company_owners", "contact_customers", "contact_suppliers"] as const;

/** Papers and notes that name a person at a contact. */
export const PERSON_TABLES = ["activities", "deals", "quotes", "sales_orders"] as const;

/** What a person sees of a contact, in the order of the form. */
const FIELDS = {
  nameAr: "Arabic name",
  registrationNo: "Registration number",
  phone: "Phone",
  email: "Email",
  website: "Website",
  industry: "Industry",
  source: "Source",
  paperLang: "Language of papers",
} as const satisfies Partial<Record<keyof ContactFields, string>>;
const ADDRESS = ["street", "area", "city", "region", "postcode", "country"] as const;
const addressOf = (c: Contact) => ADDRESS.slice(0, 5).map((k) => c[k]).filter(Boolean).join(", ");
const PAPERS: Record<string, string> = { en: "English", both: "English and Arabic", ar: "Arabic" };

export interface MergePlan {
  keep: string;
  gone: string;
  /** "3 invoices", "1 deal": what moves. */
  moves: string[];
  /** Empty with the one that stays, so taken over from the other. */
  taken: string[];
  /** Different in both: the one that stays wins, the other is written into a note. */
  differ: { label: string; kept: string; dropped: string }[];
  /** Why it cannot be done as it is, or null. */
  problem: string | null;
}

const COUNTS: [string, string, string][] = [
  ["invoices", "1 invoice", "invoices"],
  ["payments", "1 payment received", "payments received"],
  ["quotes", "1 quote", "quotes"],
  ["sales_orders", "1 order", "orders"],
  ["deals", "1 deal", "deals"],
  ["bills", "1 bill or expense", "bills and expenses"],
  ["supplier_payments", "1 payment made", "payments made"],
  ["purchase_orders", "1 purchase order", "purchase orders"],
  ["contact_people", "1 person", "people"],
];

type Both = { keep: Contact; gone: Contact };

async function both(keepId: number, goneId: number): Promise<Both> {
  if (keepId === goneId) throw new UserError("Pick another contact: this is the same one.");
  const [keep, gone] = await Promise.all([getContact(keepId), getContact(goneId)]);
  if (!keep || !gone) throw new UserError("One of the two no longer exists. Open the list again.");
  return { keep, gone };
}

/** The fields the one that stays has not, and those that differ. */
function fieldsOf({ keep, gone }: Both) {
  const set: Partial<ContactFields> = {};
  const taken: string[] = [];
  const differ: MergePlan["differ"] = [];
  for (const [k, label] of Object.entries(FIELDS) as [keyof typeof FIELDS, string][]) {
    if (!gone[k] || gone[k] === keep[k]) continue;
    const say = (v: string) => (k === "paperLang" ? PAPERS[v] : v);
    if (keep[k]) differ.push({ label, kept: say(keep[k]), dropped: say(gone[k]) });
    else {
      (set as Record<string, string>)[k] = gone[k];
      taken.push(label);
    }
  }
  // an address is one thing: half of one and half of the other would be nobody's. Its country must also suit the tax number that stays
  const [a, b] = [addressOf(keep), addressOf(gone)];
  const abroad = keep.country !== gone.country;
  if (b && !a && !(abroad && keep.taxNumber)) {
    for (const k of ADDRESS) set[k] = gone[k];
    taken.push("Address");
  } else {
    if (b && a !== b) differ.push({ label: "Address", kept: a, dropped: b });
    if (abroad) differ.push({ label: "Country", kept: countryName(keep.country), dropped: countryName(gone.country) });
  }
  if (gone.taxNumber && !keep.taxNumber) {
    // one that does not fit the country would stop the next save of this contact: it is kept in the note instead
    if (termsOf(set.country ?? keep.country).taxIdProblem(gone.taxNumber)) differ.push({ label: "Tax number", kept: "", dropped: gone.taxNumber });
    else {
      set.taxNumber = gone.taxNumber;
      taken.push("Tax number");
    }
  }

  const role = <T extends object>(mine: T | null, theirs: T | null, names: Partial<Record<keyof T, string>>): Partial<T> | null => {
    if (!theirs) return null;
    const out: Partial<T> = {};
    for (const [k, label] of Object.entries(names) as [keyof T, string][]) {
      const [x, y] = [mine?.[k], theirs[k]];
      if (y == null || y === "" || x === y) continue;
      if (x == null || x === "") {
        out[k] = y;
        taken.push(label);
      } else differ.push({ label, kept: String(x), dropped: String(y) });
    }
    return out;
  };
  const customer = role(keep.customer, gone.customer, { termsDays: "Days they have to pay", creditLimit: "Credit limit" });
  const supplier = role(keep.supplier, gone.supplier, { termsDays: "Days we have to pay" });
  // the bank and the account number belong together
  const bank = (s: Contact["supplier"]) => [s?.bankName, s?.iban].filter(Boolean).join(", ");
  if (supplier && gone.supplier && bank(gone.supplier) && bank(gone.supplier) !== bank(keep.supplier)) {
    if (bank(keep.supplier)) differ.push({ label: "Bank account", kept: bank(keep.supplier), dropped: bank(gone.supplier) });
    else {
      Object.assign(supplier, { bankName: gone.supplier.bankName, iban: gone.supplier.iban });
      taken.push("Bank account");
    }
  }
  return { set, customer, supplier, taken, differ };
}

async function problemOf(on: Pick<Tx, "execute">, { keep, gone }: Both): Promise<string | null> {
  const [a, b] = [cleanTaxNumber(keep.taxNumber), cleanTaxNumber(gone.taxNumber)];
  if (a && b && a !== b) return `They have two different tax numbers (${a} and ${b}), so they are two companies. If one is a typing mistake, correct it first.`;
  // the same supplier invoice on both is the same bill entered twice
  const r = await on.execute<{ ref: string; one: string; two: string }>(sql`
    SELECT x.supplier_ref AS ref, x.number AS one, y.number AS two FROM bills x JOIN bills y ON y.supplier_ref = x.supplier_ref AND y.supplier_id = ${gone.id} AND y.status <> 'void'
    WHERE x.supplier_id = ${keep.id} AND x.status <> 'void' AND x.supplier_ref <> '' ORDER BY x.id LIMIT 1`);
  const d = r.rows[0];
  return d ? `Their invoice ${d.ref} is entered twice, as ${d.one} and ${d.two}. Cancel one of them first.` : null;
}

/** What a merge would do, shown before it is done. */
export async function mergePlan(keepId: number, goneId: number): Promise<MergePlan> {
  const two = await both(keepId, goneId);
  const n = await db.execute<Record<string, number>>(sql`SELECT ${sql.join(
    COUNTS.map(([t]) => sql`(SELECT count(*)::int FROM ${sql.identifier(t)} WHERE ${sql.identifier(CONTACT_COLUMNS.find((c) => c[0] === t)![1])} = ${goneId}) AS ${sql.identifier(t)}`),
    sql`, `,
  )}`);
  const { taken, differ } = fieldsOf(two);
  return {
    keep: two.keep.name,
    gone: two.gone.name,
    moves: COUNTS.flatMap(([t, one, many]) => (Number(n.rows[0][t]) ? [Number(n.rows[0][t]) === 1 ? one : `${n.rows[0][t]} ${many}`] : [])),
    taken,
    differ: two.gone.name !== two.keep.name ? [{ label: "Name", kept: two.keep.name, dropped: two.gone.name }, ...differ] : differ,
    problem: await problemOf(db, two),
  };
}

export async function mergeContacts(tx: Tx, keepId: number, goneId: number, userId: number): Promise<void> {
  // held to the end, so nothing new can be made for either while it moves
  await tx.execute(sql`SELECT id FROM contacts WHERE id IN (${keepId}, ${goneId}) ORDER BY id FOR UPDATE`);
  const two = await both(keepId, goneId);
  const { keep, gone } = two;
  const problem = await problemOf(tx, two);
  if (problem) throw new UserError(problem);
  const f = fieldsOf(two);

  for (const [table, column] of CONTACT_COLUMNS) await tx.execute(sql`UPDATE ${sql.identifier(table)} SET ${sql.identifier(column)} = ${keepId} WHERE ${sql.identifier(column)} = ${goneId}`);
  await tx.execute(sql`SELECT set_config('app.contact_merge', ${`${goneId}:${keepId}`}, true)`);
  await tx.execute(sql`UPDATE journal_lines SET party_id = ${keepId} WHERE party_type IS NOT NULL AND party_id = ${goneId}`);
  await tx.execute(sql`SELECT set_config('app.contact_merge', '', true)`);

  // the same person on both records: once is enough
  const twice = sql`(
    SELECT id, first FROM (SELECT id, first_value(id) OVER (PARTITION BY lower(trim(name)), lower(trim(email)), phone, whatsapp, job_title, is_decision_maker ORDER BY id) AS first FROM contact_people WHERE company_id = ${keepId}) p WHERE id <> first
  )`;
  for (const t of PERSON_TABLES) await tx.execute(sql`UPDATE ${sql.identifier(t)} x SET person_id = t.first FROM ${twice} t WHERE x.person_id = t.id`);
  await tx.execute(sql`DELETE FROM contact_people WHERE id IN (SELECT id FROM ${twice} t)`);

  // whoever looked after either looks after the one; the main owner of the one that stays keeps the first place
  const O = schema.companyOwners;
  const owners = async (c: Contact) => {
    const rows = await tx.select({ id: O.userId }).from(O).where(eq(O.companyId, c.id)).orderBy(asc(O.position));
    return [...(c.ownerId ? [c.ownerId] : []), ...rows.map((r) => r.id)];
  };
  const mine = [...new Set(await owners(keep))];
  const all = [...new Set([...mine, ...(await owners(gone))])];
  if (all.length > mine.length) await saveOwners(tx, keepId, all);

  // links that are kept by type and number
  for (const t of ["tasks", "files"]) await tx.execute(sql`UPDATE ${sql.identifier(t)} SET related_id = ${keepId} WHERE related_type = 'company' AND related_id = ${goneId}`);
  for (const k of ["company", "supplier"])
    await tx.execute(sql`UPDATE doc_drafts SET data = jsonb_set(jsonb_set(data, ${`{values,${k},id}`}::text[], to_jsonb(${keepId}::int)), ${`{values,${k},name}`}::text[], to_jsonb(${keep.name}::text)) WHERE data #>> ${`{values,${k},id}`}::text[] = ${String(goneId)}`);

  if (Object.keys(f.set).length || gone.notes)
    await updateContact(tx, keepId, { ...f.set, ...(gone.notes && gone.notes !== keep.notes ? { notes: [keep.notes, gone.notes].filter(Boolean).join("\n\n").slice(0, 4000) } : {}) });
  if (f.customer) await saveCustomer(tx, keepId, f.customer);
  if (f.supplier) await saveSupplier(tx, keepId, f.supplier);
  await tx.insert(schema.activities).values({
    type: "note",
    companyId: keepId,
    userId,
    body: [`${gone.name} was merged into this contact.`, ...f.differ.map((d) => `${d.label} there: ${d.dropped}`)].join("\n"),
  });
  await audit(tx, { userId, action: "contact.merge", entity: "company", entityId: goneId, summary: `${gone.name} merged into ${keep.name}`, before: gone, after: { into: keepId, name: keep.name } });
  await removeMerged(tx, goneId);
}

/** Where a contact that was merged away went, so an old link still opens the right page. */
export async function mergedInto(id: number): Promise<number | null> {
  const a = schema.auditLog;
  let at = id;
  // merged again later: follow it, a few steps at most
  for (let i = 0; i < 5; i++) {
    const [r] = await db.select({ after: a.after }).from(a).where(sql`${a.action} = 'contact.merge' AND ${eq(a.entityId, at)}`).limit(1);
    const into = Number((r?.after as { into?: number } | null)?.into);
    if (!into) break;
    at = into;
  }
  return at === id ? null : at;
}
