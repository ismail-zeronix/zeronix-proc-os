import "server-only";
import type { SalesDocData } from "@/components/sales-document";
import { documentDetails, getInvoice } from "@/lib/accounts-data";
import { getOrder } from "@/lib/orders-data";
import { getBill } from "@/lib/purchases-data";
import type { Book } from "@/lib/book";
import { dubaiToday } from "@/lib/dates";
import { exact, money } from "@/lib/money";
import { SAYS, termsWords, W } from "@/lib/paper-words";
import { invoicePaper, paperLines } from "@/lib/papers";
import { bankFor } from "@/lib/seller";
import { addressText } from "@/lib/contacts/address";
import { registeredOn } from "@/lib/book";
import { companyBook } from "@/lib/org";

type Order = NonNullable<Awaited<ReturnType<typeof getOrder>>>;
type Invoice = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;

const items = paperLines;

function customerLines(o: Order): string[] {
  return [
    addressText(o.company),
    o.contact ? `Attn: ${o.contact.name}${o.contact.jobTitle ? `, ${o.contact.jobTitle}` : ""}` : "",
    o.contact?.phone || o.company.phone || "",
  ];
}

/** Proforma invoice: for customers who pay before delivery. Not a tax invoice, says so, carries the bank details. */
export async function proformaDoc(o: Order): Promise<SalesDocData> {
  const [det, book] = await Promise.all([documentDetails(), companyBook()]);
  const noVat = o.vatPct === 0 && !registeredOn(book, dubaiToday(o.createdAt));
  return {
    noVat,
    title: W.proforma,
    number: o.number,
    meta: [
      [W.date, { day: dubaiToday(o.createdAt) }],
      ...(o.customerRef ? ([[W.yourPo, o.customerRef]] as SalesDocData["meta"]) : []),
      [W.terms, termsWords(o.termsDays)],
    ],
    to: { name: o.company.name, nameAr: o.company.nameAr, lines: customerLines(o), trn: o.company.taxNumber },
    shipTo: o.deliveryAddress ? { label: W.deliverTo, lines: [o.deliveryAddress] } : undefined,
    items: items(o.items),
    showPrices: true,
    vatPct: o.vatPct,
    subtotal: o.subtotal,
    vatAmount: o.vatAmount,
    total: o.total,
    amountInWords: true,
    notes: [noVat ? SAYS.proformaPlain : SAYS.proformaTax, ...(o.notes ? [o.notes] : [])],
    bank: det.bank,
    stamp: o.status === "cancelled" ? W.cancelled : undefined,
    preparedBy: o.author?.name,
  };
}

/** Delivery note: quantities only, signature boxes for both sides. */
/** `plain`: the version without our details, which shows prices and the total value instead (see print/order). */
export function deliveryDoc(o: Order, plain = false, book?: Book): SalesDocData {
  return {
    noVat: !!book && o.vatPct === 0 && !registeredOn(book, dubaiToday(o.createdAt)),
    title: W.deliveryNote,
    number: o.dnNumber ?? "(not delivered yet)",
    meta: [
      [W.date, o.deliveredOn ? { day: o.deliveredOn } : "-"],
      [W.order, o.number],
      ...(o.customerRef ? ([[W.yourPo, o.customerRef]] as SalesDocData["meta"]) : []),
    ],
    partyLabel: W.customer,
    to: { name: o.company.name, nameAr: o.company.nameAr, lines: customerLines(o) },
    shipTo: o.deliveryAddress ? { label: W.deliveredTo, lines: [o.deliveryAddress] } : undefined,
    items: items(o.items),
    showPrices: plain,
    vatPct: o.vatPct,
    subtotal: o.subtotal,
    vatAmount: o.vatAmount,
    total: o.total,
    notes: [SAYS.checkGoods, ...(o.receivedBy ? [SAYS.receivedBy(o.receivedBy)] : [])],
    // no company name in the signature box: every organisation prints its own delivery notes
    signatures: plain ? [W.deliveredBy, W.receivedGood] : [W.deliveredBy, W.receivedGoodCustomer],
    stamp: o.status === "cancelled" ? W.cancelled : undefined,
    preparedBy: plain ? undefined : o.author?.name,
  };
}

