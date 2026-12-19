"use server";

import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertAccess, assertCan } from "@/lib/access/guard";
import { beyond, cleanChanges, rightsOf } from "@/lib/access/resolve";
import { audit } from "@/lib/audit";
import { clearFailures, lockedMinutes, recordFailure } from "@/lib/auth/lockout";
import { loginUser } from "@/lib/auth/login-user";
import { passwordProblem } from "@/lib/auth/password-rule";
import type { Access } from "@/lib/auth/session";
import { revokeSessions, setSessionCookie } from "@/lib/auth/session-cookie";
import { assertRoomForUser, createInvite, emailInvite } from "@/lib/invites";
import { currentOrgId, orgProfile, withOrg } from "@/lib/org";
import { parseInput, UserError } from "@/lib/user-error";
import { rightWords } from "@/modules";
import { isRoleKey, roleLabel, type RoleKey } from "@/modules/roles";

/**
 * People and roles (Settings › People and roles). Nobody can give a right they do not have themselves, nobody but the
 * owner touches the owner, and only the owner changes what a role may do.
 */

const PASSWORD = z.string().max(200);
function checkPassword(password: string, email: string) {
  const bad = passwordProblem(password, email);
  if (bad) throw new UserError(bad);
}
const refresh = () => revalidatePath("/", "layout");

/** A role as the forms send it: a ready role ("sales") or one of the company's own ("own:12"). */
async function roleFrom(access: Access, pick: string): Promise<{ role: RoleKey; roleId: number | null; label: string }> {
  const own = /^own:(\d+)$/.exec(pick);
  const [row] = own ? await db.select().from(schema.roles).where(eq(schema.roles.id, Number(own[1]))) : [];
  if (own && !row) throw new UserError("That role is not there any more.");
  const base = own ? row.base : pick;
  if (!isRoleKey(base)) throw new UserError("Choose a role.");
  if (base === "owner") throw new UserError("There is one owner. To pass it on, use “Hand over” in Settings › Plan and data.");
  const too = beyond(rightsOf(base, row?.changes, access.features, access.vat), access.rights, access.features);
  if (too.length) throw new UserError(`You cannot give a role that may ${rightWords(too[0])}: yours may not.`);
  return { role: base, roleId: row?.id ?? null, label: row?.name ?? roleLabel(base) };
}

const scope = z.enum(["own", "all"]);
const personSchema = z.object({
  name: z.string().trim().max(80).default(""),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  role: z.string().max(40),
  dataScope: scope.default("own"),
});

/** Invites someone: a link that works once, for 72 hours, where they choose their own password. Emailed when a mailbox is set up. */
export async function invitePerson(input: z.input<typeof personSchema>): Promise<{ url: string; emailed: boolean }> {
  const access = await assertAccess("people.edit");
  const d = parseInput(personSchema, input);
  const r = await roleFrom(access, d.role);
  const { url, expiresAt } = await createInvite(access.orgId, { email: d.email, name: d.name, role: r.role, roleId: r.roleId, dataScope: d.dataScope, createdBy: access.user.id });
  const emailed = await emailInvite({ to: d.email, name: d.name, orgName: (await orgProfile()).name, url, expiresAt, by: access.user.name });
  await audit(db, { userId: access.user.id, action: "invite.create", entity: "user", summary: `${d.email} invited as ${r.label}${emailed ? " (emailed)" : ""}`, after: { email: d.email, role: r.label } });
  refresh();
  return { url, emailed };
}

export async function cancelInvite(id: number) {
  const me = await assertCan("people.edit");
  const [gone] = await db
    .delete(schema.invites)
    .where(and(eq(schema.invites.id, id), sql`${schema.invites.usedAt} IS NULL`))
    .returning({ email: schema.invites.email });
  if (gone) await audit(db, { userId: me.id, action: "invite.cancel", entity: "user", summary: `Invitation of ${gone.email} taken back` });
  refresh();
}

