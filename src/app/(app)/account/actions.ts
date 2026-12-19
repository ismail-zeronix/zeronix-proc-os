"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { lockedMinutes, recordFailure } from "@/lib/auth/lockout";
import { passwordProblem } from "@/lib/auth/password-rule";
import { loadAccess } from "@/lib/auth/session";
import { revokeSessions, setSessionCookie } from "@/lib/auth/session-cookie";
import { audit } from "@/lib/audit";
import { parseInput, UserError } from "@/lib/user-error";

async function me() {
  const access = await loadAccess();
  if (!access) throw new UserError("Please sign in again.");
  // a platform admin on a support visit never changes the person's own password or profile
  if (access.support) throw new UserError("Not available in a support visit: only the person themselves can change their account.");
  return access.user;
}

const profileSchema = z.object({
  jobTitle: z.string().trim().max(80).default(""),
  phone: z.string().trim().max(40).default(""),
  mobile: z.string().trim().max(40).default(""),
});

/** Job title and phone numbers printed in this user's email signature. */
export async function saveMyProfile(input: z.input<typeof profileSchema>) {
  const user = await me();
  const d = parseInput(profileSchema, input);
  await db.update(schema.users).set(d).where(eq(schema.users.id, user.id));
  revalidatePath("/account");
}

/**
 * What the account forms get back. Production builds hide the message of an error thrown by a server action (the
 * browser only sees React error #441), so problems the user can fix are returned, not thrown.
 */
type Result = { error?: string };

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password").max(200),
    next: z.string().max(200),
  })
  .refine((d) => d.current !== d.next, { message: "Pick a password different from the current one", path: ["next"] });

/** Changes your own password. The current one is checked first, so a session left open cannot be used to take over the account. */
export async function changeMyPassword(input: z.input<typeof passwordSchema>): Promise<Result> {
  const user = await me();
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [row] = await db.select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  // the same pause after wrong passwords as at the sign-in page: an open screen is no place to guess it
  const wait = await lockedMinutes(user.email);
  if (wait) return { error: `Too many wrong passwords. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` };
  if (!row || !(await bcrypt.compare(parsed.data.current, row.hash))) {
    await recordFailure(user.email, "");
    return { error: "Your current password is not right." };
  }
  const bad = passwordProblem(parsed.data.next, user.email);
  if (bad) return { error: bad };
  await db.update(schema.users).set({ passwordHash: await bcrypt.hash(parsed.data.next, 10) }).where(eq(schema.users.id, user.id));
  await audit(db, { userId: user.id, action: "auth.password_change", entity: "user", entityId: user.id, summary: `${user.email} changed their password` });
  // every other browser and phone signed in with the old password is signed out; this one stays signed in
  await setSessionCookie({ ...user, sv: await revokeSessions(user.id) });
  return {};
}

/** Signs you out on every other browser and phone (a lost phone, a shared computer). This browser stays signed in. */
export async function signOutEverywhere(): Promise<Result> {
  const user = await me();
  await audit(db, { userId: user.id, action: "auth.sign_out_everywhere", entity: "user", entityId: user.id, summary: `${user.email} signed out everywhere else` });
  await setSessionCookie({ ...user, sv: await revokeSessions(user.id) });
  return {};
}
