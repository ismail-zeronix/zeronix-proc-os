/** Pure currency helpers: safe to import from client components (no database). */

/** Decimals of a currency: two for most, three for the rials and dinars of the Gulf. */
export type Dp = 2 | 3;

/**
 * How a currency is written: its code and how many decimals it has. Always the company's own (set by its country and
 * locked), never a default, so a company in Oman can never get amounts rounded to two decimals.
 */
export interface CurrencyFormat {
  code: string;
  decimals: Dp;
}

const THREE = new Set(["OMR", "BHD", "KWD", "JOD", "TND", "IQD", "LYD"]);

export const currencyFormat = (code: string): CurrencyFormat => ({ code, decimals: THREE.has(code) ? 3 : 2 });

/** The platform's own currency: package prices and the console's totals. */
export const USD: CurrencyFormat = { code: "USD", decimals: 2 };
