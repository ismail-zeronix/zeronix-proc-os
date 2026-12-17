/** Purchases rules in one place: what money goes out on (categories), bill states and line totals. No database here. */
import { invoiceState, type InvoiceState } from "@/lib/invoicing";
import { round2 } from "@/lib/quotation";
import { docTax } from "@/lib/tax/doc-tax";

/**
 * Where money goes. "cogs" (goods) and "services" (work bought in) are the cost of what we sold, so they count against
 * gross profit; the rest are running costs of the business (net profit).
 */
export const CATEGORIES = [
  { key: "cogs", label: "Goods for resale", hint: "Products bought to sell: for a customer order, or for stock" },
  { key: "services", label: "Services and subcontractors", hint: "Work bought in for a customer: installers, repairs, licences for a job" },
  { key: "rent", label: "Rent", hint: "Office, warehouse, parking" },
  { key: "salaries", label: "Salaries and wages", hint: "Pay, commission, end-of-service" },
  { key: "visa", label: "Visa and labour", hint: "Visas, Emirates ID, insurance, labour card" },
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

export const lineCost = (l: Pick<BillLine, "qty" | "unitCost">) => round2(l.qty * l.unitCost);

/**
 * Subtotal, VAT and total of a bill, per VAT code. If the supplier's invoice shows another VAT amount (`vatAmount`, e.g. a
 * few fils of rounding) theirs is used, since that is what we pay and can reclaim.
 */
export const billTax = (lines: readonly { qty: number; unitCost: number; taxCode: string }[], vatAmount?: number | null) => docTax(lines.map((l) => ({ net: lineCost(l), code: l.taxCode })), vatAmount);

/** How far the VAT on a supplier's invoice may be from 5% of its lines (rounding), in AED. */
export const MAX_VAT_DIFFERENCE = 1;

/** The most a supplier's total may be rounded by, in AED. More than that is a mistake in a line. */
export const MAX_ROUND_OFF = 1;

/** Why a typed VAT amount cannot be right ("1,750 instead of 175"), or null. Lines that carry no VAT ignore it anyway. */
export function typedVatProblem(lines: Parameters<typeof billTax>[0], vatAmount: number | null | undefined): string | null {
  if (vatAmount == null) return null;
  const worked = billTax(lines).vat;
  if (!worked || Math.abs(round2(vatAmount - worked)) <= MAX_VAT_DIFFERENCE) return null;
  return `VAT ${vatAmount.toFixed(2)} does not fit the lines: 5% comes to ${worked.toFixed(2)}. It may differ by AED ${MAX_VAT_DIFFERENCE} at most. Check the amount, or the VAT code of each line.`;
}
