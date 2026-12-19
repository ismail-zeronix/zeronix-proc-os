/**
 * Purchase orders in one place: where an order stands and how it prints. Pure, so the form's paper, the saved one and
 * the lists say the same. An order is never in the books; the supplier's bill is.
 */
import type { SalesDocData } from "@/components/sales-document";
import { registeredOn, type Book } from "@/lib/book";
import { SAYS, termsWords, W } from "@/lib/paper-words";
import { paperLines } from "@/lib/papers";

export type PoStateKey = "waiting" | "part" | "late" | "billed" | "closed" | "cancelled";
export const PO_LABELS: Record<PoStateKey, string> = {
  waiting: "Waiting",
  part: "Part received",
  late: "Late",
  billed: "Received",
  closed: "Closed",
  cancelled: "Cancelled",
};

/** Where an order stands: `billed` and `left` are the quantities on the supplier's bills and the ones still to come. */
export function poState(o: { status: string; expectedOn: string | null; billed: number; left: number }, today: string): { key: PoStateKey; label: string } {
  const key: PoStateKey = o.status === "cancelled" ? "cancelled" : o.left <= 0 ? "billed" : o.status === "closed" ? "closed" : o.expectedOn && o.expectedOn < today ? "late" : o.billed > 0 ? "part" : "waiting";
  return { key, label: PO_LABELS[key] };
}

export interface PurchaseOrderPaper {
  number: string;
  orderDate: string;
  expectedOn: string | null;
  termsDays: number;
  supplierRef: string;
  deliverTo: string;
  supplier: { name: string; nameAr?: string; address: string; phone: string; trn: string };
  lines: { id: number; description: string; qty: number; unit?: string; unitCost: number; taxCode: string }[];
  vatPct: number;
  subtotal: number;
  vatAmount: number;
  total: number;
  notes: string;
  cancelled?: boolean;
  /** Not saved yet, so it has no number to quote. */
  unsaved?: boolean;
  preparedBy?: string;
}

/** The paper the supplier gets. `prices` off: quantities only, for someone who does not see costs. */
export function purchaseOrderPaper(p: PurchaseOrderPaper, book: Book, prices = true): SalesDocData {
  const registered = registeredOn(book, p.orderDate);
  return {
    title: W.purchaseOrder,
    noVat: !registered,
    partyLabel: W.supplier,
    number: p.number,
    meta: [
      [W.date, { day: p.orderDate }],
      ...(p.expectedOn ? ([[W.expectedOn, { day: p.expectedOn }]] as SalesDocData["meta"]) : []),
      [W.terms, termsWords(p.termsDays)],
      ...(p.supplierRef ? ([[W.yourQuotation, p.supplierRef]] as SalesDocData["meta"]) : []),
    ],
    to: { name: p.supplier.name, nameAr: p.supplier.nameAr, lines: [p.supplier.address, p.supplier.phone], trn: p.supplier.trn },
    shipTo: p.deliverTo ? { label: W.deliverTo, lines: [p.deliverTo] } : undefined,
    items: paperLines(p.lines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPrice: l.unitCost, taxCode: l.taxCode }))),
    showPrices: prices,
    vatPerLine: registered,
    vatPct: p.vatPct,
    subtotal: p.subtotal,
    vatAmount: p.vatAmount,
    total: p.total,
    amountInWords: true,
    notes: [...(p.notes ? [p.notes] : []), ...(p.unsaved ? [] : [SAYS.quotePo(p.number)])],
    stamp: p.cancelled ? W.cancelled : undefined,
    preparedBy: p.preparedBy,
  };
}
