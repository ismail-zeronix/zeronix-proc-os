import "server-only";
import { eq } from "drizzle-orm";
import { runAsOrg } from "@/db";
import { openWork, type FeatureStop } from "@/lib/access/open-work";
import { cleanGrants, featureStates, NO_PLAN, workingFeatures, type Grant, type OrgPlan, type SettingLock } from "@/lib/access/resolve";
import type { PlatformSession } from "@/lib/auth/platform-token";
import { dubaiToday } from "@/lib/dates";
import { configChanged } from "@/lib/org-config";
import { platformValues, writeFixed } from "@/lib/settings/values";
import { UserError } from "@/lib/user-error";
import { featureDef, FEATURES, type FeatureKey } from "@/modules";
import { settingByKey, settingProblem, fromText } from "@/modules/settings";
import { platformDb, schema } from "./db";
import { cleanLimit, getPackage } from "./packages";
import { platformAudit } from "./session";

const A = schema.orgAccess;

/** What the platform gave one company. */
export async function getAccess(orgId: number) {
  const [a] = await platformDb.select().from(A).where(eq(A.organizationId, orgId));
  return a ?? { ...NO_PLAN, organizationId: orgId, features: [] as string[], showMore: false, storageMb: null, emailsPerDay: null, updatedAt: new Date(0) };
}

/** Every setting of the company as it stands now, as text (console › Settings). */
export const companySettings = (orgId: number): Promise<Record<string, string>> => runAsOrg(orgId, () => platformValues(orgId));

export interface AccessInput {
  package?: string;
  exceptions?: Record<string, unknown>;
  locks?: Record<string, unknown>;
  showMore?: boolean;
  userLimit?: number | null;
  storageMb?: number | null;
  emailsPerDay?: number | null;
  reason: string;
}

function cleanLocks(input: Record<string, unknown>): Record<string, SettingLock> {
  const out: Record<string, SettingLock> = {};
  for (const [key, v] of Object.entries(input)) {
    const s = settingByKey(key);
    if (!s || !v || typeof v !== "object") continue;
    const l = v as SettingLock;
    const value = typeof l.value === "string" ? l.value : undefined;
    if (value !== undefined) {
      const bad = settingProblem(s.def, fromText(s.def, value));
      if (bad) throw new UserError(bad);
    }
    if (value !== undefined || l.hidden) out[key] = { ...(value !== undefined ? { value } : {}), ...(l.hidden ? { hidden: true } : {}) };
  }
  return out;
}

const words = (g: Grant) => (g.to === "off" ? "off" : g.until ? `on until ${g.until}` : "on");

/** What changed, in one line for the history. */
function difference(before: OrgPlan, after: OrgPlan, name: string): string {
  const parts: string[] = [];
  if (before.package !== after.package) parts.push(`package ${name}`);
  for (const f of FEATURES) {
    const [a, b] = [before.exceptions[f.key], after.exceptions[f.key]];
    if (JSON.stringify(a) !== JSON.stringify(b)) parts.push(`${f.label} ${b ? words(b) : "as in the package"}`);
  }
  for (const k of new Set([...Object.keys(before.locks), ...Object.keys(after.locks)])) {
    const [a, b] = [before.locks[k], after.locks[k]];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const label = settingByKey(k)?.def.label ?? k;
    parts.push(b ? `“${label}” ${b.value !== undefined ? `fixed to ${b.value || "empty"}` : ""}${b.hidden ? " hidden" : ""}` : `“${label}” free again`);
  }
  if (before.userLimit !== after.userLimit) parts.push(`people ${after.userLimit ?? "no limit"}`);
  return parts.join(", ");
}

/** What would be hidden by this change: stock, open orders, running projects. Asked before saving. */
export async function whatItHides(orgId: number, next: { package: string; exceptions: Record<string, unknown> }): Promise<{ label: string; stop: FeatureStop }[]> {
  const now = await getAccess(orgId);
  const features = next.package === now.package ? now.features : (await getPackage(next.package)).features;
  const on = (p: OrgPlan) => workingFeatures(featureStates(p, new Set(), dubaiToday()));
  const [was, will] = [on(now), on({ ...now, features, exceptions: cleanGrants(next.exceptions) })];
  const gone = [...was].filter((k) => !will.has(k)) as FeatureKey[];
  if (!gone.length) return [];
  return runAsOrg(orgId, async () => (await Promise.all(gone.map(async (k) => ({ label: featureDef(k).label, stop: await openWork(k) })))).flatMap((x) => (x.stop ? [{ label: x.label, stop: x.stop }] : [])));
}

/**
 * Saves what one company gets: package, exceptions, limits and fixed settings; what is left out stays as it is. Deletes
 * nothing: a feature that goes off keeps its data. A fixed value kept outside the settings table (company, books) is
 * written there at once.
 */
export async function setAccess(admin: PlatformSession, orgId: number, input: AccessInput): Promise<void> {
  const before = await getAccess(orgId);
  const key = input.package ?? before.package;
  if (!key) throw new UserError("Choose a package.");
  const p = await getPackage(key);
  const reason = input.reason.trim();
  const locks = input.locks ? cleanLocks(input.locks) : before.locks;
  const limit = (v: number | null | undefined, now: number | null, what: string, max: number) => (v === undefined ? now : cleanLimit(v, what, max));
  const set = {
    package: p.key,
    // a package that changed for new companies only stays as it was given
    features: p.key === before.package ? before.features : p.features,
    exceptions: input.exceptions ? cleanGrants(input.exceptions) : before.exceptions,
    locks,
    showMore: input.showMore ?? before.showMore,
    userLimit: limit(input.userLimit, before.userLimit, "The number of people", 10_000),
    storageMb: limit(input.storageMb, before.storageMb, "The storage", 10_000_000),
    emailsPerDay: limit(input.emailsPerDay, before.emailsPerDay, "The emails a day", 100_000),
    updatedAt: new Date(),
  };
  const said = difference(before, set, p.name);
  if (said && reason.length < 3) throw new UserError("Say why, in a few words. It goes into the history.");
  const limits = [set.storageMb !== before.storageMb && `storage ${set.storageMb ?? "no limit"} MB`, set.emailsPerDay !== before.emailsPerDay && `emails a day ${set.emailsPerDay ?? "no limit"}`, set.showMore !== before.showMore && (set.showMore ? "shows what it could add" : "shows only what it has")].filter(Boolean).join(", ");
  await platformDb.insert(A).values({ organizationId: orgId, ...set }).onConflictDoUpdate({ target: A.organizationId, set });
  await configChanged(orgId, "access");
  await configChanged(orgId, "settings");
  const fixed = Object.fromEntries(Object.entries(locks).flatMap(([k, l]) => (l.value !== undefined && l.value !== before.locks[k]?.value ? [[k, l.value]] : [])));
  if (Object.keys(fixed).length) await runAsOrg(orgId, () => writeFixed(orgId, fixed));
  await platformAudit({ admin, action: "access.change", orgId, summary: [said, limits].filter(Boolean).join(", ") || "Saved without changes", reason });
}

/** Gives a company the same access as another one. */
export async function copyAccess(admin: PlatformSession, toId: number, fromId: number, reason: string): Promise<void> {
  if (toId === fromId) throw new UserError("Choose another company.");
  const from = await getAccess(fromId);
  if (!from.package) throw new UserError("That company has no package yet.");
  await setAccess(admin, toId, { package: from.package, exceptions: from.exceptions, locks: from.locks, showMore: from.showMore, userLimit: from.userLimit, storageMb: from.storageMb, emailsPerDay: from.emailsPerDay, reason });
}
