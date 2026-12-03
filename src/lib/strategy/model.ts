/**
 * The words of the Strategy app: plan › task › subtask, statuses and priorities, and the date helpers. Pure, so pages,
 * dialogs in the browser, the server actions and the tests all share one list.
 */

export const KINDS = ["plan", "task", "subtask"] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = { plan: "Plan", task: "Task", subtask: "Subtask" };

/** The level below each one; a subtask has none. */
export function childKind(kind: Kind): Kind | null {
  const i = KINDS.indexOf(kind);
  return i >= 0 && i < KINDS.length - 1 ? KINDS[i + 1] : null;
}

/** The level a parent of `kind` must be: one up. Plans have none. */
export function parentKind(kind: Kind): Kind | null {
  const i = KINDS.indexOf(kind);
  return i > 0 ? KINDS[i - 1] : null;
}

/** Tasks and subtasks are the work that is counted; a plan only groups it. */
export const isWork = (kind: Kind) => kind === "task" || kind === "subtask";

/** Every status a row can hold. "draft" is from before 2026-12-03 and no longer set. */
export const STATUSES = ["draft", "not_started", "in_progress", "blocked", "review", "done", "cancelled", "deferred"] as const;
export type Status = (typeof STATUSES)[number];

/** The statuses people pick from (review is reached by marking done when a reviewer is set). */
export const PICK_STATUSES: readonly Status[] = ["not_started", "in_progress", "blocked", "done", "deferred", "cancelled"];

export const STATUS_LABEL: Record<Status, string> = {
  draft: "Not started",
  not_started: "Not started",
  in_progress: "In progress",
  blocked: "Blocked",
  review: "Waiting for review",
  done: "Done",
  cancelled: "Cancelled",
  deferred: "On hold",
};

/** Badge colours: never the only sign (the label is always shown). */
export const STATUS_TONE: Record<Status, string> = {
  draft: "bg-muted text-foreground",
  not_started: "bg-muted text-foreground",
  in_progress: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  blocked: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  review: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  cancelled: "bg-muted text-muted-foreground line-through",
  deferred: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};

/** Statuses that take the item out of the count (its history stays). */
export const OUT_OF_SCOPE: readonly Status[] = ["draft", "cancelled", "deferred"];
/** Finished one way or another: nothing left to do. */
export const CLOSED: readonly Status[] = ["done", "cancelled", "deferred"];
/** Statuses that need a reason when set. */
export const NEEDS_REASON: readonly Status[] = ["blocked", "cancelled", "deferred"];

export const PRIORITIES = ["low", "normal", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High" };

/* ---------- quarters and weeks (calendar days as YYYY-MM-DD) ---------- */

/** "2027-Q1" for a day. */
export function quarterOf(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
}

/** First and last day of a quarter key. */
export function quarterRange(q: string): { from: string; to: string } {
  const [y, n] = [Number(q.slice(0, 4)), Number(q.slice(-1))];
  const m = (n - 1) * 3 + 1;
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(y, m + 2, 0));
  return { from, to: end.toISOString().slice(0, 10) };
}

/** The quarters a period covers, in order. */
export function quartersBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let q = quarterOf(from);
  for (let i = 0; i < 40; i++) {
    out.push(q);
    const { to: end } = quarterRange(q);
    if (end >= to) break;
    const next = new Date(Date.parse(end + "T00:00:00Z") + 86400_000).toISOString().slice(0, 10);
    q = quarterOf(next);
  }
  return out;
}

/** The Monday of the week a day falls in (weeks start on Monday). */
export function weekOf(day: string): string {
  const d = new Date(day + "T00:00:00Z");
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86400_000).toISOString().slice(0, 10);
}

/** First day of the month of a day. */
export const monthOf = (day: string) => day.slice(0, 7) + "-01";

/** Last day of the month of a day. */
export function monthEnd(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The months (first days) a period covers, in order. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const last = to.slice(0, 7);
  for (let i = 0; i < 120; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key + "-01");
    if (key >= last) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** "Jan 2027" */
export function monthLabel(day: string): string {
  return new Date(day.slice(0, 7) + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** "12 Jan 2027" */
export function dayText(day: string): string {
  return new Date(day.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
