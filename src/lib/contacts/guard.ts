import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { assertAccess } from "@/lib/access/guard";
import { can, canAny, type Access } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { contactSeen, salesSide } from "@/lib/contacts/data";
import { UserError } from "@/lib/user-error";
import type { Right } from "@/modules";

/** One contact can be a customer, a supplier or both, so it is opened from two sides, each with its own right. */

export const EDIT_CONTACT: Right[] = ["customers.edit", "leads.edit", "suppliers.edit"];
export const SEE_CONTACT: Right[] = ["customers.see", "leads.see", "suppliers.see"];

const seesSales = async (a: Access, id: number) =>
  (await db.execute(sql`SELECT 1 FROM contacts WHERE id = ${id} AND ${salesSide(viewerOf(a), { sales: true, suppliers: can(a, "suppliers.see") }, sql`${id}::int`)}`)).rows.length > 0;
const isSupplier = async (id: number) => (await db.execute(sql`SELECT 1 FROM contact_suppliers WHERE contact_id = ${id}`)).rows.length > 0;

/** From which side this person may open the contact: as one of their customers or leads, and as a supplier. */
export async function contactSides(a: Access, id: number): Promise<{ sales: boolean; purchases: boolean }> {
  if (!Number.isInteger(id) || id < 1) return { sales: false, purchases: false };
  const [sales, purchases] = await Promise.all([canAny(a, "customers.see", "leads.see") ? seesSales(a, id) : false, can(a, "suppliers.see") ? isSupplier(id) : false]);
  return { sales, purchases };
}

/** SQL: a contact the person may open, from either side. */
export const contactSeenBy =
  (a: Access) =>
  (id: SQL): SQL =>
    contactSeen(viewerOf(a), { sales: canAny(a, "customers.see", "leads.see", "quotes.see"), suppliers: can(a, "suppliers.see") }, id);

/** May this person change this contact: a customer or lead they look after, or any supplier with the right for it. */
export async function assertMayEditContact(a: Access, id: number): Promise<void> {
  if (canAny(a, "customers.edit", "leads.edit") && (await seesSales(a, id))) return;
  if (can(a, "suppliers.edit") && (await isSupplier(id))) return;
  throw new UserError("That record does not exist or is not assigned to you.");
}

/** For actions on what belongs to a contact (its people and notes): gives back who does it. */
export async function assertContactWork(id: number): Promise<Access> {
  const a = await assertAccess(...EDIT_CONTACT);
  await assertMayEditContact(a, id);
  return a;
}
