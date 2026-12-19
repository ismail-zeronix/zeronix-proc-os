/**
 * Tax of a whole document from its lines, in the company's currency: what the forms show and the actions save. Worked
 * out once per code on the net of all lines with that code (as the tax regime of the company's country says), so a
 * document with one code gives exactly what it gave before line codes. Only charged codes put tax on the document;
 * reverse charge and imports are tax the company accounts for itself.
 *
 * Every function is given the company's book (lib/book.ts): its currency's decimals and its country's tax.
 */
import { registeredOn, type Book } from "@/lib/book";
import { allocate, fromMinor, pctOf, toMinor, type Dp } from "@/lib/money";
import { regimeFor } from "./regime";

/** A line with no VAT at all: every line of a company that is not registered, on both sides. */
export const NO_VAT = "OS";

/** The codes a sales line may carry in the company's country, and what an item can be set to. */
export const salesCodes = (book: Pick<Book, "tax">): readonly string[] => regimeFor(book.tax).salesCodes;
export const purchaseCodes = (book: Pick<Book, "tax">): readonly string[] => regimeFor(book.tax).purchaseCodes;

/**
 * The VAT rate of a paper made from an earlier one (an order from a quote, an invoice from an order), by its own day:
 * none while not registered, and the standard rate when the earlier paper was made before registering.
 */
export function rateOnDay(book: Pick<Book, "tax" | "vatFrom">, earlier: { vatPct: number; day: string }, day: string): number {
  if (!registeredOn(book, day)) return 0;
  return registeredOn(book, earlier.day) ? earlier.vatPct : standardRate(book);
}

/** The standard rate's code in every regime: the one a credit note gives tax back on. */
export const STANDARD = "SR";

/** The standard rate of the company's country, in percent. */
export const standardRate = (book: Pick<Book, "tax">): number => regimeFor(book.tax).code(STANDARD).ratePct;

const find = (book: Pick<Book, "tax">, code: string) => regimeFor(book.tax).codes.find((c) => c.code === code);

/** The options of a tax code picker. */
export const taxCodeOptions = (codes: readonly string[], book: Pick<Book, "tax">) =>
  codes.flatMap((c) => {
    const d = find(book, c);
    return d ? [{ code: c, label: d.label, hint: d.hint }] : [];
  });
export const taxCodeLabel = (code: string, book: Pick<Book, "tax">) => find(book, code)?.label ?? code;
/** The code's name on a paper, in both languages. */
export const taxCodeWords = (code: string, book: Pick<Book, "tax">) => {
  const c = find(book, code);
  return { en: c?.label ?? code, ar: c?.labelAr ?? code };
};
/** The tax that shows on a document line: self-assessed tax is not charged on it. */
export const chargedRate = (code: string, book: Pick<Book, "tax">) => {
  const d = find(book, code);
  return !d || d.selfAssessed ? 0 : d.ratePct;
};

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
export function docTax(lines: readonly { net: number; code: string }[], book: Book, vatOverride?: number | null): DocTax {
  const dp = book.decimals;
  const regime = regimeFor(book.tax);
  const r = regime.compute(lines.map((l) => ({ net: toMinor(l.net, dp), code: l.code })));
  const override = vatOverride == null ? null : toMinor(vatOverride, dp);
  const minor = r.byCode.map((g) => ({ code: g.code, net: g.net, tax: override != null && g.tax > 0 ? override : g.tax, selfAssessed: g.selfAssessed }));
  const net = minor.reduce((s, g) => s + g.net, 0);
  const tax = minor.reduce((s, g) => s + g.tax, 0);
  const self = minor.reduce((s, g) => s + g.selfAssessed, 0);
  const m = (n: number) => fromMinor(n, dp);
  return {
    parts: minor.map((g) => ({ code: g.code, net: m(g.net), tax: m(g.tax), selfAssessed: m(g.selfAssessed) })),
    subtotal: m(net),
    vat: m(tax),
    selfAssessed: m(self),
    total: m(net + tax),
    vatPct: minor.some((g) => g.tax > 0) ? Math.max(...minor.filter((g) => g.tax > 0).map((g) => regime.code(g.code).ratePct)) : 0,
  };
}

/**
 * The VAT a credit or debit note gives back. Worked out on what it credits, but never past what is left of the document's
 * VAT, and when it clears everything standard-rated it takes exactly what is left, so fils never remain after several notes.
 */
export function noteVat(note: readonly { net: number; code: string }[], remaining: { standardNet: number; vat: number }, book: Book): number {
  const dp = book.decimals;
  const standard = toMinor(
    note.filter((l) => l.code === STANDARD).reduce((s, l) => s + l.net, 0),
    dp,
  );
  const left = toMinor(remaining.vat, dp);
  if (standard === 0) return 0;
  if (standard >= toMinor(remaining.standardNet, dp)) return fromMinor(left, dp);
  return fromMinor(Math.min(pctOf(standard, regimeFor(book.tax).code(STANDARD).ratePct), left), dp);
}

/**
 * The VAT printed on each line of a tax invoice or note: the document's VAT shared over its charged lines by their amounts
 * (largest remainder), so the lines always add up to the VAT in the totals. Three lines of 0.30 print 0.02, 0.02, 0.01
 * under a total of 0.05, not 0.06.
 */
export function lineVats(lines: readonly { net: number; ratePct: number }[], vatAmount: number, dp: Dp): number[] {
  const weights = lines.map((l) => (l.ratePct > 0 ? Math.abs(toMinor(l.net, dp)) : 0));
  const vat = toMinor(vatAmount, dp);
  if (vat === 0 || weights.every((w) => w === 0)) return lines.map(() => 0);
  return allocate(vat, weights).map((x) => fromMinor(x, dp));
}
