/**
 * VAT of a whole document from its lines, in AED: what the forms show and the actions save. Worked out once per code on
 * the net of all lines with that code, so a document with one code gives exactly what it gave before line codes.
 * Only standard-rated lines charge VAT on the document; reverse charge and imports are VAT we account for ourselves.
 */
import { allocate, fromMinor, pctOf, toMinor } from "@/lib/money";
import { aeVat } from "./ae-vat";

export const SALES_TAX_CODES = ["SR", "ZR", "EX", "OS"] as const;
export const PURCHASE_TAX_CODES = ["SR", "ZR", "EX", "RC", "IM", "OS"] as const;

/** A code in a narrow line column: "5%", "0%", "Exempt"; the full name goes in the hint. */
const SHORT: Record<string, string> = { SR: "5%", ZR: "0%", EX: "Exempt", OS: "Out of scope", RC: "RC 5%", IM: "Import 5%" };

/** The options of a tax code picker. */
export const taxCodeOptions = (codes: readonly string[]) => codes.map((c) => ({ code: c, label: aeVat.code(c).label, short: SHORT[c] ?? aeVat.code(c).label, hint: aeVat.code(c).hint }));
export const taxCodeLabel = (code: string) => aeVat.codes.find((c) => c.code === code)?.label ?? code;
export const taxCodeRate = (code: string) => aeVat.codes.find((c) => c.code === code)?.ratePct ?? 0;
/** The VAT that shows on a document line: self-assessed VAT is not charged on it. */
export const chargedRate = (code: string) => (aeVat.codes.find((c) => c.code === code)?.selfAssessed ? 0 : taxCodeRate(code));

export interface TaxPart {
  code: string;
  net: number;
  /** Charged on the document. */
  tax: number;
  /** VAT we account for ourselves (reverse charge, imports): not paid to the supplier. */
  selfAssessed: number;
}

export interface DocTax {
  parts: TaxPart[];
  subtotal: number;
  vat: number;
  selfAssessed: number;
  total: number;
  /** The rate printed for a document charging one rate; 0 when nothing is charged. */
  vatPct: number;
}

/** `vatOverride`: the VAT printed on a supplier's invoice when it differs by a few fils. Only standard-rated lines carry VAT, so it replaces theirs. */
export function docTax(lines: readonly { net: number; code: string }[], vatOverride?: number | null): DocTax {
  const r = aeVat.compute(lines.map((l) => ({ net: toMinor(l.net), code: l.code })));
  const override = vatOverride == null ? null : toMinor(vatOverride);
  const minor = r.byCode.map((g) => ({ code: g.code, net: g.net, tax: override != null && g.tax > 0 ? override : g.tax, selfAssessed: g.selfAssessed }));
  const net = minor.reduce((s, g) => s + g.net, 0);
  const tax = minor.reduce((s, g) => s + g.tax, 0);
  const self = minor.reduce((s, g) => s + g.selfAssessed, 0);
  return {
    parts: minor.map((g) => ({ code: g.code, net: fromMinor(g.net), tax: fromMinor(g.tax), selfAssessed: fromMinor(g.selfAssessed) })),
    subtotal: fromMinor(net),
    vat: fromMinor(tax),
    selfAssessed: fromMinor(self),
    total: fromMinor(net + tax),
    vatPct: minor.some((g) => g.tax > 0) ? Math.max(...minor.filter((g) => g.tax > 0).map((g) => aeVat.code(g.code).ratePct)) : 0,
  };
}

/**
 * The net of an amount that includes VAT at a code's rate, to the fil. Looks for the net whose VAT (worked out the way
 * docTax works it out) adds back to exactly the amount, so a VAT-inclusive 105.00 is 100.00 + 5.00, not 99.99 + 5.01.
 */
export function netFromGross(gross: number, code: string): number {
  const rate = chargedRate(code);
  const g = toMinor(gross);
  if (rate === 0) return fromMinor(g);
  const guess = Math.round((g * 100) / (100 + rate));
  for (const d of [0, -1, 1, -2, 2]) {
    if (guess + d + pctOf(guess + d, rate) === g) return fromMinor(guess + d);
  }
  return fromMinor(guess);
}

/** Line nets from line amounts that include VAT: each code's lines are converted together, so they add up to its net. */
export function netsFromGross(lines: readonly { gross: number; code: string }[]): number[] {
  const out = lines.map(() => 0);
  for (const code of new Set(lines.map((l) => l.code))) {
    const idx = lines.flatMap((l, i) => (l.code === code ? [i] : []));
    const gross = idx.reduce((s, i) => s + toMinor(lines[i].gross), 0);
    const net = toMinor(netFromGross(fromMinor(gross), code));
    const shares = allocate(net, idx.map((i) => toMinor(lines[i].gross)));
    idx.forEach((i, k) => {
      out[i] = fromMinor(shares[k]);
    });
  }
  return out;
}

/**
 * The VAT a credit or debit note gives back. Worked out on what it credits, but never past what is left of the document's
 * VAT, and when it clears everything standard-rated it takes exactly what is left, so fils never remain after several notes.
 */
export function noteVat(note: readonly { net: number; code: string }[], remaining: { standardNet: number; vat: number }): number {
  const standard = toMinor(note.filter((l) => l.code === "SR").reduce((s, l) => s + l.net, 0));
  const left = toMinor(remaining.vat);
  if (standard === 0) return 0;
  if (standard >= toMinor(remaining.standardNet)) return fromMinor(left);
  return fromMinor(Math.min(pctOf(standard, 5), left));
}

/**
 * The VAT printed on each line of a tax invoice or note: the document's VAT shared over its charged lines by their amounts
 * (largest remainder), so the lines always add up to the VAT in the totals. Three lines of 0.30 print 0.02, 0.02, 0.01
 * under a total of 0.05, not 0.06.
 */
export function lineVats(lines: readonly { net: number; ratePct: number }[], vatAmount: number): number[] {
  const weights = lines.map((l) => (l.ratePct > 0 ? Math.abs(toMinor(l.net)) : 0));
  const vat = toMinor(vatAmount);
  if (vat === 0 || weights.every((w) => w === 0)) return lines.map(() => 0);
  return allocate(vat, weights).map(fromMinor);
}
