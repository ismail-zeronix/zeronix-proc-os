import type { BankDetails, SalesDocData } from "@/components/sales-document";
import { registeredOn, type Book } from "@/lib/book";
import { dueDateFor, termsLabel } from "@/lib/invoicing";
import { longDay } from "@/lib/quotation";

/** Document lines; the serial numbers sold or delivered on a line are printed under its description. */
export const paperLines = (rows: { id: number; description: string; qty: number; unitPrice: number; taxCode?: string; serials?: string[] }[]): SalesDocData["items"] =>
  rows.map((i) => ({ id: i.id, description: i.serials?.length ? `${i.description}\nS/N: ${i.serials.join(", ")}` : i.description, qty: i.qty, unitPrice: i.unitPrice, taxCode: i.taxCode }));

export interface InvoicePaper {
  number: string;
  issueDate: string;
  supplyDate: string;
  /** Left out, it follows from the terms. */
  dueDate?: string;
  termsDays: number;
  customerRef: string;
  deliveryNote?: string | null;
  customer: { name: string; address: string; phone: string; trn: string };
  lines: Parameters<typeof paperLines>[0];
  vatPct: number;
  subtotal: number;
  vatAmount: number;
  total: number;
  bank: BankDetails | null;
  cancelled?: boolean;
  /** Nothing left to pay: it says so instead of asking for the money. */
  paid?: boolean;
  preparedBy?: string;
}

/**
 * The tax invoice, with what the tax authorities ask for: both tax numbers, date of supply, VAT per line, totals. Issued
 * while the company was not registered for VAT it is a plain invoice: no VAT, and never called a tax invoice. One
 * description for the saved invoice, its PDF and the paper beside the form.
 */
export function invoicePaper(inv: InvoicePaper, book: Book): SalesDocData {
  const registered = registeredOn(book, inv.issueDate);
  const due = inv.dueDate ?? dueDateFor(inv.issueDate, inv.termsDays);
  return {
    title: registered ? "TAX INVOICE" : "INVOICE",
    noVat: !registered,
    number: inv.number,
    meta: [
      ["Invoice date", longDay(inv.issueDate)],
      ["Date of supply", longDay(inv.supplyDate)],
      ["Due date", longDay(due)],
      ["Terms", termsLabel(inv.termsDays)],
      ...(inv.customerRef ? ([["Your PO", inv.customerRef]] as [string, string][]) : []),
      ...(inv.deliveryNote ? ([["Delivery note", inv.deliveryNote]] as [string, string][]) : []),
    ],
    to: { name: inv.customer.name, lines: [inv.customer.address, inv.customer.phone], trn: inv.customer.trn },
    items: paperLines(inv.lines),
    showPrices: true,
    vatPerLine: registered,
    vatPct: inv.vatPct,
    subtotal: inv.subtotal,
    vatAmount: inv.vatAmount,
    total: inv.total,
    amountInWords: true,
    notes: [inv.paid ? "Paid in full. Thank you." : `Please pay by ${longDay(due)} and quote ${inv.number} with your payment.`],
    bank: inv.bank,
    stamp: inv.cancelled ? "CANCELLED" : undefined,
    preparedBy: inv.preparedBy,
  };
}
