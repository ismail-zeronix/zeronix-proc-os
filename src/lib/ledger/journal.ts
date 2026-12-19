/**
 * Journal rules with no database, shared by the server (postEntry) and the journal form in the browser.
 */
import { EXACT, formatAmount, fromMinor as fromMinorIn, sumMinor, toMinor as toMinorIn, type CurrencyFormat } from "@/lib/money";

// balance checks only add up amounts: exact at three decimals, whatever the currency
const toMinor = (n: number) => toMinorIn(n, EXACT);
const fromMinor = (n: number) => fromMinorIn(n, EXACT);

export interface LineAmounts {
  debit?: number | null;
  credit?: number | null;
}

/** Why these lines cannot be posted, or null. Debits and credits must match exactly. */
export function journalProblem(lines: readonly LineAmounts[]): string | null {
  if (lines.length < 2) return "A journal needs at least two lines.";
  for (const [i, l] of lines.entries()) {
    const d = l.debit ?? 0;
    const c = l.credit ?? 0;
    if (!Number.isFinite(d) || !Number.isFinite(c) || d < 0 || c < 0) return `Line ${i + 1}: amounts cannot be below zero.`;
    if ((toMinor(d) > 0) === (toMinor(c) > 0)) return `Line ${i + 1}: enter either a debit or a credit.`;
  }
  const { debit, credit } = journalTotals(lines);
  if (debit !== credit) return `Debits (${debit}) and credits (${credit}) must be equal.`;
  return null;
}

export function journalTotals(lines: readonly LineAmounts[]) {
  const debit = fromMinor(sumMinor(lines.map((l) => toMinor(l.debit ?? 0))));
  const credit = fromMinor(sumMinor(lines.map((l) => toMinor(l.credit ?? 0))));
  return { debit, credit, difference: fromMinor(toMinor(debit) - toMinor(credit)) };
}

/** 1,234.50 (or 1,234.500 in rials): accounting amounts always show every decimal of the currency. */
export const amount = (n: number, c: Pick<CurrencyFormat, "decimals">) => formatAmount(n, c);

/** A balance with its side: "1,200.00 Dr", "350.00 Cr", "0.00". */
export function drCr(balance: number, c: Pick<CurrencyFormat, "decimals">): string {
  if (toMinorIn(balance, c.decimals) === 0) return amount(0, c);
  return `${amount(Math.abs(balance), c)} ${balance > 0 ? "Dr" : "Cr"}`;
}

export const SOURCE_LABELS: Record<string, string> = {
  manual: "Manual journal",
  opening: "Opening balances",
  stock_count: "Closing stock",
  invoice: "Invoice",
  credit_note: "Credit note",
  receipt: "Payment received",
  bill: "Supplier bill",
  debit_note: "Debit note",
  stock_adjustment: "Stock adjustment",
  expense: "Expense",
  supplier_payment: "Payment made",
  payment_allocation: "Advance applied or taken off",
  supplier_allocation: "Advance applied or taken off",
  bank_move: "Transfer or owner money",
  cheque: "Cheque",
  vat_settlement: "VAT settlement",
  vat_payment: "VAT paid to the tax authority",
  advance_refund: "Advance refunded",
};
export const sourceLabel = (t: string) => SOURCE_LABELS[t] ?? t;

/** What an entry says, in one plain sentence (document pages). */
export function bookedAs(sourceType: string, posted: string): string {
  const purpose = posted.split("~")[0]; // "post~2": posted again after a correction
  if (purpose.startsWith("settle:")) return "The cost of items sold before they came into stock.";
  if (purpose === "stock") {
    if (sourceType === "invoice") return "The items sold leave stock, at average cost.";
    if (sourceType === "credit_note") return "The items are stock again, at what they cost.";
    if (sourceType === "debit_note") return "The items leave stock, back to the supplier.";
    return "Its stock items go into Inventory.";
  }
  if (purpose.startsWith("debit:")) return BOOKED.debit_note;
  if (purpose === "remove") return "The amount was taken off this document again.";
  return BOOKED[sourceType] ?? SOURCE_LABELS[sourceType] ?? sourceType;
}
const BOOKED: Record<string, string> = {
  invoice: "The customer owes you, and you made a sale.",
  credit_note: "The customer owes you less, and the sale is smaller.",
  receipt: "The customer paid you.",
  payment_allocation: "Money paid ahead now pays this invoice.",
  bill: "You owe the supplier for what you bought.",
  expense: "You bought something and it is a cost.",
  debit_note: "You owe the supplier less.",
  supplier_payment: "You paid the supplier.",
  supplier_allocation: "Money paid ahead now pays this bill.",
  stock_adjustment: "The stock and its value changed.",
  cheque: "The bank has the cheque: the money moved.",
};

/** Entries a person posted (and may reverse by hand). The rest belong to a document: void or cancel that instead. */
export const MANUAL_SOURCES = new Set(["manual", "opening", "stock_count"]);

/**
 * Accounts that add up what each customer or supplier owes or has paid ahead: a line on one must say who, or statements
 * and ageing stop matching the books.
 */
export function partyNeededFor(systemKey: string | null | undefined): "customer" | "supplier" | null {
  if (systemKey === "ar" || systemKey === "customer_advances") return "customer";
  if (systemKey === "ap" || systemKey === "supplier_advances") return "supplier";
  return null;
}

/** The page of the document that posted an entry. */
export function sourceHref(type: string, id: number | null): string | null {
  if (!id) return null;
  switch (type) {
    case "invoice":
      return `/invoices/${id}`;
    case "receipt":
      return `/print/receipt/${id}`;
    case "bill":
    case "expense":
      return `/bills/${id}`;
    case "supplier_payment":
      return `/print/payment-voucher/${id}`;
    case "cheque":
      return "/cheques?view=all";
    default:
      return null;
  }
}
