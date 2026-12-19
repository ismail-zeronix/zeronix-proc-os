/**
 * How a company's books work, in one small value every amount and tax function is given: its currency (code and
 * decimals) and its country's tax. Pure, so client forms get the same one from the company context (useBook). There is
 * no default: a function that rounds or taxes money must be told whose money it is.
 */
import type { CurrencyFormat } from "./currency";
import type { CountryCode } from "./countries";
import type { TaxRegimeKey } from "./tax/regime";

export interface Book extends CurrencyFormat {
  /** The tax the company's country uses. */
  tax: TaxRegimeKey;
  /** The first day the company is registered for VAT (YYYY-MM-DD); null = not registered. */
  vatFrom: string | null;
  /** The country: what its papers call the tax number and the regions (lib/countries). */
  country: CountryCode;
}

/**
 * Was the company registered for VAT on that day? The document's own date decides, never today: registering changes
 * nothing that was issued before.
 */
export const registeredOn = (book: Pick<Book, "vatFrom">, day: string): boolean => !!book.vatFrom && day >= book.vatFrom;
