import type { BankDetails, SalesDocData } from "@/components/sales-document";
import { registeredOn, type Book } from "@/lib/book";
import { dueDateFor } from "@/lib/invoicing";
import { SAYS, termsWords, W } from "@/lib/paper-words";

/** Document lines; the serial numbers sold or delivered on a line are printed under its description. */
export const paperLines = (rows: { id: number; description: string; qty: number; unit?: string; unitPrice: number; taxCode?: string; serials?: string[] }[]): SalesDocData["items"] =>
  rows.map((i) => ({ id: i.id, description: i.serials?.length ? `${i.description}\nS/N: ${i.serials.join(", ")}` : i.description, qty: i.qty, unit: i.unit, unitPrice: i.unitPrice, taxCode: i.taxCode }));

export interface InvoicePaper {
  number: string;
  issueDate: string;
  supplyDate: string;
  /** Left out, it follows from the terms. */
  dueDate?: string;
  termsDays: number;
  customerRef: string;
  deliveryNote?: string | null;
  customer: { name: string; nameAr?: string; address: string; phone: string; trn: string };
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
    title: registered ? W.taxInvoice : W.invoice,
    noVat: !registered,
    number: inv.number,
    meta: [
      [W.invoiceDate, { day: inv.issueDate }],
      [W.supplyDate, { day: inv.supplyDate }],
      [W.dueDate, { day: due }],
      [W.terms, termsWords(inv.termsDays)],
      ...(inv.customerRef ? ([[W.yourPo, inv.customerRef]] as SalesDocData["meta"]) : []),
      ...(inv.deliveryNote ? ([[W.deliveryNoteNo, inv.deliveryNote]] as SalesDocData["meta"]) : []),
    ],
    to: { name: inv.customer.name, nameAr: inv.customer.nameAr, lines: [inv.customer.address, inv.customer.phone], trn: inv.customer.trn },
    items: paperLines(inv.lines),
    showPrices: true,
    vatPerLine: registered,
    vatPct: inv.vatPct,
    subtotal: inv.subtotal,
    vatAmount: inv.vatAmount,
    total: inv.total,
    amountInWords: true,
    notes: [inv.paid ? SAYS.paid : SAYS.payBy(due, inv.number)],
    bank: inv.bank,
    stamp: inv.cancelled ? W.cancelled : undefined,
    preparedBy: inv.preparedBy,
  };
}
