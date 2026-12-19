/** Reading what people have in their files: headings, amounts, dates, yes and no. Pure. */
import { isDay } from "@/lib/validation";
import { columnFields, type ImportField } from "./kinds";

export type Cell = string | number | null;

/** Arabic and Persian digits, and the Arabic decimal and thousands signs, as ours. */
const latin = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");

/** A cell as text: no spaces around it, no invisible marks that right-to-left files carry. */
export const cellText = (v: Cell | undefined): string => (v == null ? "" : String(v).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\u00a0/g, " ").trim());

/** A heading as it is compared: "Invoice No." → "invoiceno"; Arabic letters written one way. */
export const headingKey = (s: string): string =>
  cellText(s)
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/[^a-z0-9ء-ي]+/g, "");

/**
 * "1,234.500", "(50)", "-50", "50 Cr", "OMR 1,234", "1234.5 د.إ" as a number; null when it is not one, 0 when empty. The
 * currency beside the figure is not looked at: which currency it is, is a column of its own.
 */
export function readAmount(v: string): number | null {
  let s = latin(v).trim();
  if (!s || /^[-–—]$/.test(s)) return 0;
  const credit = /[\d)]\s*cr\.?$/i.test(s);
  s = s.replace(/\s*(?:dr|cr)\.?$/i, "");
  const negative = /^\(.*\)$/.test(s) || /^[^\d]*[-−]/.test(s) || /\d\s*-$/.test(s);
  // a currency code or sign in front or behind, nothing else
  const m = s.replace(/[()\s,'−-]/g, "").match(/^(?:[a-z]{1,3}\.?|[^\d.a-z]{1,6}(?:\.[^\d.a-z]{1,6})*\.?)?(\d*\.?\d+|\d+\.)(?:[a-z]{1,3}|[^\d.a-z]{1,6}(?:\.[^\d.a-z]{1,6})*\.?)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  return n === 0 ? 0 : negative !== credit ? -n : n;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");
const dayOf = (y: number, m: number, d: number): string | null => {
  const year = y < 100 ? 2000 + y : y;
  const s = `${year}-${two(m)}-${two(d)}`;
  return isDay(s) ? s : null;
};
const numbers = (v: string) => latin(v).match(/^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4}|\d{2})\b/);

export type DateOrder = "dmy" | "mdy";

/** A date as YYYY-MM-DD; null when it is not one, "" when empty. `order` says how 03/04/2026 is read. */
export function readDate(v: string, order: DateOrder): string | null {
  const s = latin(v).trim();
  if (!s) return "";
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return dayOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const n = numbers(s);
  if (n) return order === "mdy" ? dayOf(Number(n[3]), Number(n[1]), Number(n[2])) : dayOf(Number(n[3]), Number(n[2]), Number(n[1]));
  const named = s.match(/^(\d{1,2})[\s\-/.]*([a-z]{3})[a-z]*[\s\-/.,]*(\d{4}|\d{2})\b/i) ?? s.match(/^([a-z]{3})[a-z]*[\s\-/.]*(\d{1,2})[\s,\-/.]+(\d{4}|\d{2})\b/i);
  if (named) {
    const [day, month] = /^\d/.test(named[1]) ? [named[1], named[2]] : [named[2], named[1]];
    const m = MONTHS.indexOf(month.toLowerCase());
    return m < 0 ? null : dayOf(Number(named[3]), m + 1, Number(day));
  }
  // a date Excel kept as its number of days (25569 is 1 January 1970)
  if (/^\d{5}(\.\d+)?$/.test(s) && Number(s) > 30000 && Number(s) < 80000) return new Date((Math.floor(Number(s)) - 25569) * 86_400_000).toISOString().slice(0, 10);
  return null;
}

/** Day first, unless the file itself shows it is not: 03/25/2026. */
export function dateOrder(values: readonly string[]): DateOrder {
  for (const v of values) {
    const n = numbers(v);
    if (n && Number(n[2]) > 12 && Number(n[1]) <= 12) return "mdy";
  }
  return "dmy";
}

