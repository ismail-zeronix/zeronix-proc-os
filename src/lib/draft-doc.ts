import { saleLines, sums, type DocState } from "@/components/doc-editor/state";
import type { QuoteDocData } from "@/components/quote-document";
import type { BankDetails, SalesDocData } from "@/components/sales-document";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, termLines, termsLabel } from "@/lib/invoicing";
import { discountNote, longDay } from "@/lib/quotation";

/** A document still being typed, as it will print: the editor's Preview and Print. No server code, it runs in the browser. */

/** What the paper shows that is not typed on the form. */
export interface PrintFacts {
  bank: BankDetails | null;
  /** The number and date of a saved document being changed; a new one has none yet. */
  number: string | null;
  createdAt: string | null;
  preparedBy: string;
  /** A quote: who may sign it. */
  authors: ({ id: number } & NonNullable<QuoteDocData["author"]>)[];
}

const phoneOf = (s: DocState, phone?: string) => phone || s.company?.phone || "";
const linesOf = (s: DocState) => saleLines(s).map((l, id) => ({ id, description: [l.description, discountNote(l), l.serials.length ? `S/N: ${l.serials.join(", ")}` : ""].filter(Boolean).join("\n"), qty: l.qty, unitPrice: l.unitPrice, taxCode: l.taxCode, section: l.section }));

/** The tax invoice, or an order's proforma invoice. `stamp`: the big word over a printed draft. */
export function draftSaleDoc(s: DocState, f: PrintFacts, o: { phone?: string; stamp?: string } = {}): SalesDocData {
  const invoice = s.type === "invoice";
  const tax = sums(s).tax;
  const due = s.date ? longDay(dueDateFor(s.date, s.termsDays)) : "-";
  return {
    title: invoice ? "TAX INVOICE" : "PROFORMA INVOICE",
    number: f.number ?? "DRAFT",
    meta: [
      ...((invoice ? [["Invoice date", s.date ? longDay(s.date) : "-"], ["Date of supply", s.supplyDate || s.date ? longDay(s.supplyDate || s.date) : "-"], ["Due date", due]] : [["Date", longDay(dubaiToday())]]) as [string, string][]),
      ["Terms", termsLabel(s.termsDays)],
      ...(s.customerRef ? ([["Your PO", s.customerRef]] as [string, string][]) : []),
    ],
    to: { name: s.company?.name ?? "(no customer yet)", lines: [s.address || s.company?.address || "", phoneOf(s, o.phone)], trn: s.trn || s.company?.trn },
    shipTo: !invoice && s.deliveryAddress ? { label: "Deliver to", lines: [s.deliveryAddress] } : undefined,
    items: linesOf(s),
    showPrices: true,
    vatPerLine: invoice,
    // nothing typed yet: the rate it starts with, not "zero-rated"
    vatPct: tax.parts.length ? tax.vatPct : s.vatPct,
    subtotal: tax.subtotal,
    vatAmount: tax.vat,
    total: tax.total,
    amountInWords: true,
    notes: invoice ? [`Please pay by ${due} and quote ${f.number ?? "the invoice number"} with your payment.`, ...termLines(s.invoiceNote ?? "")] : ["This is a proforma invoice, not a tax invoice. The tax invoice follows on delivery.", ...(f.number && s.notes ? [s.notes] : [])],
    terms: invoice ? termLines(s.invoiceTerms ?? "") : undefined,
    bank: f.bank,
    stamp: o.stamp,
    preparedBy: f.preparedBy || undefined,
  };
}

/** The supplier as a purchase order addresses them. */
export interface PoSupplier {
  name: string;
  address?: string;
  trn?: string;
  phone?: string;
}

/** A purchase order as it prints, typed or saved: to the supplier, delivered to us. No customer, cost or margin on it. */
export function draftPoDoc(s: DocState, f: PrintFacts, o: { supplier: PoSupplier | null; ourAddress: string; stamp?: string }): SalesDocData {
  const tax = sums(s).tax;
  return {
    title: "PURCHASE ORDER",
    partyLabel: "Supplier",
    number: f.number ?? "DRAFT",
    meta: [["Order date", s.date ? longDay(s.date) : "-"], ...((s.expectedOn ? [["Delivery by", longDay(s.expectedOn)]] : []) as [string, string][]), ["Payment terms", termsLabel(s.termsDays)]],
    to: { name: o.supplier?.name ?? "(no supplier yet)", lines: [o.supplier?.address ?? "", o.supplier?.phone ?? ""], trn: o.supplier?.trn },
    shipTo: { label: "Deliver to", lines: [s.deliveryAddress.trim() || o.ourAddress] },
    items: linesOf(s),
    showPrices: true,
    vatPerLine: true,
    vatPct: tax.parts.length ? tax.vatPct : 5,
    subtotal: tax.subtotal,
    vatAmount: tax.vat,
    total: tax.total,
    amountInWords: true,
    notes: [...termLines(s.supplierNote), `Please quote ${f.number ?? "this order number"} on your delivery note and tax invoice.`],
    stamp: o.stamp,
    preparedBy: f.preparedBy || undefined,
  };
}

export function draftQuoteDoc(s: DocState, f: PrintFacts, o: { phone?: string; contact?: QuoteDocData["contact"]; stamp?: string } = {}): QuoteDocData {
  const tax = sums(s).tax;
  const author = f.authors.find((a) => a.id === s.ownerId);
  return {
    number: f.number ?? "DRAFT",
    createdAt: f.createdAt ? new Date(f.createdAt) : new Date(),
    validUntil: s.validUntil || dubaiToday(),
    vatPct: s.vatPct,
    subtotal: tax.subtotal,
    vatAmount: tax.vat,
    total: tax.total,
    terms: s.quoteTerms ?? "",
    items: linesOf(s),
    company: { name: s.company?.name ?? "(no customer yet)", emirate: "", address: s.address || s.company?.address || "", trn: s.trn || s.company?.trn || "", phone: phoneOf(s, o.phone) },
    contact: o.contact ?? null,
    author: author ?? null,
    stamp: o.stamp,
  };
}
