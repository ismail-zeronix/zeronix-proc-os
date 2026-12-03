import "server-only";
import { notFound } from "next/navigation";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN, requireApp, type Access } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/token";
import { zeronixFeatures } from "@/lib/edition";
import { UserError } from "@/lib/user-error";

/**
 * Who may use Strategy: founders of Zeronix's own install (admins, and users with the Founder switch in Admin › Users),
 * nobody else. Staff never see it, the SaaS install does not have it, and a page or action reached by its address
 * answers exactly as if it did not exist.
 */

/** For Strategy pages and layouts: anyone else gets "page does not exist". */
export async function requireStrategy(): Promise<Access> {
  if (!zeronixFeatures()) notFound();
  const access = await requireApp("strategy");
  if (!access.founder) notFound();
  return access;
}

/** For Strategy server actions: a founder of Zeronix's install, punched in. */
export async function assertStrategy(): Promise<SessionUser> {
  if (!zeronixFeatures()) throw new UserError("This feature is not available on this account.");
  const access = await loadAccess();
  if (!access?.founder || !access.apps.includes("strategy")) throw new UserError("Only founders can do this.");
  if (!(await isPunchedIn(access.user.id))) throw new UserError(NOT_PUNCHED_IN);
  return access.user;
}
