/**
 * Money, the one place it is rounded, counted and written. Pure, so client components use it too.
 *
 * Every function takes the currency (or its decimals): a dirham has 100 fils, an Omani rial 1000 baisa. There is no
 * default on purpose, and no "current currency" kept anywhere, so a company's amounts can only be rounded its own way.
 *
 * Sums are done in minor units (fils, baisa): whole numbers, so they never drift the way floats do (0.1 + 0.2). The
 * database keeps three decimals, enough for every currency; convert at the edges with toMinor / fromMinor. Rounding is
 * half away from zero, the same everywhere, so ledger amounts match the documents.
 */
import type { CurrencyFormat, Dp } from "./currency";

export type { CurrencyFormat, Dp };

const factor = (dp: Dp) => (dp === 3 ? 1000 : 100);

/**
 * For adding up and taking away amounts that are already amounts of a currency (stored figures, document totals):
 * three decimals hold every currency exactly, so this needs no company. Anything that makes new decimals (a
 * percentage, quantity times price, an average) must round with the company's own decimals instead.
 */
export const EXACT: Dp = 3;

/** 12.345 → 1235 fils, or 12345 baisa. Accepts the strings Postgres returns for numeric columns. */
export function toMinor(amount: number | string, dp: Dp): number {
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(n)) throw new Error(`Not an amount: ${amount}`);
  const sign = n < 0 ? -1 : 1;
  // the tiny nudge lifts values like 1.005 (stored as 1.00499999…) to where people expect them
  return sign * Math.round(Math.abs(n) * factor(dp) + 1e-7);
}

/** 1235 → 12.35 with two decimals, 1.235 with three (and never -0, which would print as -0.00). */
export const fromMinor = (minor: number, dp: Dp): number => {
  if (!Number.isInteger(minor)) throw new Error(`Minor units must be whole: ${minor}`);
  return minor / factor(dp) || 0;
};

/** An amount rounded to the currency: 2.345 → 2.35 in dirhams, 2.345 in rials. Non-numbers pass through. */
export const roundMoney = (n: number, dp: Dp): number => (Number.isFinite(n) ? fromMinor(toMinor(n, dp), dp) : n);

/**
 * A sum or difference of amounts that are already in a currency, freed of float noise (0.1 + 0.2 → 0.3). Exact for every
 * currency (see EXACT); never use it to round something new, such as tax or quantity times price.
 */
export const exact = (n: number): number => roundMoney(n, EXACT);

/** Thousandths of the currency, for adding up amounts that are already in it: exact for fils and baisa alike. */
export const toMilli = (amount: number | string): number => toMinor(amount, EXACT);
export const fromMilli = (milli: number): number => fromMinor(milli, EXACT);

/** A quantity, kept to three decimals (2.125 kg, 0.375 m³), the same way amounts are rounded. */
export const roundQty = (n: number): number => roundMoney(n, 3);

/** True when the amount has no more decimals than the currency allows (12.345 is not an amount in dirhams). */
export const fitsCurrency = (n: number, dp: Dp): boolean => Math.abs(roundMoney(n, dp) - n) < 1e-9;

export const sumMinor = (values: readonly number[]): number => values.reduce((s, v) => s + v, 0);

/** Percentage of an amount in minor units, rounded half away from zero: 5% of 1999 fils → 100. */
export function pctOf(minor: number, ratePct: number): number {
  const exact = (minor * ratePct) / 100;
  const sign = exact < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(exact) + 1e-9);
}

/**
 * Splits an amount over weights so the parts add up exactly (largest remainder). Used to spread a document-level
 * figure (VAT, a discount, a foreign-exchange difference) over its lines. All-zero weights split evenly.
 */
export function allocate(minor: number, weights: readonly number[]): number[] {
  if (!Number.isInteger(minor)) throw new Error(`Minor units must be whole: ${minor}`);
  if (weights.length === 0) return [];
  const w = weights.some((x) => x !== 0) ? weights.map((x) => Math.abs(x)) : weights.map(() => 1);
  const total = sumMinor(w);
  const sign = minor < 0 ? -1 : 1;
  const abs = Math.abs(minor);
  const raw = w.map((x) => (abs * x) / total);
  const parts = raw.map(Math.floor);
  let left = abs - sumMinor(parts);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts.map((p) => p * sign);
}

/** The figure alone, with the currency's decimals: 1,250.000 in rials, 1,250.00 in dirhams. */
export const formatAmount = (n: number, c: Pick<CurrencyFormat, "decimals">): string =>
  (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });

/** The figure with its code, for running text: "OMR 1,250.000". */
export const money = (n: number, c: CurrencyFormat): string => `${c.code} ${formatAmount(n, c)}`;

/** Short, for tight spaces, charts and tiles: "AED 950", "AED 12.5k", "OMR 1.2M"; "-" when there is none. */
export function moneyShort(value: number | null | undefined, c: Pick<CurrencyFormat, "code">): string {
  if (value == null) return "-";
  const abs = Math.abs(value);
  const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.0$/, "");
  if (abs >= 1_000_000) return `${c.code} ${trim(value / 1_000_000, abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${c.code} ${trim(value / 1_000, abs >= 100_000 ? 0 : 1)}k`;
  return `${c.code} ${Math.round(value)}`;
}

/** Whole units only, for rough values such as what a deal is worth: "OMR 12,500"; "-" when there is none. */
export const moneyWhole = (value: number | null | undefined, c: Pick<CurrencyFormat, "code">): string =>
  value == null ? "-" : `${c.code} ${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** The printers of one company's currency, so a page writes money(n) once it has them (lib/org companyMoney, useMoney). */
export const printersOf = (c: CurrencyFormat) => ({
  currency: c,
  money: (n: number) => money(n, c),
  short: (n: number | null | undefined) => moneyShort(n, c),
  whole: (n: number | null | undefined) => (n == null ? "No value yet" : moneyWhole(n, c)),
  amount: (n: number) => formatAmount(n, c),
});
export type Printers = ReturnType<typeof printersOf>;
