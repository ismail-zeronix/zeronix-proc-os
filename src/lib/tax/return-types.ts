/** What every country's VAT return is built from and shows. Pure types: the builders live beside each regime. */

/** One group of journal lines: a tax code on an account, with its taxable amount and its balance (credit less debit). */
export interface VatLedgerRow {
  code: string;
  accountType: string;
  systemKey: string | null;
  base: number;
  credit: number;
}

export interface VatBoxRow {
  box: string;
  label: string;
  /** Net amount; null where the form has none. */
  amount: number | null;
  vat: number | null;
  strong?: boolean;
  heading?: boolean;
}

/** A return as the VAT page shows it and the filing saves it, whatever the country. */
export interface VatReturn {
  /** The region its sales are reported under (UAE: the emirate), where the form asks. */
  emirate: string;
  rows: VatBoxRow[];
  /** VAT charged on sales, and VAT we account for ourselves (reverse charge, imports): what the settlement clears. */
  outputStandard: number;
  outputSelfAssessed: number;
  inputStandard: number;
  inputSelfAssessed: number;
  totalOutput: number;
  totalInput: number;
  /** Payable when positive, refundable when negative. */
  payable: number;
  /** The boxes that carry the totals on this country's form, for the page's figures. */
  boxes?: { output: string; input: string; net: string };
}
