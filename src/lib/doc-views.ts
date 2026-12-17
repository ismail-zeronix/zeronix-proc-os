import "server-only";
import type { SalesDocData } from "@/components/sales-document";
import { documentDetails, getInvoice } from "@/lib/accounts-data";
import { dubaiToday } from "@/lib/dates";
import { termLines, termsLabel } from "@/lib/invoicing";
import { getOrder } from "@/lib/orders-data";
import { getBill } from "@/lib/purchases-data";
import { discountNote, longDay, money, round2 } from "@/lib/quotation";
import { bankFor } from "@/lib/seller";

type Order = NonNullable<Awaited<ReturnType<typeof getOrder>>>;
type Invoice = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;

/** Document lines; the serial numbers sold or delivered on a line are printed under its description. */
const items = (rows: { id: number; description: string; qty: number; unitPrice: number; taxCode?: string; serials?: string[]; section?: string; listPrice?: number | null; discountPct?: number | null }[], prices = true) =>
  rows.map((i) => ({ id: i.id, description: [i.description, prices ? discountNote(i) : "", i.serials?.length ? `S/N: ${i.serials.join(", ")}` : ""].filter(Boolean).join("\n"), qty: i.qty, unitPrice: i.unitPrice, taxCode: i.taxCode, section: i.section }));

function customerLines(o: Order): string[] {
  return [
    o.company.address || (o.company.emirate ? `${o.company.emirate}, United Arab Emirates` : ""),
    o.contact ? `Attn: ${o.contact.name}${o.contact.jobTitle ? `, ${o.contact.jobTitle}` : ""}` : "",
    o.contact?.phone || o.company.phone || "",
  ];
}

/** Proforma invoice: for customers who pay before delivery. Not a tax invoice, says so, carries the bank details. */
export async function proformaDoc(o: Order): Promise<SalesDocData> {
  const det = await documentDetails();
  return {
    title: "PROFORMA INVOICE",
    number: o.number,
    meta: [
      ["Date", longDay(dubaiToday(o.createdAt))],
      ...(o.customerRef ? ([["Your PO", o.customerRef]] as [string, string][]) : []),
      ["Terms", termsLabel(o.termsDays)],
    ],
    to: { name: o.company.name, lines: customerLines(o), trn: o.company.trn },
    shipTo: o.deliveryAddress ? { label: "Deliver to", lines: [o.deliveryAddress] } : undefined,
    items: items(o.items),
    showPrices: true,
    vatPct: o.vatPct,
    subtotal: o.subtotal,
    vatAmount: o.vatAmount,
    total: o.total,
    amountInWords: true,
    notes: ["This is a proforma invoice, not a tax invoice. The tax invoice follows on delivery.", ...(o.notes ? [o.notes] : [])],
    bank: det.bank,
    stamp: o.status === "cancelled" ? "CANCELLED" : undefined,
    preparedBy: o.author?.name,
  };
}

/** A document number without its letters, for the note that must not show who we are: INV-ZRNX-0117490 is 0117490. */
export const bareNumber = (n: string) => n.replace(/^\D+/, "") || n;

/**
 * What both delivery notes share. With our header: quantities and signatures for both sides. Without it (`plain`): nothing
 * of ours at all, only the customer, the items with prices and totals, the number, the date and a "Received by" line.
 */
function deliveryNote(
  plain: boolean,
  n: Pick<SalesDocData, "number" | "to" | "shipTo" | "items" | "vatPct" | "subtotal" | "vatAmount" | "total" | "stamp" | "preparedBy"> & { date: string; order?: string; customerRef: string; receivedBy?: string },
): SalesDocData {
  const { date, order, customerRef, receivedBy, ...doc } = n;
  return {
    ...doc,
    title: "DELIVERY NOTE",
    number: plain ? bareNumber(n.number) : n.number,
    meta: [["Date", date], ...(order && !plain ? ([["Order", order]] as [string, string][]) : []), ...(customerRef ? ([["Your PO", customerRef]] as [string, string][]) : [])],
    showPrices: plain,
    notes: plain ? [] : ["Please check the goods on delivery. Report anything missing or damaged within 2 working days.", ...(receivedBy ? [`Received by: ${receivedBy}`] : [])],
    signatures: plain ? ["Received by"] : ["Delivered by (Zeronix)", "Received in good condition by (customer)"],
    preparedBy: plain ? undefined : n.preparedBy,
  };
}

/** The delivery note of a delivered order. */
export function deliveryDoc(o: Order, plain = false): SalesDocData {
  return deliveryNote(plain, {
    number: o.dnNumber ?? "(not delivered yet)",
    date: o.deliveredOn ? longDay(o.deliveredOn) : "-",
    order: o.number,
    customerRef: o.customerRef,
    receivedBy: o.receivedBy,
    to: { name: o.company.name, lines: customerLines(o) },
    shipTo: o.deliveryAddress ? { label: "Delivered to", lines: [o.deliveryAddress] } : undefined,
    items: items(o.items, plain),
    vatPct: o.vatPct,
    subtotal: o.subtotal,
    vatAmount: o.vatAmount,
    total: o.total,
    stamp: o.status === "cancelled" ? "CANCELLED" : undefined,
    preparedBy: o.author?.name,
  });
}

