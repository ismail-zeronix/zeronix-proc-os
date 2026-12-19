/**
 * Accounts reports, the parts that need no database: periods, the one table shape every report is drawn and exported
 * with, and CSV. Sales count on the invoice date. Opening balances carried from the old system
 * are left out of sales and VAT (they belong to the old system's periods).
 */
export const REPORTS = [
  { key: "vat", label: "VAT summary", hint: "VAT charged minus VAT paid, for the VAT return" },
  { key: "sales", label: "Sales", hint: "By customer, salesperson and month" },
  { key: "profit", label: "Profit per sale", hint: "What each sale really made" },
  { key: "cash", label: "Cash in and out", hint: "Money received and paid, cash and bank" },
] as const;
export type ReportKey = (typeof REPORTS)[number]["key"];
export const isReport = (k: string): k is ReportKey => REPORTS.some((r) => r.key === k);

export const PERIODS = [
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "this-quarter", label: "This quarter" },
  { key: "last-quarter", label: "Last quarter" },
  { key: "this-year", label: "This year" },
  { key: "last-year", label: "Last year" },
] as const;

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** First and last day of a preset period (or of `from`..`to` when both are given), with a label. */
export function periodRange(key: string, today: string, from?: unknown, to?: unknown): { key: string; from: string; to: string; label: string } {
  if (isDay(from) && isDay(to) && from <= to) return { key: "custom", from, to, label: `${from} to ${to}` };
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const q = Math.floor(m / 3) * 3;
  const r: Record<string, [string, string]> = {
    "this-month": [iso(y, m, 1), iso(y, m + 1, 0)],
    "last-month": [iso(y, m - 1, 1), iso(y, m, 0)],
    "this-quarter": [iso(y, q, 1), iso(y, q + 3, 0)],
    "last-quarter": [iso(y, q - 3, 1), iso(y, q, 0)],
    "this-year": [iso(y, 0, 1), iso(y, 11, 31)],
    "last-year": [iso(y - 1, 0, 1), iso(y - 1, 11, 31)],
  };
  const k = key in r ? key : "this-month";
  return { key: k, from: r[k][0], to: r[k][1], label: PERIODS.find((p) => p.key === k)!.label };
}

/** Every month (YYYY-MM) a period touches. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const end = to.slice(0, 7);
  for (let guard = 0; guard < 240; guard++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

export type Cell = string | number | null;
export interface Column {
  label: string;
  /** money: AED with 2 decimals; pct: a percentage; int: a count; date: a YYYY-MM-DD day; text otherwise. */
  kind?: "money" | "pct" | "int" | "date" | "text";
}
export interface ReportTable {
  title: string;
  columns: Column[];
  rows: Cell[][];
  /** A bold last row (totals). */
  total?: Cell[];
  /** Rows to draw bold (sub-totals such as gross profit). */
  strong?: number[];
  /** Row index → how far to indent its first cell (the tree of a balance sheet). */
  levels?: Record<number, number>;
  /** Row index → the page behind it (a total opens its ledger, a ledger line its entry). */
  links?: Record<number, string>;
  note?: string;
}
export interface Report {
  title: string;
  period: string;
  kpis: { label: string; value: number; kind: "money" | "pct" | "int"; hint?: string }[];
  tables: ReportTable[];
  /** Something the reader must know first (the ledger is not switched on yet). */
  notice?: string;
  /** Wide reports print sideways. */
  landscape?: boolean;
}

/**
 * The same report for a company that is not registered for VAT: no VAT column or figure, and no "before VAT". A report that
 * does hold some VAT (a company that registered later) is left as it is.
 */
export function withoutVat(r: Report): Report {
  const some = r.tables.some((t) => t.columns.some((c, i) => c.label === "VAT" && t.rows.some((row) => !!row[i])));
  if (some) return r;
  const words = (s: string) => s.replace(/,? before VAT/g, "");
  return {
    ...r,
    kpis: r.kpis
      // "Before VAT" and "With VAT" are one figure now
      .filter((k) => k.label !== "VAT" && k.label !== "VAT paid" && k.label !== "Before VAT")
      .map((k) => ({ ...k, label: k.label === "With VAT" ? "Total" : words(k.label), hint: k.hint === "before VAT" ? undefined : k.hint })),
    tables: r.tables.map((t) => {
      const total = t.columns.some((c) => c.label === "Total");
      const keep = t.columns.map((c) => c.label !== "VAT" && !(total && c.label === "Before VAT"));
      const cut = (row: Cell[]) => row.filter((_, i) => keep[i]);
      return {
        ...t,
        columns: t.columns.filter((_, i) => keep[i]).map((c) => ({ ...c, label: c.label === "Before VAT" ? "Amount" : words(c.label) })),
        rows: t.rows.map((row) => cut(row).map((c, i) => (i === 0 && c === SALES_BEFORE_VAT ? words(c) : c))),
        total: t.total && cut(t.total),
        note: t.note && words(t.note),
      };
    }),
  };
}
/** The first line of the profit and loss. */
export const SALES_BEFORE_VAT = "Sales (invoiced, before VAT)";

export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10000) / 100 : null);

const csvCell = (v: Cell) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The whole report as one CSV (a block per table), UTF-8 with BOM so Excel opens it correctly. */
export function reportToCsv(r: Report): string {
  const lines: Cell[][] = [[r.title], [r.period], []];
  if (r.kpis.length) {
    for (const k of r.kpis) lines.push([k.label, k.value]);
    lines.push([]);
  }
  for (const t of r.tables) {
    lines.push([t.title]);
    lines.push(t.columns.map((c) => c.label));
    for (const row of t.rows) lines.push(row);
    if (t.total) lines.push(t.total);
    if (t.note) lines.push([t.note]);
    lines.push([]);
  }
  return "﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
