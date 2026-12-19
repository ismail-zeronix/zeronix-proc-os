import "server-only";
import { z } from "zod";
import { registeredOn, type Book } from "@/lib/book";
import { taxCodeForRate } from "@/lib/ledger/rules";
import { roundMoney } from "@/lib/money";
import { lineTotal } from "@/lib/quotation";
import { getSetting } from "@/lib/settings";
import { docTax, NO_VAT, salesCodes } from "@/lib/tax/doc-tax";
import { UserError } from "@/lib/user-error";
import { dayString, toAmount, toQty, unitFields } from "@/lib/validation";

/** What an invoice form sends, and what it comes to: the same for a new invoice and for a correction. */

const day = dayString("Pick a valid date");

const invoiceLineSchema = z.object({
  /** The line it already is, when a saved invoice is corrected. */
  id: z.number().int().positive().nullable().optional(),
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty),
  ...unitFields,
  unitPrice: z.number().min(0, "Price cannot be below zero").max(1e10).transform(toAmount),
  lineKind: z.enum(["product", "service"]).default("product"),
  /** VAT code of the line, from the country's sales codes; left out, what the invoice's rate means. */
  taxCode: z.string().trim().max(4).optional(),
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
  /** Serial numbers sold on this line (items with serials). */
  serials: z.array(z.string().trim().min(1).max(80)).max(1000).default([]),
});

export const directInvoiceSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  issueDate: day,
  supplyDate: day.nullable().optional(),
  termsDays: z.number().int().min(0).max(365),
  customerAddress: z.string().trim().max(500).default(""),
  customerRef: z.string().trim().max(60).default(""),
  vatPct: z.number().min(0).max(100),
  /** The quote it is made from, if any. */
  quoteId: z.number().int().positive().nullable().optional(),
  lines: z.array(invoiceLineSchema).min(1, "Add at least one line").max(300),
});
export type DirectInvoiceInput = z.input<typeof directInvoiceSchema>;

/** The lines with their VAT codes and the totals, by the rules of the invoice's own day. */
export async function priceInvoice(d: z.infer<typeof directInvoiceSchema>, book: Book) {
  const registered = registeredOn(book, d.issueDate);
  if (registered && !(await getSetting("quote_trn")).trim()) throw new UserError("Add our tax number in Settings › Tax first: a tax invoice must show it.");
  // prices in the company's decimals, so what a line prints is what it adds up to; not registered on the day: no VAT, whatever the form sent
  const lines = d.lines.map((l) => ({ ...l, unitPrice: roundMoney(l.unitPrice, book.decimals), taxCode: registered ? (l.taxCode ?? taxCodeForRate(d.vatPct)) : NO_VAT }));
  for (const l of lines) if (!salesCodes(book).includes(l.taxCode)) throw new UserError(`${l.taxCode} is not a VAT code for sales here.`);
  const t = docTax(lines.map((l) => ({ net: lineTotal(l, book.decimals), code: l.taxCode })), book);
  if (t.total <= 0) throw new UserError("The invoice total must be above zero.");
  return { registered, lines, t };
}