/** Adds someone with a password typed here, for people who do not read email. */
export async function addPerson(input: z.input<typeof personSchema> & { password: string }) {
  const access = await assertAccess("people.edit");
  const d = parseInput(personSchema.extend({ name: z.string().trim().min(2, "Enter their name").max(80), password: PASSWORD }), input);
  const r = await roleFrom(access, d.role);
  checkPassword(d.password, d.email);
  // emails are unique across every company: ask the sign-in lookup, which sees them all
  if (await loginUser(d.email)) throw new UserError("Someone already signs in with this email.");
  await assertRoomForUser();
  const [u] = await db
    .insert(schema.users)
    .values({ name: d.name, email: d.email, role: r.role, roleId: r.roleId, dataScope: d.dataScope, passwordHash: await bcrypt.hash(d.password, 10) })
    .returning({ id: schema.users.id });
  await audit(db, { userId: access.user.id, action: "user.create", entity: "user", entityId: u.id, summary: `${d.name} added as ${r.label}`, after: { name: d.name, email: d.email, role: r.label, dataScope: d.dataScope } });
  refresh();
}

const changeSchema = z.object({
  name: z.string().trim().min(2, "Enter their name").max(80).optional(),
  role: z.string().max(40).optional(),
  dataScope: scope.optional(),
  /** Monthly sales target before VAT; null takes it away. */
  monthlyTarget: z.number().min(0, "A target cannot be below zero").max(99_999_999_999).nullable().optional(),
  isActive: z.boolean().optional(),
  password: PASSWORD.optional(),
});

/** Changes one person: their role, which records they see, a new password, or switches them off. */
export async function changePerson(id: number, input: z.input<typeof changeSchema>) {
  const access = await assertAccess("people.edit");
  const d = parseInput(changeSchema, input);
  const U = schema.users;
  const [before] = await db.select({ name: U.name, email: U.email, role: U.role, roleId: U.roleId, dataScope: U.dataScope, monthlyTarget: U.monthlyTarget, isActive: U.isActive }).from(U).where(eq(U.id, id));
  if (!before) throw new UserError("That person is not there any more.");
  const self = id === access.user.id;
  if (before.role === "owner" && !self) throw new UserError("Only the owner can change the owner.");
  if (!self) {
    // with a new password you could sign in as them: so nobody changes a person who may do more than they may
    const [own] = before.roleId ? await db.select({ changes: schema.roles.changes }).from(schema.roles).where(eq(schema.roles.id, before.roleId)) : [];
    const more = beyond(rightsOf(before.role, own?.changes, access.features, access.vat), access.rights, access.features);
    if (more.length) throw new UserError(`${before.name} may ${rightWords(more[0])}, and you may not. Ask the owner to change them.`);
  }
  if (d.password) checkPassword(d.password, before.email);
  const set: Partial<typeof U.$inferInsert> = {};
  if (d.name) set.name = d.name;
  if (d.role !== undefined) {
    const r = await roleFrom(access, d.role);
    if (r.role !== before.role || r.roleId !== before.roleId) {
      if (self) throw new UserError("You cannot change your own role.");
      set.role = r.role;
      set.roleId = r.roleId;
    }
  }
  if (d.dataScope) set.dataScope = d.dataScope;
  if (d.monthlyTarget !== undefined && d.monthlyTarget !== before.monthlyTarget) set.monthlyTarget = d.monthlyTarget || null;
  if (d.isActive !== undefined && d.isActive !== before.isActive) {
    if (self) throw new UserError("You cannot switch yourself off.");
    if (d.isActive) await assertRoomForUser();
    set.isActive = d.isActive;
  }
  if (d.password) set.passwordHash = await bcrypt.hash(d.password, 10);
  if (!Object.keys(set).length) return;
  await db.update(U).set(set).where(eq(U.id, id));
  // a new password also lifts a lock from too many wrong tries
  if (d.password) await clearFailures(before.email);
  // a new password or switching off signs them out everywhere at once
  if (d.password || set.isActive === false) {
    const sv = await revokeSessions(id);
    if (self) await setSessionCookie({ ...access.user, sv });
  }
  const { passwordHash: _hash, ...changed } = set;
  void _hash;
  const words = { name: "name", role: "role", roleId: "role", dataScope: "records they see", monthlyTarget: "monthly target", isActive: set.isActive ? "switched on" : "switched off" } as Record<string, string>;
  await audit(db, {
    userId: access.user.id,
    action: "user.update",
    entity: "user",
    entityId: id,
    summary: `${before.name}: ${[...new Set([...Object.keys(changed).map((k) => words[k] ?? k), ...(d.password ? ["new password"] : [])])].join(", ")}`,
    before,
    after: { ...changed, ...(d.password ? { password: "reset" } : {}) },
  });
  refresh();
}

