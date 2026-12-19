import { FEATURES, featureDef, isFeature, isRight, rightDef, RIGHTS, type FeatureKey, type Right } from "@/modules";
import { roleDef, type RoleKey } from "@/modules/roles";

/**
 * Who may do what, worked out in one place: platform → owner → role → person. A lower level only chooses inside what the
 * level above allows. No database here: the same answer draws the menu, guards the server and is easy to test.
 */

/** The platform's word about one feature of one company, next to what its package says. */
export interface Grant {
  to: "on" | "off";
  /** A trial: the last day it counts (company time). After it, the package decides again. */
  until?: string | null;
}

/** The platform's word about one setting of one company. */
export interface SettingLock {
  /** The value the company has, whatever it saved itself. Absent: only hidden. */
  value?: string;
  /** Not shown to the company at all. */
  hidden?: boolean;
}

/** What the platform gave a company (org_access). The company's own database user can only read it. */
export interface OrgPlan {
  package: string;
  /** What the package held when it was given (a package can change for new companies only). */
  features: readonly string[];
  exceptions: Readonly<Record<string, Grant>>;
  locks: Readonly<Record<string, SettingLock>>;
  userLimit: number | null;
}

/** No row, no extras: only what every company always has (invoices, bills, the books). */
export const NO_PLAN: OrgPlan = { package: "", features: [], exceptions: {}, locks: {}, userLimit: null };

export type Why = "package" | "given" | "trial" | "not_given" | "taken" | "owner_off" | "needs";

export interface FeatureState {
  key: FeatureKey;
  /** The platform allows it. */
  allowed: boolean;
  /** It works: allowed, switched on by the owner, and what it needs works. */
  on: boolean;
  why: Why;
  /** The last day of a trial that counts today. */
  until?: string;
  /** What it waits for (why = needs). */
  needs?: FeatureKey;
}

/** `off`: the features the owner switched off. `today`: the day in the company's time (YYYY-MM-DD). */
export function featureStates(plan: OrgPlan, off: ReadonlySet<string>, today: string): FeatureState[] {
  const states = new Map<FeatureKey, FeatureState>();
  const work = (key: FeatureKey): FeatureState => {
    const done = states.get(key);
    if (done) return done;
    const def = featureDef(key);
    const { allowed, why, until } = allowedBy(plan, key, today);
    let state: FeatureState = { key, allowed, on: allowed, why, ...(until ? { until } : {}) };
    if (allowed && off.has(key)) state = { ...state, on: false, why: "owner_off" };
    else if (allowed && def.needs && !work(def.needs).on) state = { ...state, on: false, why: "needs", needs: def.needs };
    states.set(key, state);
    return state;
  };
  return FEATURES.map((f) => work(f.key));
}

function allowedBy(plan: OrgPlan, key: FeatureKey, today: string): { allowed: boolean; why: Why; until?: string } {
  const g = plan.exceptions[key];
  if (g && (!g.until || g.until >= today)) return g.to === "on" ? { allowed: true, why: g.until ? "trial" : "given", ...(g.until ? { until: g.until } : {}) } : { allowed: false, why: "taken" };
  return plan.features.includes(key) ? { allowed: true, why: "package" } : { allowed: false, why: "not_given" };
}

export const workingFeatures = (states: readonly FeatureState[]): Set<FeatureKey> => new Set(states.filter((s) => s.on).map((s) => s.key));

/** A company's own changes to a ready role: right → allowed or not. */
export type RoleChanges = Readonly<Record<string, boolean>>;

/** What only a company registered for VAT has: without them the return, its reports and its alerts are not there. */
const VAT_RIGHTS: readonly Right[] = ["vat.see", "vat.make"];

/** What a role allows, leaving out everything that belongs to a feature that does not work, and VAT where the company is not registered. */
export function rightsOf(role: RoleKey, changes: RoleChanges | null | undefined, features: ReadonlySet<FeatureKey>, vat = true): Set<Right> {
  const base = roleDef(role).rights;
  const out = new Set<Right>();
  for (const r of RIGHTS) {
    const said = changes?.[r.key];
    if ((said ?? base.has(r.key)) && (!r.feature || features.has(r.feature))) out.add(r.key);
  }
  // the plan is the owner's alone, whatever a copied role says
  if (role !== "owner") out.delete("plan.manage");
  if (!vat) for (const r of VAT_RIGHTS) out.delete(r);
  return out;
}

/** Cleans what a company typed for its own role: known rights only, and only where they differ from the ready role. */
export function cleanChanges(base: RoleKey, changes: Record<string, unknown>): Record<string, boolean> {
  const has = roleDef(base).rights;
  return Object.fromEntries(Object.entries(changes).filter(([k, v]) => isRight(k) && typeof v === "boolean" && k !== "plan.manage" && v !== has.has(k))) as Record<string, boolean>;
}

/** Rights in `wanted` that the person giving them does not have themselves: nobody can hand out more than they hold. */
export function beyond(wanted: Iterable<Right>, mine: ReadonlySet<Right>, features: ReadonlySet<FeatureKey>): Right[] {
  return [...wanted].filter((r) => {
    const f = rightDef(r).feature;
    return !mine.has(r) && (!f || features.has(f));
  });
}

/** The same cleaning for what the console sends: known features, real dates. */
export function cleanGrants(input: Record<string, unknown>): Record<string, Grant> {
  const out: Record<string, Grant> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!isFeature(k) || !v || typeof v !== "object") continue;
    const g = v as Partial<Grant>;
    if (g.to !== "on" && g.to !== "off") continue;
    out[k] = g.until && /^\d{4}-\d{2}-\d{2}$/.test(g.until) ? { to: g.to, until: g.until } : { to: g.to };
  }
  return out;
}

/** Why a feature does not work, in words for the person in front of the screen. */
export function whyNot(s: FeatureState): string {
  if (s.on) return "";
  if (s.why === "owner_off") return "It is switched off in Settings › Features.";
  if (s.why === "needs" && s.needs) return `It needs ${featureDef(s.needs).label}, which is off.`;
  return "It is not part of your plan.";
}
