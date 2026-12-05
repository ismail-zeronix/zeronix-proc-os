/**
 * The "change" rows of a deal timeline: what a field edit did, written as "old → new", so the admin sees every edit
 * (value, close date, next step, contact...) and not only calls and stage moves. Pure, so the tests and every action
 * write the same words.
 */
import { CHECKS } from "@/lib/sales";
import { nextStepText } from "@/lib/next-step";

export interface DealFields {
  title: string;
  requirement: string;
  source: string;
  valueAed: number | null;
  expectedClose: string | null;
  followUpAt: Date | null;
  nextStep: string;
  /** The contact's name ("" = none). */
  contact: string;
}

const aed = (v: number | null) => (v == null ? "none" : `AED ${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "none");
const cut = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? 0) === (b?.getTime() ?? 0);

/** One line per changed field, or [] when nothing changed. `after` holds only the fields being saved. */
export function dealChanges(before: DealFields, after: Partial<DealFields>): string[] {
  const out: string[] = [];
  if (after.title !== undefined && after.title !== before.title) out.push(`Title "${cut(before.title)}" → "${cut(after.title)}"`);
  if (after.valueAed !== undefined && Number(after.valueAed ?? -1) !== Number(before.valueAed ?? -1)) out.push(`Value ${aed(before.valueAed)} → ${aed(after.valueAed)}`);
  if (after.expectedClose !== undefined && (after.expectedClose || null) !== (before.expectedClose || null)) out.push(`Close date ${day(before.expectedClose)} → ${day(after.expectedClose || null)}`);
  const whenChanged = after.followUpAt !== undefined && !same(after.followUpAt, before.followUpAt);
  const whatChanged = after.nextStep !== undefined && after.nextStep !== before.nextStep;
  if (whenChanged || whatChanged) {
    const was = before.followUpAt || before.nextStep ? nextStepText(before.nextStep, before.followUpAt) : "none";
    const now = nextStepText(after.nextStep ?? before.nextStep, after.followUpAt !== undefined ? after.followUpAt : before.followUpAt);
    out.push(`Next step ${was} → ${now}`);
  }
  if (after.contact !== undefined && after.contact !== before.contact) out.push(`Contact ${before.contact || "none"} → ${after.contact || "none"}`);
  if (after.source !== undefined && after.source !== before.source) out.push(`Source ${before.source || "none"} → ${after.source || "none"}`);
  if (after.requirement !== undefined && after.requirement.trim() !== before.requirement.trim()) out.push("Requirement edited");
  return out;
}

/** The qualification checklist: what was ticked and unticked. */
export function checkChanges(before: Record<string, boolean>, after: Record<string, boolean>): string[] {
  const on = CHECKS.filter((c) => after[c.key] && !before[c.key]).map((c) => c.label);
  const off = CHECKS.filter((c) => !after[c.key] && before[c.key]).map((c) => c.label);
  return [...(on.length ? [`Qualification ticked: ${on.join(", ")}`] : []), ...(off.length ? [`Qualification unticked: ${off.join(", ")}`] : [])];
}