/** Yes or no; null when it is neither, undefined when empty. An "Inventory" item type (Zoho, Odoo) is a yes. */
export function readYes(v: string): boolean | null | undefined {
  const s = v.trim().toLowerCase();
  if (!s) return undefined;
  if (/^(y|yes|true|1|x|on|نعم|inventory|inventory items?|storable( product)?)$/.test(s)) return true;
  if (/^(n|no|false|0|off|لا|sales|purchases|sales and purchases|service|services|non-?inventory( item)?|consu|consumable)$/.test(s)) return false;
  return null;
}

/** Days to pay from "30", "Net 30", "30 Days"; 0 from "Cash" or "Due on receipt"; null when it cannot be read, undefined when empty. */
export function readDays(v: string): number | null | undefined {
  const s = latin(v).trim();
  if (!s) return undefined;
  if (/cash|receipt|immediate|^cod$|advance/i.test(s)) return 0;
  const m = s.match(/(\d{1,3})(?:\.0+)?(?!\d)/);
  return m && Number(m[1]) <= 365 ? Number(m[1]) : null;
}

/** Which column is which field: every field takes the best heading it knows, and a column is used once. */
export function guessColumns(headers: readonly string[], fields: readonly ImportField[]): Record<string, number> {
  const keys = headers.map(headingKey);
  const taken = new Set<number>();
  const out: Record<string, number> = {};
  const take = (f: ImportField, i: number) => {
    if (i < 0 || taken.has(i)) return false;
    out[f.key] = i;
    taken.add(i);
    return true;
  };
  const all = columnFields(fields);
  // our own words first (the template), then the headings of other systems
  for (const f of all) take(f, keys.indexOf(headingKey(f.label)));
  for (const f of all) if (out[f.key] === undefined) for (const name of f.is ?? []) if (take(f, keys.indexOf(headingKey(name)))) break;
  return out;
}

/** The row with the headings: the one among the first rows where the most fields are found. -1 when there is none. */
export function findHeader(grid: readonly Cell[][], fields: readonly ImportField[]): number {
  let best = -1;
  let most = 0;
  for (const [i, row] of grid.slice(0, 30).entries()) {
    const texts = row.map(cellText);
    if (texts.filter(Boolean).length < 2) continue;
    const found = guessColumns(texts, fields);
    const score = Object.keys(found).length + (fields.some((f) => f.required && found[f.key] !== undefined) ? 1 : 0);
    if (score > most) [best, most] = [i, score];
  }
  if (best >= 0) return best;
  // nothing known: the first row with words in at least two columns, so the person can choose
  return grid.slice(0, 30).findIndex((r) => r.map(cellText).filter((t) => t && readAmount(t) === null).length >= 2);
}

/** A total or an empty line of a printed report: not a row. In a list of accounts "Total current assets" is one too. */
export const isFooter = (cells: readonly string[], accounts = false): boolean => {
  const first = cells.find(Boolean) ?? "";
  return !first || /^(grand |sub[ -]?)?totals?\s*:?$/i.test(first) || /^(الاجمالي|الإجمالي|المجموع)\s*:?$/.test(first) || (accounts && /^(grand |sub[ -]?)?total\b/i.test(first));
};

/** Two-letter windows over a name, to find "Al Noor Trading" for "Al Nour Trading". */
const grams = (s: string): Set<string> => {
  const t = ` ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
};

/** Finds the name most like another one, or null when none is close. Built once for a list, asked for every row. */
export function nearest<T>(list: readonly T[], keyOf: (t: T) => string): (key: string) => T | null {
  const at = new Map<string, number[]>();
  const sizes = list.map((t, i) => {
    const g = grams(keyOf(t));
    for (const x of g) (at.get(x) ?? at.set(x, []).get(x)!).push(i);
    return g.size;
  });
  return (key) => {
    if (key.length < 4) return null;
    const g = grams(key);
    const shared = new Map<number, number>();
    for (const x of g) for (const i of at.get(x) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    let best: T | null = null;
    let top = 0.72;
    for (const [i, n] of shared) {
      const like = (2 * n) / (g.size + sizes[i]);
      if (like >= top) [best, top] = [list[i], like + 1e-9];
    }
    return best;
  };
}
