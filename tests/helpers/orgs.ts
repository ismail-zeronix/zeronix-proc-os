/**
 * Test organisations. The app connects as zx_app, under row-level security, so it cannot add an organisation (the
 * platform console does that with its own role). Tests make theirs through the test database owner instead:
 * TEST_ADMIN_DATABASE_URL, set by vitest.config.mts. Returns rows shaped like an insert ... returning({ id }).
 */
import { Pool } from "pg";
import { FEATURES } from "@/modules";

let admin: Pool | null = null;
function pool(): Pool {
  const url = process.env.TEST_ADMIN_DATABASE_URL;
  if (!url) throw new Error("TEST_ADMIN_DATABASE_URL is not set (vitest.config.mts)");
  return (admin ??= new Pool({ connectionString: url, max: 2 }));
}

/** A new company with every feature (as the platform's "full" package), or only `features`; registered for VAT unless `vatFrom` is null. */
export async function createTestOrg(values: { name: string; emirate?: string; country?: string; vatFrom?: string | null; features?: string[]; userLimit?: number | null }): Promise<{ id: number }[]> {
  const r = await pool().query<{ id: number }>("INSERT INTO organizations (name, emirate, country, vat_from) VALUES ($1, coalesce($2, 'dubai'), coalesce($3, 'AE'), $4) RETURNING id", [
    values.name,
    values.emirate ?? null,
    values.country ?? null,
    values.vatFrom === undefined ? "2018-01-01" : values.vatFrom,
  ]);
  await pool().query("INSERT INTO org_access (organization_id, package, features, user_limit) VALUES ($1, 'full', $2, $3)", [r.rows[0].id, values.features ?? FEATURES.map((f) => f.key), values.userLimit ?? null]);
  return r.rows;
}

/** Changes what the platform gave a test company, as the console does (the app's own role cannot). */
export async function setTestAccess(orgId: number, set: { features?: string[]; exceptions?: Record<string, unknown>; locks?: Record<string, unknown>; userLimit?: number | null }): Promise<void> {
  const cols = Object.entries({ features: set.features, exceptions: set.exceptions && JSON.stringify(set.exceptions), locks: set.locks && JSON.stringify(set.locks), user_limit: set.userLimit }).filter(([, v]) => v !== undefined);
  if (!cols.length) return;
  await pool().query(`UPDATE org_access SET ${cols.map(([k], i) => `${k} = $${i + 2}`).join(", ")}, updated_at = now() WHERE organization_id = $1`, [orgId, ...cols.map(([, v]) => v)]);
}

/** Runs a query as the database owner, skipping row-level security (only for setting up or checking a test). */
export async function adminQuery<T extends Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query<T>(text, params)).rows;
}

/** Takes a throwaway company away with everything it holds, as the console does: pause it, set its day, then delete. */
export async function dropTestOrg(id: number): Promise<void> {
  await adminQuery("UPDATE organizations SET status = 'suspended', delete_after = now() - interval '1 day' WHERE id = $1", [id]);
  await adminQuery("SELECT platform_delete_org($1)", [id]);
}

export async function closeAdmin(): Promise<void> {
  await admin?.end();
  admin = null;
}
