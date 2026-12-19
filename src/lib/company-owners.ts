import "server-only";
import { sql, type SQLWrapper } from "drizzle-orm";
import { db } from "@/db";

export interface Owner {
  id: number;
  name: string;
}

/**
 * SQL for a company's owners as a JSON array of {id, name}, main owner first. Companies nobody has shared yet have no
 * company_owners rows, so they fall back to contacts.owner_id.
 */
export function ownersJson(companyId: SQLWrapper, ownerId: SQLWrapper) {
  return sql<Owner[]>`coalesce(
    (SELECT json_agg(json_build_object('id', ou.id, 'name', ou.name) ORDER BY oo.position) FROM company_owners oo JOIN users ou ON ou.id = oo.user_id WHERE oo.company_id = ${companyId}),
    (SELECT json_agg(json_build_object('id', ou.id, 'name', ou.name)) FROM users ou WHERE ou.id = ${ownerId}),
    '[]'::json)`;
}

/** A company's owners in order (with the owner_id fallback). */
export async function companyOwners(companyId: number): Promise<Owner[]> {
  const r = await db.execute<{ owners: Owner[] }>(sql`SELECT ${ownersJson(sql`c.id`, sql`c.owner_id`)} AS owners FROM contacts c WHERE c.id = ${companyId}`);
  return r.rows[0]?.owners ?? [];
}
