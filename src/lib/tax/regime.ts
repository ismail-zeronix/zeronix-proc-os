/**
 * A tax regime is everything country-specific about tax: the codes, how tax is worked out, how the tax number looks and
 * the return. UAE VAT and Oman VAT today; another country is one more regime file. Code outside src/lib/tax never asks
 * "which country?": it asks the company's regime (its book, lib/book.ts).
 *
 * Amounts here are minor units (fils, paise): see lib/money.ts.
 */
import { aeVat } from "./ae-vat";
import { omVat } from "./om-vat";
import { buildOmReturn } from "./om-return";
import type { VatLedgerRow, VatReturn } from "./return-types";
import { buildVat201 } from "./vat201";
import { UserError } from "@/lib/user-error";

export const TAX_REGIMES = ["AE_VAT", "OM_VAT"] as const;
export type TaxRegimeKey = (typeof TAX_REGIMES)[number];

/** One part of a tax: UAE VAT has one ("vat"); GST splits into CGST + SGST, or IGST. */
export interface TaxComponentDef {
  key: string;
  label: string;
  /** Share of the code's rate this component takes (CGST 0.5 + SGST 0.5; IGST 1; UAE VAT 1). */
  share: number;
}

export interface TaxCodeDef {
  code: string;
  label: string;
  /** The same on an Arabic paper. */
  labelAr: string;
  /** Plain-words hint for people picking it. */
  hint: string;
  ratePct: number;
  /** Tax the buyer accounts for themselves (reverse charge, imports): nothing is charged on the document. */
  selfAssessed: boolean;
  /** Return boxes this code feeds: on sales and on purchases (UAE VAT 201 box numbers). Empty = not reported. */
  boxes: { sale: string[]; purchase: string[] };
  components: TaxComponentDef[];
}

export interface TaxLineInput {
  /** Net amount (before tax) in minor units. */
  net: number;
  code: string;
}

export interface TaxByCode {
  code: string;
  net: number;
  /** Tax charged on the document. */
  tax: number;
  /** Reverse-charge / import tax the buyer self-assesses (0 for normal codes). */
  selfAssessed: number;
  components: { key: string; amount: number }[];
}

export interface TaxResult {
  net: number;
  tax: number;
  total: number;
  selfAssessed: number;
  byCode: TaxByCode[];
}

/** Facts some regimes need (GST: is the supply within one state?). UAE VAT ignores it. */
export interface TaxContext {
  supplierState?: string;
  placeOfSupply?: string;
}

export interface TaxRegime {
  key: TaxRegimeKey;
  label: string;
  /** "VAT", "GST" */
  taxName: string;
  /** "TRN", "GSTIN" */
  taxIdLabel: string;
  codes: readonly TaxCodeDef[];
  /** The codes a sales line and a purchase line may carry. */
  salesCodes: readonly string[];
  purchaseCodes: readonly string[];
  /** Who the return is filed with: "Federal Tax Authority". */
  authority: string;
  /** "VAT 201", "VAT return". */
  returnName: string;
  /** The return and the payment are due this many days after the period ends. */
  returnDays: number;
  /** Why a credit note is issued, where the country asks for a code (UAE e-invoices). cancel: used when a whole invoice is cancelled; back and price: suggested when units come back or the price comes down. */
  creditReasons?: readonly { code: string; label: string; cancel?: boolean; back?: boolean; price?: boolean }[];
  code(code: string): TaxCodeDef;
  /** The code a document-level rate means (UAE: 5 → SR, 0 → ZR), for documents saved before line tax codes. */
  codeForRate(ratePct: number): string;
  /** Null when fine; empty = not registered. */
  validateTaxId(id: string): string | null;
  compute(lines: readonly TaxLineInput[], ctx?: TaxContext): TaxResult;
}

const REGIMES: Record<TaxRegimeKey, TaxRegime> = { AE_VAT: aeVat, OM_VAT: omVat };

export const isTaxRegime = (k: string): k is TaxRegimeKey => (TAX_REGIMES as readonly string[]).includes(k);

/** The return of a period, the way the company's country files it. `region`: the UAE asks where sales were made. */
export function buildReturn(key: TaxRegimeKey, rows: readonly VatLedgerRow[], region: string): VatReturn {
  return key === "OM_VAT" ? buildOmReturn(rows) : buildVat201(rows, region);
}

export function regimeFor(key: TaxRegimeKey): TaxRegime {
  const r = REGIMES[key];
  if (!r) throw new UserError(`The ${key} tax setup is not available yet.`);
  return r;
}
