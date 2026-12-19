import "server-only";
import { eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { companyBook } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { termsOf } from "./country";
import type { ContactFields, CustomerFields, Similar, SupplierFields } from "./fields";
import { cleanTaxNumber, normName, phoneTail } from "./match";

/**
 * The only place that writes contacts, contact_customers and contact_suppliers: CRM, sales, purchases, quick-add and
 * imports all come through here (tests/contacts.test.ts fails when other code writes them). Who may do it is asked by
 * the action that calls.
 */
type Writer = Pick<Tx, "insert" | "update" | "delete" | "select">;

const tidy = (d: Partial<ContactFields>) => ({
  ...d,
  ...(d.name !== undefined ? { nameNorm: normName(d.name) } : {}),
  ...(d.taxNumber !== undefined ? { taxNumber: cleanTaxNumber(d.taxNumber) } : {}),
});

/** A tax number is checked by the rules of the contact's own country; one we do not know the rules of is taken as it is. */
function checkTaxNumber(taxNumber: string | undefined, country: string) {
  const bad = taxNumber ? termsOf(country).taxIdProblem(taxNumber) : null;
  if (bad) throw new UserError(bad);
}

export interface NewContactOptions {
  /** Who looks after it (the main owner). */
  ownerId: number | null;
  customer?: CustomerFields;
  supplier?: SupplierFields;
}

export async function createContact(tx: Writer, d: ContactFields, o: NewContactOptions): Promise<number> {
  const country = d.country ?? (await companyBook()).country;
  checkTaxNumber(d.taxNumber, country);
  const [row] = await tx
    .insert(schema.contacts)
    .values({ ...d, country, nameNorm: normName(d.name), taxNumber: cleanTaxNumber(d.taxNumber ?? ""), ownerId: o.ownerId })
    .returning({ id: schema.contacts.id });
  if (o.customer) await saveCustomer(tx, row.id, o.customer);
  if (o.supplier) await saveSupplier(tx, row.id, o.supplier);
  return row.id;
}

/** Changes only what is given. */
export async function updateContact(tx: Writer, id: number, d: Partial<ContactFields>): Promise<void> {
  if (d.taxNumber !== undefined || d.country !== undefined) {
    const [now] = await tx.select({ country: schema.contacts.country, taxNumber: schema.contacts.taxNumber }).from(schema.contacts).where(eq(schema.contacts.id, id));
    if (!now) throw new UserError("That contact no longer exists.");
    const number = cleanTaxNumber(d.taxNumber ?? now.taxNumber);
    const country = d.country ?? now.country;
    // an old number that was never right must not stand in the way of changing a phone
    if (number !== now.taxNumber || country !== now.country) checkTaxNumber(number, country);
  }
  if (Object.keys(d).length) await tx.update(schema.contacts).set(tidy(d)).where(eq(schema.contacts.id, id));
}

/** Makes the contact a customer, or changes how they buy from us. */
export async function saveCustomer(tx: Writer, contactId: number, d: CustomerFields): Promise<void> {
  const q = tx.insert(schema.contactCustomers).values({ contactId, ...d });
  await (Object.keys(d).length ? q.onConflictDoUpdate({ target: schema.contactCustomers.contactId, set: d }) : q.onConflictDoNothing());
}

/** Makes the contact a supplier, or changes how we pay them. */
export async function saveSupplier(tx: Writer, contactId: number, d: SupplierFields): Promise<void> {
  const q = tx.insert(schema.contactSuppliers).values({ contactId, ...d });
  await (Object.keys(d).length ? q.onConflictDoUpdate({ target: schema.contactSuppliers.contactId, set: d }) : q.onConflictDoNothing());
}

const exists = async (tx: Writer, q: SQL) => !!(await (tx as Tx).execute(sql`SELECT 1 WHERE ${q}`)).rows.length;

/** No longer a customer: refused once there is an order, an invoice or a payment, which make it one. */
export async function dropCustomer(tx: Writer, id: number): Promise<void> {
  if (await exists(tx, sql`EXISTS (SELECT 1 FROM sales_orders WHERE company_id = ${id}) OR EXISTS (SELECT 1 FROM invoices WHERE company_id = ${id}) OR EXISTS (SELECT 1 FROM payments WHERE company_id = ${id})`))
    throw new UserError("They have orders, invoices or payments, so they stay a customer.");
  await tx.delete(schema.contactCustomers).where(eq(schema.contactCustomers.contactId, id));
}

export async function dropSupplier(tx: Writer, id: number): Promise<void> {
  if (await exists(tx, sql`EXISTS (SELECT 1 FROM bills WHERE supplier_id = ${id}) OR EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = ${id})`))
    throw new UserError("They have bills or payments, so they stay a supplier.");
  await tx.delete(schema.contactSuppliers).where(eq(schema.contactSuppliers.contactId, id));
}

/** Replaces who looks after a contact. The first one becomes the main owner (contacts.owner_id). */
export async function saveOwners(tx: Writer, contactId: number, userIds: number[]): Promise<void> {
  await tx.delete(schema.companyOwners).where(eq(schema.companyOwners.companyId, contactId));
  if (userIds.length) await tx.insert(schema.companyOwners).values(userIds.map((userId, position) => ({ companyId: contactId, userId, position })));
  await tx.update(schema.contacts).set({ ownerId: userIds[0] ?? null }).where(eq(schema.contacts.id, contactId));
}

/** Removes a contact with its people, deals and notes. Anything in the books keeps it. */
export async function deleteContact(tx: Writer, id: number): Promise<void> {
  const found = await (tx as Tx).execute<{ what: string; number: string }>(sql`
    (SELECT 'an order' AS what, number FROM sales_orders WHERE company_id = ${id} LIMIT 1)
    UNION ALL (SELECT 'an invoice', number FROM invoices WHERE company_id = ${id} LIMIT 1)
    UNION ALL (SELECT 'a payment', number FROM payments WHERE company_id = ${id} LIMIT 1)
    UNION ALL (SELECT 'a bill', number FROM bills WHERE supplier_id = ${id} LIMIT 1)
    UNION ALL (SELECT 'a payment', number FROM supplier_payments WHERE supplier_id = ${id} LIMIT 1)
    UNION ALL (SELECT 'a journal entry', e.number FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE l.party_type IS NOT NULL AND l.party_id = ${id} LIMIT 1)
    LIMIT 1`);
  const f = found.rows[0];
  if (f) throw new UserError(`They have ${f.what} on record (${f.number}), so they cannot be deleted.`);
  await tx.delete(schema.contacts).where(eq(schema.contacts.id, id));
}

/** Takes away the record whose everything just moved to another (merge.ts). One with a paper left is refused by the database. */
export async function removeMerged(tx: Writer, id: number): Promise<void> {
  await tx.delete(schema.contacts).where(eq(schema.contacts.id, id));
}

/**
 * Contacts that look like this one: the same tax number, the same phone, the same name or nearly. Saving never stops on
 * them; the form shows them and asks. `seen` says in SQL which contacts the person may open.
 */
export async function findSimilar(d: { name: string; taxNumber?: string; phone?: string }, seen: (id: SQL) => SQL, exceptId?: number): Promise<Similar[]> {
  const norm = normName(d.name);
  const tax = cleanTaxNumber(d.taxNumber ?? "");
  const phone = phoneTail(d.phone ?? "");
  const r = await db.execute<Similar & Record<string, unknown> & { sameTax: boolean; samePhone: boolean; sameName: boolean }>(sql`
    SELECT * FROM (
      SELECT c.id, c.name, coalesce(u.name, '') AS owner, ${seen(sql`c.id`)} AS mine,
        EXISTS (SELECT 1 FROM contact_customers r WHERE r.contact_id = c.id) AS "isCustomer",
        EXISTS (SELECT 1 FROM contact_suppliers r WHERE r.contact_id = c.id) AS "isSupplier",
        (${tax} <> '' AND c.tax_number = ${tax}) AS "sameTax",
        (${phone} <> '' AND right(regexp_replace(c.phone, '\\D', '', 'g'), 8) = ${phone}) AS "samePhone",
        (${norm} <> '' AND c.name_norm = ${norm}) AS "sameName",
        similarity(c.name_norm, ${norm}) AS near
      FROM contacts c LEFT JOIN users u ON u.id = c.owner_id
      WHERE c.id <> ${exceptId ?? 0}
    ) x WHERE x."sameTax" OR x."samePhone" OR x."sameName" OR x.near >= 0.6
    ORDER BY x."sameTax" DESC, x."sameName" DESC, x.near DESC, x.id LIMIT 5`);
  return r.rows.map((x) => ({
    id: x.id,
    name: x.name,
    owner: x.owner,
    mine: x.mine,
    isCustomer: x.isCustomer,
    isSupplier: x.isSupplier,
    why: x.sameTax ? "Same tax number" : x.sameName ? "Same name" : x.samePhone ? "Same phone" : "Similar name",
  }));
}
