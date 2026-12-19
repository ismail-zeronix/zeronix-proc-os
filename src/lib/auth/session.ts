import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import { companyFeatures } from "@/lib/access/plan";
import { rightsOf, workingFeatures } from "@/lib/access/resolve";
import { dubaiToday } from "@/lib/dates";
import { registeredOn } from "@/lib/book";
import { orgProfile } from "@/lib/org";
import { getSetting } from "@/lib/settings";
import { UserError } from "@/lib/user-error";
import type { FeatureKey, Right } from "@/modules";
import { isAdmin, roleLabel, seesEverything, type RoleKey } from "@/modules/roles";
import { PLATFORM_COOKIE, verifyPlatform } from "./platform-token";
import { SESSION_COOKIE, verifySession, type SessionUser } from "./token";

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

export interface Access {
  /** Name, email and role as they are in the database right now (not as they were when the cookie was signed). */
  user: SessionUser;
  /** The organisation (tenant) they work in. */
  orgId: number;
  /** Their role: the ready one behind it, and the name they see (a company's own role has its own name). */
  role: { key: RoleKey; label: string };
  /** The owner or an admin: sees every record, changes the settings. */
  admin: boolean;
  /** What works for this company now: allowed by the platform, switched on by the owner. */
  features: ReadonlySet<FeatureKey>;
  /** The company is registered for VAT today; without it nobody has the VAT rights. */
  vat: boolean;
  /** What this person may do, with everything of a feature that is off already left out. */
  rights: ReadonlySet<Right>;
  /** True when they see every sales record; false = only the records they are on (a sales role set to "own"). */
  seesAll: boolean;
  /** A platform admin on a support visit (read only unless they switched changes on); null for the organisation's own people. */
  support: { adminId: number; adminName: string; readOnly: boolean } | null;
}

export const can = (a: Access, right: Right): boolean => a.rights.has(right);
export const canAny = (a: Access, ...rights: Right[]): boolean => rights.some((r) => a.rights.has(r));

/** May they see what goods cost: the people who enter bills, and whoever the company lets see its margin. */
export const seesCosts = (a: Access): boolean => canAny(a, "margin.see", "bills.see");

/** The signed-in person, what their company has and what their role allows, read once per request. Null = not signed in or deactivated. */
export const loadAccess = cache(async (): Promise<Access | null> => {
  const session = await getSession();
  if (!session) return null;
  const [row] = await db
    .select({
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      dataScope: schema.users.dataScope,
      sessionVersion: schema.users.sessionVersion,
      organizationId: schema.users.organizationId,
      orgStatus: schema.organizations.status,
      ownRole: schema.roles.name,
      changes: schema.roles.changes,
    })
    .from(schema.users)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.users.organizationId))
    .leftJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(eq(schema.users.id, session.id))
    .limit(1);
  if (!row || !row.isActive) return null;
  // the password changed, or "Sign out everywhere": this cookie is from before, so it no longer opens anything
  if (row.sessionVersion !== session.sv) return null;
  // the cookie names the organisation its queries run in: it must be the user's own, and still active
  if (session.org != null && row.organizationId !== session.org) return null;
  if (row.orgStatus !== "active") return null;
  // a support visit (platform console "Enter"): only while that platform admin is still signed in to the console
  let support: Access["support"] = null;
  if (session.support) {
    const jar = await cookies();
    const platform = await verifyPlatform(jar.get(PLATFORM_COOKIE)?.value);
    if (!platform || platform.id !== session.support.adminId) return null;
    support = { adminId: platform.id, adminName: platform.name, readOnly: session.support.readOnly };
  }
  const user: SessionUser = { id: session.id, name: row.name, email: row.email, role: row.role, sv: session.sv, org: row.organizationId, support: session.support ?? null };
  const [states, org] = await Promise.all([companyFeatures(row.organizationId), orgProfile(row.organizationId)]);
  const features = workingFeatures(states);
  const vat = registeredOn(org, dubaiToday());
  return {
    user,
    orgId: row.organizationId,
    role: { key: row.role, label: row.ownRole ?? roleLabel(row.role) },
    admin: isAdmin(row.role),
    features,
    vat,
    rights: rightsOf(row.role, row.changes, features, vat),
    seesAll: seesEverything(row.role, row.dataScope),
    support,
  };
});

/** For pages and layouts: any signed-in, active user. Deactivated users are signed out (their cookie is cleared). */
export async function requireAccess(): Promise<Access> {
  const access = await loadAccess();
  if (!access) redirect((await getSession()) ? "/api/signout" : "/login");
  return access;
}

/** Does this person have to punch in before they change anything? Only where attendance is on and the company asks for it. */
export async function mustPunchIn(access: Access): Promise<boolean> {
  return !access.support && access.features.has("attendance") && (await getSetting("work_must_punch")) === "on";
}

/** Punched in today and not out again. Only a session opened today counts. Cached per request. */
export const isPunchedIn = cache(async (userId: number): Promise<boolean> => {
  const [open] = await db
    .select({ id: schema.attendancePunches.id })
    .from(schema.attendancePunches)
    .where(
      and(
        eq(schema.attendancePunches.userId, userId),
        eq(schema.attendancePunches.day, dubaiToday()),
        isNull(schema.attendancePunches.outAt),
      ),
    )
    .limit(1);
  return !!open;
});

export const SUPPORT_READ_ONLY = "This is a read-only support view. Turn on changes in the platform console (with a reason) to change anything.";
export const NOT_PUNCHED_IN = "Punch in first: click the clock at the top of the page.";

/**
 * Before any change: a read-only support visit may not (the database refuses it too), and where the company asks for it
 * its own people must have punched in today.
 */
export async function assertWritable(access: Access): Promise<void> {
  if (access.support?.readOnly) throw new UserError(SUPPORT_READ_ONLY);
  if ((await mustPunchIn(access)) && !(await isPunchedIn(access.user.id))) throw new UserError(NOT_PUNCHED_IN);
}