/** A saved invoice as its paper (lib/papers.ts). */
export async function invoiceDoc(inv: Invoice): Promise<SalesDocData> {
  const [det, book] = await Promise.all([documentDetails(), companyBook()]);
  return invoicePaper(
    {
      ...inv,
      deliveryNote: inv.order?.dnNumber,
      customer: { name: inv.customerName, nameAr: inv.companyNameAr, address: inv.customerAddress, phone: inv.companyPhone, trn: inv.customerTrn },
      lines: inv.items,
      bank: bankFor(det.bank, inv.sellerSnapshot),
      cancelled: inv.status === "cancelled",
      paid: inv.status !== "cancelled" && inv.credits.length === 0 && inv.state.balance <= 0,
      preparedBy: inv.author?.name,
    },
    book,
  );
}

/**
 * A tax credit note: refers to the invoice it adjusts, says why, and shows what the invoice is worth afterwards.
 * `creditId` picks one when an invoice has several; left out, the latest.
 */
export function creditDoc(inv: Invoice, cur: Book, creditId?: number): SalesDocData | null {
  // it follows its invoice, whatever day the note is made
  const registered = registeredOn(cur, inv.issueDate);
  const c = inv.credits.find((x) => x.id === creditId) ?? inv.credits.at(-1);
  if (!c) return null;
  const upToThis = inv.credits.filter((x) => x.id <= c.id);
  const after = exact(inv.total - upToThis.reduce((s, x) => s + x.total, 0));
  return {
    title: registered ? W.taxCreditNote : W.creditNote,
    noVat: !registered,
    number: c.number,
    meta: [
      [W.date, { day: c.issueDate }],
      [W.invoiceNo, inv.number],
      [W.invoiceDate, { day: inv.issueDate }],
      [W.invoiceValue, money(inv.total, cur)],
      [W.valueAfter, money(after, cur)],
    ],
    to: { name: inv.customerName, nameAr: inv.companyNameAr, lines: [inv.customerAddress], trn: inv.customerTrn },
    items: items(c.items),
    showPrices: true,
    vatPerLine: registered,
    vatPct: inv.vatPct,
    subtotal: c.subtotal,
    vatAmount: c.vatAmount,
    total: c.total,
    amountInWords: true,
    notes: [SAYS.reason(c.reason), ...(c.eventDate ? [SAYS.returnedOn(c.eventDate)] : []), after <= 0 ? SAYS.cancels(inv.number) : SAYS.adjusts(inv.number)],
  };
}

/** A debit note to a supplier: what we take back off their bill, and why. */
export function debitDoc(b: NonNullable<Awaited<ReturnType<typeof getBill>>>, debitId: number, cur: Book): SalesDocData | null {
  const registered = registeredOn(cur, b.billDate);
  const d = b.debitNotes.find((x) => x.id === debitId);
  if (!d) return null;
  const after = exact(b.total - b.debitNotes.filter((x) => x.id <= d.id).reduce((s, x) => s + x.total, 0));
  return {
    title: W.debitNote,
    noVat: !registered,
    partyLabel: W.supplier,
    number: d.number,
    meta: [
      [W.date, { day: d.issueDate }],
      [W.yourInvoice, b.supplierRef || b.number],
      [W.invoiceDate, { day: b.billDate }],
      ...(d.supplierRef ? ([[W.yourCreditNote, d.supplierRef]] as SalesDocData["meta"]) : []),
      [W.valueAfter, money(after, cur)],
    ],
    to: { name: b.payee, nameAr: b.supplier?.nameAr, lines: [b.supplier ? addressText(b.supplier) : ""], trn: b.supplier?.taxNumber ?? "" },
    items: d.items.map((i) => ({ id: i.id, description: i.description, qty: i.qty, unit: i.unit, unitPrice: i.unitCost, taxCode: i.taxCode })),
    showPrices: true,
    vatPerLine: registered,
    vatPct: b.vatPct,
    subtotal: d.subtotal,
    vatAmount: d.vatAmount,
    total: d.total,
    amountInWords: true,
    notes: [SAYS.reason(d.reason)],
  };
}
