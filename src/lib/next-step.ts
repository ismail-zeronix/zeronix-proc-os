/**
 * The "next step" chips shown when a salesman logs a call or message on a deal: each turns into a follow-up time
 * (deals.follow_up_at) inside working hours, skipping off days. Pure, so the form and the tests agree. UAE time (UTC+4).
 */
import { dubaiMinutes, isOffDay, type WorkHours } from "@/lib/attendance";
import { dubaiToday } from "@/lib/dates";

export const NEXT_STEPS = [
  { key: "later", label: "In 2 hours" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "2days", label: "In 2 days" },
  { key: "week", label: "Next week" },
] as const;

export type NextStepKey = (typeof NEXT_STEPS)[number]["key"];

/** The instant a UAE day reaches `minutes` after midnight. */
function at(day: string, minutes: number): Date {
  return new Date(Date.parse(`${day}T00:00:00+04:00`) + minutes * 60_000);
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The first working day on or after `day` (gives up after two weeks of off days). */
export function workingDayFrom(day: string, hours: WorkHours): string {
  let d = day;
  for (let i = 0; i < 14 && isOffDay(d, hours); i++) d = addDays(d, 1);
  return d;
}

/** Half an hour after the day starts: time to read mail before calling. */
function morning(hours: WorkHours) {
  return Math.min(hours.start + 30, hours.end);
}

export function nextStepAt(key: NextStepKey, hours: WorkHours, now = new Date()): Date {
  const today = dubaiToday(now);
  if (key === "later") {
    const min = dubaiMinutes(now) + 120;
    // still inside today's hours: two hours from now; otherwise first thing on the next working day
    if (!isOffDay(today, hours) && min < hours.end) return new Date(now.getTime() + 120 * 60_000);
    return at(workingDayFrom(addDays(today, 1), hours), morning(hours));
  }
  const days = key === "tomorrow" ? 1 : key === "2days" ? 2 : 7;
  return at(workingDayFrom(addDays(today, days), hours), morning(hours));
}

/** A date typed in the picker (YYYY-MM-DD) as a follow-up time: that morning. */
export function dayToFollowUp(day: string, hours: WorkHours): Date {
  return at(day, morning(hours));
}

/** Quick picks for what the next step is (deals.next_step); any text is allowed. */
export const NEXT_ACTIONS = ["Call back", "Send quote", "Chase quote", "Visit", "Get decision"] as const;

/** Something a deal must have before it can sit at a stage. */
export type StageNeed = "next" | "value" | "close";

export const NEED_LABEL: Record<StageNeed, string> = { next: "the next step (what and when)", value: "the deal value", close: "the expected close date" };

/**
 * What a deal still lacks to sit at `stage`. Every open deal has a next step in the future (what + when, as in
 * Pipedrive's activity-based selling); Quoted needs a value and Negotiation also a close date (Zoho Blueprint style).
 * Won and lost need nothing.
 */
export function stageNeeds(
  stage: string,
  d: { followUpAt: Date | string | null; nextStep: string; valueAed: number | null; expectedClose: string | null },
  now = Date.now(),
): StageNeed[] {
  if (stage === "won" || stage === "lost") return [];
  const need: StageNeed[] = [];
  const when = d.followUpAt ? new Date(d.followUpAt).getTime() : 0;
  if (!when || when < now || !d.nextStep.trim()) need.push("next");
  if ((stage === "quoted" || stage === "negotiation") && !(Number(d.valueAed) > 0)) need.push("value");
  if (stage === "negotiation" && !d.expectedClose) need.push("close");
  return need;
}

const whenFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "Tue 9 Dec, 10:00" in UAE time; usable on the server and in the browser. */
export function formatWhen(d: Date | string): string {
  return whenFmt.format(typeof d === "string" ? new Date(d) : d);
}

/** "Send quote · Tue 9 Dec, 10:00" for the timeline and lists (UAE time). */
export function nextStepText(what: string, when: Date | string | null): string {
  if (!when) return what || "No next step";
  return `${what || "Follow up"} · ${formatWhen(when)}`;
}
