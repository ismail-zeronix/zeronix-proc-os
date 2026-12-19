import "server-only";
import { eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { ownersJson, type Owner } from "@/lib/company-owners";
import { companyVisible, type Viewer } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";

/** One contact with what it is to us. Who may open it is asked by the page or action. */
export async function getContact(id: number) {
  const [r] = await db
    .select({
      contact: schema.contacts,
      // `since` first: Drizzle takes the first column for "nothing joined", and it is the one that is never empty
      customer: { since: schema.contactCustomers.since, termsDays: schema.contactCustomers.termsDays, creditLimit: schema.contactCustomers.creditLimit },
      supplier: { since: schema.contactSuppliers.since, termsDays: schema.contactSuppliers.termsDays, bankName: schema.contactSuppliers.bankName, iban: schema.contactSuppliers.iban },
    })
    .from(schema.contacts)
    .leftJoin(schema.contactCustomers, eq(schema.contactCustomers.contactId, schema.contacts.id))
    .leftJoin(schema.contactSuppliers, eq(schema.contactSuppliers.contactId, schema.contacts.id))
    .where(eq(schema.contacts.id, id));
  if (!r) return null;
  return { ...r.contact, customer: r.customer, supplier: r.supplier };
}
export type Contact = NonNullable<Awaited<ReturnType<typeof getContact>>>;

const isCustomer = sql`EXISTS (SELECT 1 FROM contact_customers r WHERE r.contact_id = c.id)`;
const isSupplier = sql`EXISTS (SELECT 1 FROM contact_suppliers r WHERE r.contact_id = c.id)`;

/**
 * What every contact owes us and what we owe them, straight from the documents: invoices less credit notes and
 * receipts, bills less debit notes and payments. Money paid ahead is shown beside it, not taken off: it is not set
 * against a document yet.
 */
const balances = (today: string) => sql`
  SELECT c.id,
    coalesce((SELECT sum(greatest(0, i.total - i.credited_total - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0))) FROM invoices i WHERE i.company_id = c.id AND i.status <> 'cancelled'), 0)::float AS "theyOwe",
    coalesce((SELECT sum(greatest(0, i.total - i.credited_total - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0))) FROM invoices i WHERE i.company_id = c.id AND i.status <> 'cancelled' AND i.due_date < ${today}), 0)::float AS "theyOweLate",
    coalesce((SELECT sum(greatest(0, b.total - b.credited_total - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0))) FROM bills b WHERE b.supplier_id = c.id AND b.status <> 'void'), 0)::float AS "weOwe",
    coalesce((SELECT sum(greatest(0, b.total - b.credited_total - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0))) FROM bills b WHERE b.supplier_id = c.id AND b.status <> 'void' AND b.due_date < ${today}), 0)::float AS "weOweLate"
  FROM contacts c`;

export interface Position extends Record<string, unknown> {
  theyOwe: number;
  theyOweLate: number;
  weOwe: number;
  weOweLate: number;
}

export async function contactPosition(id: number): Promise<Position> {
  const r = await db.execute<Position>(sql`SELECT * FROM (${balances(dubaiToday())} WHERE c.id = ${id}) x`);
  const p = r.rows[0];
  return { theyOwe: p?.theyOwe ?? 0, theyOweLate: p?.theyOweLate ?? 0, weOwe: p?.weOwe ?? 0, weOweLate: p?.weOweLate ?? 0 };
}

export interface ContactRow extends Position {
  id: number;
  name: string;
  taxNumber: string;
  country: string;
  region: string;
  phone: string;
  email: string;
  industry: string;
  isCustomer: boolean;
  isSupplier: boolean;
  /** Theirs on the sales side too: what the contact owes may be shown. */
  mine: boolean;
  owners: Owner[];
  people: number;
}

const SORTS = { name: sql`lower(c.name)`, owes: sql`p."theyOwe"`, owed: sql`p."weOwe"` };
export type ContactSort = keyof typeof SORTS;

/**
 * Theirs on the sales side: their customers and leads. Whoever sees every customer still does not see a contact that is
 * only a supplier, unless they may see suppliers.
 */
export const salesSide = (v: Viewer, may: { sales: boolean; suppliers: boolean }, id: SQL): SQL =>
  sql`(${may.sales} AND ${companyVisible(v, id)} AND (${may.suppliers} OR EXISTS (SELECT 1 FROM contact_customers vc WHERE vc.contact_id = ${id}) OR NOT EXISTS (SELECT 1 FROM contact_suppliers vn WHERE vn.contact_id = ${id})))`;

/** What the person may open: their customers and leads, and the suppliers when they may see suppliers. */
export const contactSeen = (v: Viewer, may: { sales: boolean; suppliers: boolean }, id: SQL): SQL =>
  sql`(${salesSide(v, may, id)} OR (${may.suppliers} AND EXISTS (SELECT 1 FROM contact_suppliers vs WHERE vs.contact_id = ${id})))`;

/** One page of every contact: prospects, customers and suppliers in one list. */
export async function listAllContacts(v: Viewer, may: { sales: boolean; suppliers: boolean }, o: { q?: string; view: "all" | "customers" | "suppliers" | "both" | "prospects"; sort: ContactSort; dir: "asc" | "desc"; page: number; size: number }) {
  const q = `%${(o.q ?? "").trim().replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
  const view = { all: sql`TRUE`, customers: isCustomer, suppliers: isSupplier, both: sql`${isCustomer} AND ${isSupplier}`, prospects: sql`NOT ${isCustomer} AND NOT ${isSupplier}` }[o.view];
  const where = sql`${contactSeen(v, may, sql`c.id`)} AND ${o.q ? sql`(c.name ILIKE ${q} OR c.name_ar ILIKE ${q} OR c.tax_number ILIKE ${q} OR c.phone ILIKE ${q} OR c.email ILIKE ${q})` : sql`TRUE`}`;
  const dir = o.dir === "desc" ? sql`DESC` : sql`ASC`;
  const [rows, counts] = await Promise.all([
    db.execute<ContactRow>(sql`
      SELECT c.id, c.name, c.tax_number AS "taxNumber", c.country, c.region, c.phone, c.email, c.industry, ${isCustomer} AS "isCustomer", ${isSupplier} AS "isSupplier",
        ${salesSide(v, may, sql`c.id`)} AS mine,
        ${ownersJson(sql`c.id`, sql`c.owner_id`)} AS owners,
        (SELECT count(*)::int FROM contact_people x WHERE x.company_id = c.id) AS people,
        p."theyOwe", p."theyOweLate", p."weOwe", p."weOweLate"
      FROM contacts c JOIN (${balances(dubaiToday())}) p ON p.id = c.id
      WHERE ${where} AND ${view}
      ORDER BY ${SORTS[o.sort]} ${dir}, lower(c.name), c.id LIMIT ${o.size} OFFSET ${(o.page - 1) * o.size}`),
    db.execute<{ all: number; customers: number; suppliers: number; both: number; prospects: number }>(sql`
      SELECT count(*)::int AS "all", count(*) FILTER (WHERE ${isCustomer})::int AS customers, count(*) FILTER (WHERE ${isSupplier})::int AS suppliers,
        count(*) FILTER (WHERE ${isCustomer} AND ${isSupplier})::int AS both, count(*) FILTER (WHERE NOT ${isCustomer} AND NOT ${isSupplier})::int AS prospects
      FROM contacts c WHERE ${where}`),
  ]);
  return { rows: rows.rows, counts: counts.rows[0] };
}

/** A contact already chosen for a form ("?supplier=12"), or null when there is no such one. */
export async function pickedContact(id: number | undefined): Promise<{ id: number; name: string; supplierTerms: number | null } | null> {
  const c = id && Number.isInteger(id) && id > 0 ? await getContact(id) : null;
  return c ? { id: c.id, name: c.name, supplierTerms: c.supplier?.termsDays ?? null } : null;
}

export interface PickedRow extends Record<string, unknown> {
  id: number;
  name: string;
  hint: string;
  isCustomer: boolean;
  isSupplier: boolean;
  supplierTerms: number | null;
  region: string;
  industry: string;
}

/**
 * For the picker: contacts whose name, Arabic name, tax number or phone match, those already in the asked role first.
 * A customer is one the person may open; a supplier may also be one of their customers who now sells to us.
 */
export async function pickContacts(v: Viewer, may: { sales: boolean; suppliers: boolean }, role: "customer" | "supplier", q: string, limit = 8): Promise<PickedRow[]> {
  const like = `%${q.trim().replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
  const seen = role === "customer" ? salesSide(v, may, sql`c.id`) : contactSeen(v, may, sql`c.id`);
  const first = role === "customer" ? isCustomer : isSupplier;
  const r = await db.execute<PickedRow>(sql`
    SELECT c.id, c.name, c.region, c.industry, concat_ws(' · ', nullif(c.tax_number, ''), nullif(c.region, ''), nullif(c.phone, '')) AS hint, ${isCustomer} AS "isCustomer", ${isSupplier} AS "isSupplier",
      (SELECT r.terms_days FROM contact_suppliers r WHERE r.contact_id = c.id) AS "supplierTerms"
    FROM contacts c
    WHERE ${seen} AND ${q.trim() ? sql`(c.name ILIKE ${like} OR c.name_ar ILIKE ${like} OR c.tax_number ILIKE ${like} OR c.phone ILIKE ${like})` : first}
    ORDER BY ${first} DESC, lower(c.name), c.id LIMIT ${limit}`);
  return r.rows;
}
