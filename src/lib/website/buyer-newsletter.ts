import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { blockedMap } from "@/lib/newsletter/data";

/**
 * Buyers join the Newsletter app's "Website customers" list when their order is delivered (owner 2026-12-15: every
 * buyer, on the existing-customer basis; every newsletter carries an unsubscribe link). Someone who unsubscribed or
 * bounced before is added as such, so they are never written to; someone already on the list is left as they are.
 */

export const BUYER_LIST_NAME = "Website customers";
const CONSENT = "you bought from zeronixtech.com";

async function buyerListId(): Promise<number> {
  const [found] = await db.select({ id: schema.newsletterLists.id }).from(schema.newsletterLists).where(eq(schema.newsletterLists.name, BUYER_LIST_NAME)).limit(1);
  if (found) return found.id;
  const [made] = await db.insert(schema.newsletterLists).values({ name: BUYER_LIST_NAME, consentNote: CONSENT }).returning({ id: schema.newsletterLists.id });
  return made.id;
}

export async function addBuyerToNewsletter(o: { email: string; name: string; company: string; number: string }): Promise<boolean> {
  const email = o.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const listId = await buyerListId();
  const status = (await blockedMap([email])).get(email) ?? "active";
  const rows = await db
    .insert(schema.newsletterContacts)
    .values({ listId, email, name: o.name.trim().slice(0, 120), company: o.company.trim().slice(0, 120), status, source: `Web order ${o.number}` })
    .onConflictDoNothing()
    .returning({ id: schema.newsletterContacts.id });
  return rows.length > 0;
}
