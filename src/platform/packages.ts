import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { PlatformSession } from "@/lib/auth/platform-token";
import { configChanged } from "@/lib/org-config";
import { UserError } from "@/lib/user-error";
import { FEATURES, isFeature } from "@/modules";
import { FIRST_PACKAGES } from "@/modules/packages";
import { platformDb, schema } from "./db";
import { platformAudit } from "./session";

const P = schema.platformPackages;
const A = schema.orgAccess;

/** The first packages, put in once when there are none (src/modules/packages.ts). After that the console owns them. */
async function ensurePackages(): Promise<void> {
  const [any] = await platformDb.select({ id: P.id }).from(P).limit(1);
  if (any) return;
  await platformDb
    .insert(P)
    .values(FIRST_PACKAGES.map((p, i) => ({ key: p.key, name: p.name, hint: p.hint, price: p.price, features: [...p.features], userLimit: p.userLimit, sort: i + 1 })))
    .onConflictDoNothing();
}

/** Every package, in the order they are offered, with how many companies have it. */
export async function listPackages() {
  await ensurePackages();
  const [rows, used] = await Promise.all([
    platformDb.select().from(P).orderBy(asc(P.sort), asc(P.id)),
    platformDb.select({ key: A.package, n: sql<number>`count(*)::int` }).from(A).groupBy(A.package),
  ]);
  const n = new Map(used.map((u) => [u.key, u.n]));
  return rows.map((r) => ({ ...r, companies: n.get(r.key) ?? 0 }));
}
export type PackageRow = Awaited<ReturnType<typeof listPackages>>[number];

export async function getPackage(key: string) {
  await ensurePackages();
  const [p] = await platformDb.select().from(P).where(eq(P.key, key));
  if (!p) throw new UserError("That package does not exist any more.");
  return p;
}

export interface PackageInput {
  /** Empty for a new package. */
  key: string;
  name: string;
  hint: string;
  /** USD a month. */
  price: number;
  features: string[];
  userLimit: number | null;
  storageMb: number | null;
  emailsPerDay: number | null;
  isActive: boolean;
  /** The companies that have it get the new content too; else only companies that get it from now on. */
  forAll: boolean;
}

/** A limit typed in the console: a whole number from 1, or null for none. */
export function cleanLimit(n: number | null, what: string, max: number): number | null {
  if (n == null) return null;
  const v = Math.floor(n);
  if (!(v >= 1 && v <= max)) throw new UserError(`${what} must be between 1 and ${max.toLocaleString("en-US")}, or empty for no limit.`);
  return v;
}

/** Features in the order of the module files, with what each of them needs. */
export function cleanFeatures(keys: readonly string[]): string[] {
  const want = new Set(keys.filter(isFeature) as string[]);
  for (const f of FEATURES) if (want.has(f.key) && f.needs && !want.has(f.needs)) throw new UserError(`${f.label} needs ${FEATURES.find((x) => x.key === f.needs)!.label}.`);
  return FEATURES.filter((f) => want.has(f.key)).map((f) => f.key);
}

export async function savePackage(admin: PlatformSession, input: PackageInput): Promise<{ key: string; companies: number }> {
  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) throw new UserError("Enter a name for the package.");
  if (!(input.price >= 0 && input.price <= 100_000)) throw new UserError("Check the price.");
  const set = {
    name,
    hint: input.hint.trim().slice(0, 200),
    price: Math.round(input.price * 100) / 100,
    features: cleanFeatures(input.features),
    userLimit: cleanLimit(input.userLimit, "The number of people", 10_000),
    storageMb: cleanLimit(input.storageMb, "The storage", 10_000_000),
    emailsPerDay: cleanLimit(input.emailsPerDay, "The emails a day", 100_000),
    isActive: input.isActive,
    updatedAt: new Date(),
  };
  const result = await platformDb.transaction(async (tx) => {
    const [twin] = await tx.select({ key: P.key }).from(P).where(sql`lower(${P.name}) = lower(${name}) AND ${P.key} <> ${input.key}`);
    if (twin) throw new UserError(`There is already a package called ${name}.`);
    let key = input.key;
    if (key) {
      const [u] = await tx.update(P).set(set).where(eq(P.key, key)).returning({ id: P.id });
      if (!u) throw new UserError("That package does not exist any more.");
    } else {
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "package";
      const taken = new Set((await tx.select({ key: P.key }).from(P)).map((r) => r.key));
      key = base;
      for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
      const [{ last }] = await tx.select({ last: sql<number>`coalesce(max(${P.sort}), 0)::int` }).from(P);
      await tx.insert(P).values({ ...set, key, sort: last + 1 });
    }
    const orgs = input.key && input.forAll ? await tx.update(A).set({ features: set.features, userLimit: set.userLimit, storageMb: set.storageMb, emailsPerDay: set.emailsPerDay, updatedAt: new Date() }).where(eq(A.package, key)).returning({ id: A.organizationId }) : [];
    return { key, orgs: orgs.map((o) => o.id) };
  });
  for (const id of result.orgs) await configChanged(id, "access");
  await platformAudit({ admin, action: "package.save", summary: `Package ${name}: USD ${set.price} a month, ${set.features.length} features${input.key ? (input.forAll ? `, changed for its ${result.orgs.length} companies` : ", for new companies only") : ", new"}` });
  return { key: result.key, companies: result.orgs.length };
}

/** Removes a package nobody has. */
export async function deletePackage(admin: PlatformSession, key: string): Promise<void> {
  const p = await getPackage(key);
  const [used] = await platformDb.select({ id: A.organizationId }).from(A).where(eq(A.package, key)).limit(1);
  if (used) throw new UserError("Companies still have this package. Give them another one first, or take it out of the offer.");
  await platformDb.delete(P).where(eq(P.key, key));
  await platformAudit({ admin, action: "package.delete", summary: `Package ${p.name} removed` });
}

/** Gives several companies another package at once. Their own exceptions and fixed settings stay. */
export async function movePackage(admin: PlatformSession, orgIds: number[], key: string, reason: string): Promise<number> {
  const p = await getPackage(key);
  if (!orgIds.length) throw new UserError("Choose the companies first.");
  const moved = await platformDb
    .update(A)
    .set({ package: p.key, features: p.features, userLimit: p.userLimit, storageMb: p.storageMb, emailsPerDay: p.emailsPerDay, updatedAt: new Date() })
    .where(inArray(A.organizationId, orgIds))
    .returning({ id: A.organizationId });
  for (const o of moved) {
    await configChanged(o.id, "access");
    await platformAudit({ admin, action: "access.package", orgId: o.id, summary: `Package changed to ${p.name}`, reason });
  }
  return moved.length;
}
