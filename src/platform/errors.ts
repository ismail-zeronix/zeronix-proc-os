import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { platformDb, schema } from "./db";

const E = schema.errorLog;

/** The newest server errors of every company, with whose they were. Kept 60 days (lib/error-log.ts). */
export function recentErrors(limit = 150) {
  return platformDb
    .select({ id: E.id, at: E.at, path: E.path, method: E.method, routeType: E.routeType, message: E.message, digest: E.digest, stack: E.stack, orgId: E.organizationId, orgName: schema.organizations.name, userName: schema.users.name })
    .from(E)
    .leftJoin(schema.organizations, eq(schema.organizations.id, E.organizationId))
    .leftJoin(schema.users, sql`${schema.users.id} = ${E.userId}`)
    .orderBy(desc(E.at))
    .limit(limit);
}

/** What the platform team did, newest first, for every company or one. */
export function platformHistory(limit = 200) {
  const L = schema.platformAuditLog;
  return platformDb
    .select({ id: L.id, at: L.at, adminName: L.adminName, action: L.action, summary: L.summary, reason: L.reason, orgId: L.organizationId, orgName: schema.organizations.name })
    .from(L)
    .leftJoin(schema.organizations, eq(schema.organizations.id, L.organizationId))
    .orderBy(desc(L.at))
    .limit(limit);
}
