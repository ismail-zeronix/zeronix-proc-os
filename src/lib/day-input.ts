/**
 * Reading a typed date and the quick choices of the date fields (components/date-field.tsx). Days are plain
 * YYYY-MM-DD strings, worked out in UTC so a day never shifts with the browser's clock.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const parts = (day: string) => [Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))] as const;

/** Today in the browser, as YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  return iso(d.getFullYear(), d.getMonth(), d.getDate());
}

export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(...parts(s)) === s;

/** A day moved by days, months (kept inside the month: 31 Jan + 1 month = 28/29 Feb) or years. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = parts(day);
  return iso(y, m, d + n);
}
export function addMonths(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const last = new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate();
  return iso(y, m + n, Math.min(d, last));
}
export const monthStart = (day: string) => day.slice(0, 8) + "01";
export function monthEnd(day: string): string {
  const [y, m] = parts(day);
  return iso(y, m + 1, 0);
}

/** 2026-12-19 → 19/12/2026, the way dates are written in the Gulf. */
export function dayText(day: string): string {
  return isDay(day) ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : "";
}

/** 2026-12-19 → 19 Dec 2026. */
export function dayShort(day: string): string {
  if (!isDay(day)) return "";
  const [y, m, d] = parts(day);
  return `${d} ${MONTHS[m][0].toUpperCase()}${MONTHS[m].slice(1)} ${y}`;
}

const fullYear = (y: string) => (y.length <= 2 ? 2000 + Number(y) : Number(y));

/**
 * What a person typed, as a day: "" stays empty, null when it cannot be read.
 * Takes 19/12/2026, 19-12-26, 19.12, 19 (this month), 2026-12-19, 19 dec, dec 19 2026, t / today, y / yesterday,
 * tm / tomorrow, +30 / -7 (days), +2w, +1m.
 */
export function readDay(text: string, today: string): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return "";
  if (t === "t" || t === "today") return today;
  if (t === "y" || t === "yesterday") return addDays(today, -1);
  if (t === "tm" || t === "tomorrow") return addDays(today, 1);
  const rel = t.match(/^([+-])\s*(\d{1,4})\s*([dwmy]?)$/);
  if (rel) {
    const n = Number(rel[2]) * (rel[1] === "-" ? -1 : 1);
    if (rel[3] === "w") return addDays(today, n * 7);
    if (rel[3] === "m") return addMonths(today, n);
    if (rel[3] === "y") return addMonths(today, n * 12);
    return addDays(today, n);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return isDay(t) ? t : null;
  const [ty, tm] = parts(today);
  const check = (y: number, m: number, d: number) => {
    const out = iso(y, m, d);
    return d >= 1 && m >= 0 && m <= 11 && out === `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}` ? out : null;
  };
  const num = t.match(/^(\d{1,2})(?:[/.\-\s](\d{1,2})(?:[/.\-\s](\d{2}|\d{4}))?)?$/);
  if (num) return check(num[3] ? fullYear(num[3]) : ty, num[2] ? Number(num[2]) - 1 : tm, Number(num[1]));
  const named = t.match(/^(\d{1,2})\s*([a-z]{3,})\.?,?\s*(\d{2}|\d{4})?$/) ?? t.match(/^([a-z]{3,})\.?\s*(\d{1,2}),?\s*(\d{2}|\d{4})?$/);
  if (named) {
    const dayFirst = /^\d/.test(named[1]);
    const word = dayFirst ? named[2] : named[1];
    const m = MONTHS.indexOf(word.slice(0, 3));
    if (m < 0) return null;
    return check(named[3] ? fullYear(named[3]) : ty, m, Number(dayFirst ? named[1] : named[2]));
  }
  return null;
}

export interface DayChoice {
  label: string;
  day: string;
}

/** The quick choices beside the calendar. Past for a document's own date, future for a due or follow-up date. */
export function dayChoices(today: string, kind: "past" | "future" | "any"): DayChoice[] {
  const past = [
    { label: "Today", day: today },
    { label: "Yesterday", day: addDays(today, -1) },
    { label: "Start of this month", day: monthStart(today) },
    { label: "End of last month", day: addDays(monthStart(today), -1) },
  ];
  const future = [
    { label: "Today", day: today },
    { label: "Tomorrow", day: addDays(today, 1) },
    { label: "In 7 days", day: addDays(today, 7) },
    { label: "In 30 days", day: addDays(today, 30) },
    { label: "End of this month", day: monthEnd(today) },
    { label: "End of next month", day: monthEnd(addMonths(monthStart(today), 1)) },
  ];
  if (kind === "past") return past;
  if (kind === "future") return future;
  return [past[0], past[1], future[1], past[2], future[4]];
}