/* ---------- the company's own roles ---------- */

async function owner(): Promise<Access> {
  const access = await assertAccess("people.edit");
  if (access.role.key !== "owner") throw new UserError("Only the owner changes what a role may do.");
  return access;
}

const roleSchema = z.object({
  name: z.string().trim().min(2, "Give the role a name").max(40),
  base: z.enum(["admin", "accountant", "sales", "store"]),
  changes: z.record(z.string(), z.boolean()),
});

/** A role of the company's own: copied from a ready one, with what it may do ticked or not. Returns its id. */
export async function saveRole(id: number | null, input: z.input<typeof roleSchema>): Promise<number> {
  const access = await owner();
  const d = parseInput(roleSchema, input);
  if (isRoleKey(d.name.toLowerCase()) || ["owner", "admin"].includes(d.name.toLowerCase())) throw new UserError("That is the name of a ready role. Choose another one.");
  const R = schema.roles;
  const [same] = await db.select({ id: R.id }).from(R).where(sql`lower(${R.name}) = ${d.name.toLowerCase()}`);
  if (same && same.id !== id) throw new UserError(`There is already a role called ${d.name}.`);
  const changes = cleanChanges(d.base, d.changes);
  const [before] = id ? await db.select().from(R).where(eq(R.id, id)) : [];
  if (id && !before) throw new UserError("That role is not there any more.");
  const [row] = id
    ? await db.update(R).set({ name: d.name, changes, updatedAt: new Date() }).where(eq(R.id, id)).returning({ id: R.id })
    : await db.insert(R).values({ name: d.name, base: d.base, changes }).returning({ id: R.id });
  await audit(db, { userId: access.user.id, action: id ? "role.update" : "role.create", entity: "role", entityId: row.id, summary: `Role ${d.name} ${id ? "changed" : `made from ${roleLabel(d.base)}`}`, before: before && { name: before.name, changes: before.changes }, after: { name: d.name, changes } });
  refresh();
  return row.id;
}

export async function deleteRole(id: number) {
  const access = await owner();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(eq(schema.users.roleId, id));
  if (n) throw new UserError(`${n} ${n === 1 ? "person has" : "people have"} this role. Give them another one first.`);
  const [gone] = await db.delete(schema.roles).where(eq(schema.roles.id, id)).returning({ name: schema.roles.name });
  if (gone) await audit(db, { userId: access.user.id, action: "role.delete", entity: "role", entityId: id, summary: `Role ${gone.name} deleted` });
  refresh();
}

/** The owner passes the company on: the other person becomes the owner, and the owner an admin. Asks for the password again. */
export async function handOver(toId: number, password: string) {
  const access = await assertAccess("plan.manage");
  if (access.role.key !== "owner" || access.support) throw new UserError("Only the owner can hand the company over.");
  const orgId = await currentOrgId();
  const U = schema.users;
  // the same pause after wrong passwords as at the sign-in page
  const wait = await lockedMinutes(access.user.email);
  if (wait) throw new UserError(`Too many wrong passwords. Try again in ${wait} minute${wait === 1 ? "" : "s"}.`);
  const [me] = await db.select({ hash: U.passwordHash }).from(U).where(eq(U.id, access.user.id));
  if (!me || !(await bcrypt.compare(z.string().max(200).parse(password), me.hash))) {
    await recordFailure(access.user.email, "");
    throw new UserError("That is not your password.");
  }
  await withOrg(orgId, async (tx) => {
    const [to] = await tx.select({ id: U.id, name: U.name, isActive: U.isActive }).from(U).where(eq(U.id, toId)).for("update");
    if (!to || !to.isActive || to.id === access.user.id) throw new UserError("Choose someone who works here now.");
    // one owner at any moment: the database refuses two
    await tx.update(U).set({ role: "admin", roleId: null }).where(eq(U.id, access.user.id));
    await tx.update(U).set({ role: "owner", roleId: null }).where(eq(U.id, to.id));
    await audit(tx, { userId: access.user.id, orgId, action: "org.hand_over", entity: "user", entityId: to.id, summary: `${access.user.name} handed the company over to ${to.name}` });
  });
  refresh();
}
