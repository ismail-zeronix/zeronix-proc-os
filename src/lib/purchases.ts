/** Purchases rules in one place: what money goes out on (categories), bill states and line totals. No database here. */
import { invoiceState, type InvoiceState } from "@/lib/invoicing";
import type { Book } from "@/lib/book";
import { allocate, fromMinor, pctOf, roundMoney, sumMinor, toMinor, type Dp } from "@/lib/money";
import { docTax, standardRate } from "@/lib/tax/doc-tax";

/**
 * Where money goes. "cogs" (goods) and "services" (work bought in) are the cost of what we sold, so they count against
 * gross profit; the rest are running costs of the business (net profit).
 */
export const CATEGORIES = [
  { key: "cogs", label: "Goods for resale", hint: "Products bought to sell: for a customer order, or for stock" },
  { key: "services", label: "Services and subcontractors", hint: "Work bought in for a customer: installers, repairs, licences for a job" },
  { key: "rent", label: "Rent", hint: "Office, warehouse, parking" },
  { key: "salaries", label: "Salaries and wages", hint: "Pay, commission, end-of-service" },
  { key: "visa", label: "Visa and labour", hint: "Visas, ID cards, insurance, labour cards" },
  { key: "utilities", label: "Utilities", hint: "DEWA / SEWA / ADDC, chiller" },
  { key: "telecom", label: "Telephone and internet", hint: "Mobiles, internet, phone lines" },
  { key: "transport", label: "Fuel and transport", hint: "Fuel, Salik, parking, delivery, taxis" },
  { key: "marketing", label: "Marketing", hint: "Ads, website, printing, events" },
  { key: "office", label: "Office supplies", hint: "Stationery, small tools, pantry" },
  { key: "software", label: "Software and subscriptions", hint: "Licences, cloud, email" },
  { key: "bank", label: "Bank charges", hint: "Fees, transfer charges" },
  { key: "fees", label: "Professional fees", hint: "Accountant, legal, trade licence, government fees" },
  { key: "repairs", label: "Repairs and maintenance", hint: "Office, vehicles, equipment" },
  { key: "other", label: "Other", hint: "Anything else" },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];
export const isCategory = (k: string): k is CategoryKey => CATEGORIES.some((c) => c.key === k);
/** Cost of what we sold (above gross profit), not a running cost. */
export const isCostOfSales = (k: string) => k === "cogs" || k === "services";
export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? k;

export const BILL_KINDS = [
  { key: "bill", label: "Bill" },
  { key: "expense", label: "Expense" },
  { key: "opening", label: "Opening balance" },
] as const;
export const billKindLabel = (k: string) => BILL_KINDS.find((b) => b.key === k)?.label ?? k;

/** Paid, part paid, due, overdue or void: the same rules as a customer invoice. */
export function billState(b: { status: string; total: number; creditedTotal: number; dueDate: string }, paid: number, today: string): InvoiceState {
  const s = invoiceState({ ...b, status: b.status === "void" ? "cancelled" : b.status }, paid, today);
  return s.key === "cancelled" ? { ...s, label: "Void" } : s;
}

export interface BillLine {
  description: string;
  qty: number;
  unitCost: number;
}

export const lineCost = (l: Pick<BillLine, "qty" | "unitCost">, dp: Dp) => roundMoney(l.qty * l.unitCost, dp);

/**
 * What lines cost a company that is not registered for VAT when the supplier's invoice prints prices before VAT: it
 * cannot claim the VAT back, so each line carries its share of it. The lines add up to exactly what the supplier asks.
 * `vatAmount`: the VAT as printed, when it is not the standard rate of the total.
 */
export function costsWithVat<L extends Pick<BillLine, "qty" | "unitCost">>(lines: readonly L[], book: Book, vatAmount?: number | null): L[] {
  const dp = book.decimals;
  const nets = lines.map((l) => toMinor(lineCost(l, dp), dp));
  const net = sumMinor(nets);
  if (net <= 0) return [...lines];
  const shares = allocate(vatAmount == null ? pctOf(net, standardRate(book)) : toMinor(vatAmount, dp), nets);
  return lines.map((l, i) => ({ ...l, unitCost: roundUnitCost(fromMinor(nets[i] + shares[i], dp) / l.qty) }));
}

/** A unit cost as the database keeps it (six decimals). */
export const roundUnitCost = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Subtotal, VAT and total of a bill, per VAT code. If the supplier's invoice shows another VAT amount (`vatAmount`, e.g. a
 * few fils of rounding) theirs is used, since that is what we pay and can reclaim.
 */
export const billTax = (lines: readonly { qty: number; unitCost: number; taxCode: string }[], book: Book, vatAmount?: number | null) => docTax(lines.map((l) => ({ net: lineCost(l, book.decimals), code: l.taxCode })), book, vatAmount);
