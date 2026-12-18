import "server-only";
import { notFound } from "next/navigation";
import { assertWritable, loadAccess, requireAccess, type Access } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/token";
import { UserError } from "@/lib/user-error";
import { featureDef, rightDef, rightWords, type FeatureKey, type Right } from "@/modules";

/**
 * The server's checks. The menu, the buttons and these ask the same rights (lib/access/resolve.ts), so what a person
 * sees and what the server accepts cannot disagree.
 */

/** For pages: the person has one of these rights, otherwise the page does not exist for them. */
export async function requirePage(...rights: Right[]): Promise<Access> {
  const access = await requireAccess();
  if (!rights.some((r) => access.rights.has(r))) notFound();
  return access;
}

/** For pages that only make sense with a feature the rights do not name. */
export async function requireFeature(key: FeatureKey, ...rights: Right[]): Promise<Access> {
  const access = rights.length ? await requirePage(...rights) : await requireAccess();
  if (!access.features.has(key)) notFound();
  return access;
}

/** Why not, in words: the feature is off, or the role does not allow it. */
function refusal(access: Access, right: Right): string {
  const f = rightDef(right).feature;
  if (f && !access.features.has(f)) return `${featureDef(f).label} is off for your company.`;
  return `Your role (${access.role.label}) may not ${rightWords(right)}. The owner or an admin can change this in Settings › People and roles.`;
}

/** For server actions that only read something for a form: the person has one of these rights. */
export async function assertSees(...rights: Right[]): Promise<Access> {
  const access = await loadAccess();
  if (!access) throw new UserError("Please sign in again.");
  if (!rights.some((r) => access.rights.has(r))) throw new UserError(refusal(access, rights[0]));
  return access;
}

/** For server actions that change something: one of these rights, and the person may write now (support visit, punch-in). */
export async function assertAccess(...rights: Right[]): Promise<Access> {
  const access = await assertSees(...rights);
  await assertWritable(access);
  return access;
}

/** The same, giving back the person (most actions only need to know who did it). */
export async function assertCan(...rights: Right[]): Promise<SessionUser> {
  return (await assertAccess(...rights)).user;
}

/** For route handlers: the person, when they have one of these rights; null otherwise. */
export async function allowed(...rights: Right[]): Promise<Access | null> {
  const access = await loadAccess();
  return access && rights.some((r) => access.rights.has(r)) ? access : null;
}
