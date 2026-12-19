"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { assertAccess, assertSees } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { can, canAny, type Access } from "@/lib/auth/session";
import { assertMayEditContact, contactSeenBy, contactSides, EDIT_CONTACT } from "@/lib/contacts/guard";
import { contactSchema, customerSchema, supplierSchema, type Similar } from "@/lib/contacts/fields";
import { createContact, dropCustomer, dropSupplier, findSimilar, saveCustomer, saveSupplier, updateContact } from "@/lib/contacts/save";
import { getContact } from "@/lib/contacts/data";
import { mergeContacts, mergePlan, type MergePlan } from "@/lib/contacts/merge";
import { parseInput, UserError } from "@/lib/user-error";
import type { Right } from "@/modules";

/** One window, one save for every contact: opened from a list, a document or a report, as customer, supplier or both. */

const saveSchema = z.object({
  id: z.number().int().positive().optional(),
  contact: contactSchema,
  /** Left out: not touched. Null: not a customer (any more). */
  customer: customerSchema.nullable().optional(),
  supplier: supplierSchema.nullable().optional(),
  /** Save although it looks like one we have. */
  anyway: z.boolean().default(false),
});
export type SaveContactInput = z.input<typeof saveSchema>;
export type SavedContact = { id: number; name: string; supplierTerms: number | null };
export type SaveContactResult = { saved: SavedContact } | { similar: Similar[] };

const roleRight = (a: Access, right: Right, words: string) => {
  if (!can(a, right)) throw new UserError(`Your role (${a.role.label}) may not ${words}. The owner or an admin can change this in Settings › People and roles.`);
};

export async function saveContact(input: SaveContactInput): Promise<SaveContactResult> {
  const d = parseInput(saveSchema, input);
  const a = d.id ? await assertAccess(...EDIT_CONTACT) : await assertAccess("customers.make", "leads.make", "suppliers.make");
  const me = a.user;
  const before = d.id ? await getContact(d.id) : null;
  if (d.id) {
    if (!before) throw new UserError("That contact no longer exists.");
    await assertMayEditContact(a, d.id);
  }
  // what it is to us, and how we deal with it, are each their own right
  if (d.customer && !before?.customer) roleRight(a, "customers.make", "add customers");
  else if (d.customer !== undefined && before?.customer) roleRight(a, "customers.edit", "change customers");
  if (d.supplier && !before?.supplier) roleRight(a, "suppliers.make", "add suppliers");
  else if (d.supplier !== undefined && before?.supplier) roleRight(a, "suppliers.edit", "change suppliers");
  if (!d.id && !d.customer && !d.supplier && !canAny(a, "customers.make", "leads.make")) roleRight(a, "leads.make", "add contacts");

  const c = d.contact;
  const changed = !before || c.name !== before.name || (c.taxNumber ?? before.taxNumber) !== before.taxNumber || (c.phone ?? before.phone) !== before.phone;
  if (!d.anyway && changed) {
    const similar = await findSimilar({ name: c.name, taxNumber: c.taxNumber ?? before?.taxNumber, phone: c.phone ?? before?.phone }, contactSeenBy(a), d.id);
    if (similar.length) return { similar };
  }

  const id = await db.transaction(async (tx) => {
    let contactId = d.id;
    if (contactId) await updateContact(tx, contactId, c);
    // a supplier has nobody who looks after it until it buys from us
    else contactId = await createContact(tx, c, { ownerId: d.supplier && !d.customer ? null : me.id });
    if (d.customer) await saveCustomer(tx, contactId, d.customer);
    else if (d.customer === null && before?.customer) await dropCustomer(tx, contactId);
    if (d.supplier) await saveSupplier(tx, contactId, d.supplier);
    else if (d.supplier === null && before?.supplier) await dropSupplier(tx, contactId);
    // bank details changing is what auditors look for first (payment fraud)
    const was = before?.supplier ?? { bankName: "", iban: "" };
    const bank = !!d.supplier && ((d.supplier.iban ?? was.iban) !== was.iban || (d.supplier.bankName ?? was.bankName) !== was.bankName);
    await audit(tx, {
      userId: me.id,
      action: before ? (bank ? "contact.bank" : "contact.edit") : "contact.create",
      entity: "company",
      entityId: contactId,
      summary: before ? `${bank ? "Bank details" : "Details"} of ${before.name} changed` : `${c.name} added`,
      before: before ?? undefined,
      after: { ...c, customer: d.customer, supplier: d.supplier },
    });
    return contactId;
  });
  revalidatePath("/", "layout");
  return { saved: { id, name: c.name, supplierTerms: d.supplier?.termsDays ?? before?.supplier?.termsDays ?? null } };
}

/** "Use this one" in the form: the contact we have becomes a customer or supplier too, as the form was asked for. */
export async function takeContact(id: number, role: "customer" | "supplier"): Promise<SavedContact> {
  const a = await assertAccess(role === "customer" ? "customers.make" : "suppliers.make");
  const c = await getContact(z.number().int().positive().parse(id));
  if (!c) throw new UserError("That contact no longer exists.");
  if (role === "customer") {
    if (!(await contactSides(a, id)).sales) throw new UserError(`${c.name} is not assigned to you. Ask an admin to add you to it.`);
    if (!c.customer) await saveCustomer(db, id, {});
  } else if (!c.supplier) await saveSupplier(db, id, {});
  revalidatePath("/", "layout");
  return { id, name: c.name, supplierTerms: c.supplier?.termsDays ?? null };
}

/** Merging moves papers of everybody, so it is for whoever may delete customers and sees all of them. */
async function assertMayMerge(keepId: number, goneId: number) {
  const a = await assertAccess("customers.cancel");
  if (!a.seesAll) throw new UserError("You see only your own customers, so you cannot merge two of them. Ask an admin.");
  for (const id of [keepId, goneId]) await assertMayEditContact(a, z.number().int().positive().parse(id));
  return a;
}

/** Contacts that look like this one: offered first when it is merged. */
export async function likelyDoubles(id: number): Promise<Similar[]> {
  const a = await assertSees("customers.cancel");
  const c = await getContact(z.number().int().positive().parse(id));
  return c ? (await findSimilar({ name: c.name, taxNumber: c.taxNumber, phone: c.phone }, contactSeenBy(a), id)).filter((s) => s.mine) : [];
}

export async function planMerge(keepId: number, goneId: number): Promise<MergePlan> {
  await assertMayMerge(keepId, goneId);
  return mergePlan(keepId, goneId);
}

/** Two records of one company become one. It cannot be undone, so the screen shows the plan first. */
export async function mergeContact(keepId: number, goneId: number): Promise<void> {
  const a = await assertMayMerge(keepId, goneId);
  await db.transaction((tx) => mergeContacts(tx, keepId, goneId, a.user.id));
  revalidatePath("/", "layout");
}

/** Everything the window shows for a contact, read when it opens. */
export async function contactForm(id: number) {
  const a = await assertSees(...EDIT_CONTACT);
  await assertMayEditContact(a, z.number().int().positive().parse(id));
  const c = await getContact(id);
  if (!c) throw new UserError("That contact no longer exists.");
  const n = await db.execute<{ invoices: number; quotes: number }>(sql`
    SELECT (SELECT count(*)::int FROM invoices WHERE company_id = ${id} AND status <> 'cancelled' AND kind = 'sale') AS invoices,
      (SELECT count(*)::int FROM quotes WHERE company_id = ${id} AND status = 'sent') AS quotes`);
  return { ...c, issued: n.rows[0] };
}
export type ContactForm = Awaited<ReturnType<typeof contactForm>>;