/** The delivery note of an invoice. No number series of its own: the order's note number, or the invoice's digits. */
export function invoiceDeliveryDoc(inv: Invoice, plain = false): SalesDocData {
  return deliveryNote(plain, {
    number: inv.order?.dnNumber ?? `DN-${bareNumber(inv.number)}`,
    date: longDay(inv.supplyDate),
    order: inv.order?.number,
    customerRef: inv.customerRef,
    to: { name: inv.customerName, lines: [inv.customerAddress, inv.companyPhone] },
    items: items(inv.items, plain),
    vatPct: inv.vatPct,
    subtotal: inv.subtotal,
    vatAmount: inv.vatAmount,
    total: inv.total,
    stamp: inv.status === "cancelled" ? "CANCELLED" : undefined,
    preparedBy: inv.author?.name,
  });
}

/** The tax invoice, with everything the UAE asks for: both TRNs, date of supply, VAT per line, totals in AED. */
export async function invoiceDoc(inv: Invoice): Promise<SalesDocData> {
  const det = await documentDetails();
  return {
    title: "TAX INVOICE",
    number: inv.number,
    meta: [
      ["Invoice date", longDay(inv.issueDate)],
      ["Date of supply", longDay(inv.supplyDate)],
      ["Due date", longDay(inv.dueDate)],
      ["Terms", termsLabel(inv.termsDays)],
      ...(inv.customerRef ? ([["Your PO", inv.customerRef]] as [string, string][]) : []),
      ...(inv.order?.dnNumber ? ([["Delivery note", inv.order.dnNumber]] as [string, string][]) : []),
    ],
    to: { name: inv.customerName, lines: [inv.customerAddress, inv.companyPhone], trn: inv.customerTrn },
    items: items(inv.items),
    showPrices: true,
    vatPerLine: true,
    vatPct: inv.vatPct,
    subtotal: inv.subtotal,
    vatAmount: inv.vatAmount,
    total: inv.total,
    amountInWords: true,
    notes: [`Please pay by ${longDay(inv.dueDate)} and quote ${inv.number} with your payment.`, ...termLines(inv.notes ?? "")],
    terms: termLines(inv.terms ?? ""),
    bank: bankFor(det.bank, inv.sellerSnapshot),
    stamp: inv.status === "cancelled" ? "CANCELLED" : undefined,
    preparedBy: inv.author?.name,
  };
}

/**
 * A tax credit note: refers to the invoice it adjusts, says why, and shows what the invoice is worth afterwards.
 * `creditId` picks one when an invoice has several; left out, the latest.
 */
export function creditDoc(inv: Invoice, creditId?: number): SalesDocData | null {
  const c = inv.credits.find((x) => x.id === creditId) ?? inv.credits.at(-1);
  if (!c) return null;
  const upToThis = inv.credits.filter((x) => x.id <= c.id);
  const after = round2(inv.total - upToThis.reduce((s, x) => s + x.total, 0));
  return {
    title: "TAX CREDIT NOTE",
    number: c.number,
    meta: [
      ["Date", longDay(c.issueDate)],
      ["Invoice", inv.number],
      ["Invoice date", longDay(inv.issueDate)],
      ["Invoice value", money(inv.total)],
      ["Value after this note", money(after)],
    ],
    to: { name: inv.customerName, lines: [inv.customerAddress], trn: inv.customerTrn },
    items: items(c.items),
    showPrices: true,
    vatPerLine: true,
    vatPct: inv.vatPct,
    subtotal: c.subtotal,
    vatAmount: c.vatAmount,
    total: c.total,
    amountInWords: true,
    notes: [`Reason: ${c.reason}`, ...(c.eventDate ? [`Goods returned or price agreed on ${longDay(c.eventDate)}.`] : []), after <= 0 ? `This credit note cancels invoice ${inv.number} in full.` : `This credit note adjusts invoice ${inv.number}.`],
  };
}

/** A debit note to a supplier: what we take back off their bill, and why. */
export function debitDoc(b: NonNullable<Awaited<ReturnType<typeof getBill>>>, debitId: number): SalesDocData | null {
  const d = b.debitNotes.find((x) => x.id === debitId);
  if (!d) return null;
  const after = round2(b.total - b.debitNotes.filter((x) => x.id <= d.id).reduce((s, x) => s + x.total, 0));
  // the note that clears a bill takes its round-off back too
  const roundOff = round2(d.total - d.subtotal - d.vatAmount);
  return {
    title: "DEBIT NOTE",
    partyLabel: "Supplier",
    number: d.number,
    meta: [
      ["Date", longDay(d.issueDate)],
      ["Your invoice", b.supplierRef || b.number],
      ["Invoice date", longDay(b.billDate)],
      ...(d.supplierRef ? ([["Your credit note", d.supplierRef]] as [string, string][]) : []),
      ["Value after this note", money(after)],
    ],
    to: { name: b.payee, lines: [b.supplier?.address ?? ""], trn: b.supplier?.trn ?? "" },
    items: d.items.map((i) => ({ id: i.id, description: i.description, qty: i.qty, unitPrice: i.unitCost, taxCode: i.taxCode })),
    showPrices: true,
    vatPerLine: true,
    vatPct: b.vatPct,
    subtotal: d.subtotal,
    vatAmount: d.vatAmount,
    total: d.total,
    amountInWords: true,
    notes: [`Reason: ${d.reason}`, ...(roundOff ? [`The total includes your invoice's round-off of ${money(roundOff)}.`] : [])],
  };
}
