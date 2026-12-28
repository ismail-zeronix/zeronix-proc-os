import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { takeNumber } from "@/lib/doc-numbers";
import { movesOf } from "@/lib/inventory/engine";
import { baseQty } from "@/lib/item-units";
import { EXACT, exact, fromMinor as fromMinorIn, money, roundQty, sumMinor, toMinor as toMinorIn } from "@/lib/money";
import { orgBook } from "@/lib/org";
import { lineCost } from "@/lib/purchases";
import { lineTotal } from "@/lib/quotation";

// what is left, given back and released here is always added up from amounts already in the currency: exact at three decimals
const toMinor = (n: number) => toMinorIn(n, EXACT);
const fromMinor = (n: number) => fromMinorIn(n, EXACT);
import { noteVat } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { regimeFor } from "@/lib/tax/regime";
import { UserError } from "@/lib/user-error";
import { postAllocationDoc, postAllocationRemoved, postCreditNoteDoc, postDebitNoteDoc, postSupplierAllocationDoc, postSupplierAllocationRemoved } from "./documents";

/**
 * Credit notes (customer) and debit notes (supplier): all or part of a document given back, line by line. A note never
 * changes the document: it has its own number, date and entry, and the document remembers how much has been credited.
 */

export interface NoteLineInput {
  /** The document's line. */
  itemId: number;
  qty: number;
  /** Per unit, before VAT: the line's own price, or less for a price reduction. */
  unitPrice: number;
  /** The line is in cartons, but this counts (and prices) pieces: the item's own unit. */
  pieces?: boolean;
  /** Stock items: units coming back (credit note; default: the note's quantity when goods come back). */
  qtyBack?: number | null;
  /** Stock items with serial numbers: which serials come back or go back. */
  serials?: string[];
}

type Invoice = typeof schema.invoices.$inferSelect;
type Bill = typeof schema.bills.$inferSelect;

/** The collection task of an invoice is found by this exact title (never LIKE: INV-12 must not match INV-123, and "_" or "%" in a number are not wildcards). */
export const collectTitle = (number: string) => `Collect payment: ${number}`;

/** The unit of each note line: its document line's, or the item's own when pieces of a carton come back. */
async function noteUnits(tx: Tx, items: readonly { id: number; itemId: number | null; unit: string; unitPer: number }[], wanted: readonly NoteLineInput[]) {
  const ids = [...new Set(wanted.flatMap((w) => (w.pieces ? [items.find((i) => i.id === w.itemId)?.itemId ?? 0] : [])))].filter(Boolean);
  const own = new Map(ids.length ? (await tx.select({ id: schema.items.id, unit: schema.items.unit }).from(schema.items).where(inArray(schema.items.id, ids))).map((r) => [r.id, r.unit]) : []);
  return (w: NoteLineInput, item: { itemId: number | null; unit: string; unitPer: number }) => (w.pieces && item.itemId && item.unitPer !== 1 ? { unit: own.get(item.itemId) ?? "", unitPer: 1 } : { unit: item.unit, unitPer: item.unitPer });
}

/** What is left of each line after earlier notes, keyed by the document's line id. */
function leftPerLine(items: readonly { id: number; net: number }[], credited: readonly { itemId: number | null; net: number }[]) {
  const left = new Map(items.map((i) => [i.id, toMinor(i.net)]));
  for (const c of credited) if (c.itemId != null && left.has(c.itemId)) left.set(c.itemId, (left.get(c.itemId) as number) - toMinor(c.net));
  return left;
}

/** Every line that still has value, at what is left of it: what a note cancelling the rest of a document gives back. */
const wholeRest = (items: readonly { id: number; qty: number; unitPrice: number; net: number }[], left: Map<number, number>): NoteLineInput[] =>
  items
    .map((i) => ({ i, rest: left.get(i.id) ?? 0 }))
    .filter((x) => x.rest > 0)
    .map(({ i, rest }) => (rest === toMinor(i.net) ? { itemId: i.id, qty: i.qty, unitPrice: i.unitPrice } : { itemId: i.id, qty: 1, unitPrice: fromMinor(rest) }));

export interface CreditNoteResult {
  id: number;
  number: string;
  subtotal: number;
  vat: number;
  total: number;
  /** It reached the invoice's whole value: the invoice is cancelled. */
  cleared: boolean;
  /** Money already paid that no longer has an invoice to pay: it is now an advance. */
  toAdvance: number;
}

/**
 * Writes a credit note and posts it. `lines` null gives back everything still left on the invoice. What was already paid
 * beyond the new value of the invoice comes off it and stays with the customer as an advance.
 */
/**
 * The reason code a credit note keeps: the one chosen, checked against the country's list; for a whole invoice cancelled,
 * the list's cancel reason; "" where the country has no list.
 */
export function reasonCodeFor(book: { tax: Parameters<typeof regimeFor>[0] }, code: string | undefined, cancelsAll: boolean): string {
  const list = regimeFor(book.tax).creditReasons;
  if (!list?.length) return "";
  if (code) {
    if (!list.some((r) => r.code === code)) throw new UserError("Pick why the credit note is issued from the list.");
    return code;
  }
  return cancelsAll ? (list.find((r) => r.cancel)?.code ?? "") : "";
}

export async function writeCreditNote(tx: Tx, orgId: number, userId: number, inv: Invoice, d: { date: string; eventDate?: string; reason: string; reasonCode?: string; goodsBack: boolean; lines: NoteLineInput[] | null }): Promise<CreditNoteResult> {
  const book = await orgBook(orgId);
  const m = (n: number) => money(n, book);
  const items = (await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id))).map((i) => ({ ...i, net: lineTotal(i, book.decimals) }));
  const n = schema.creditNotes;
  const earlier = await tx.select({ id: n.id, vat: n.vatAmount }).from(n).where(eq(n.invoiceId, inv.id));
  const cItems = schema.creditNoteItems;
  const credited = (await tx.select({ itemId: cItems.invoiceItemId, qty: cItems.qty, unitPrice: cItems.unitPrice, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.creditNoteId)).where(eq(n.invoiceId, inv.id))).map((c) => ({ ...c, net: lineTotal(c, book.decimals) }));
  const left = leftPerLine(items, credited);
  const wanted = (d.lines ?? wholeRest(items, left)).filter((l) => l.qty > 0 && l.unitPrice > 0);
  const unitOf = await noteUnits(tx, items, wanted);
  if (!wanted.length) throw new UserError("Pick at least one line with a quantity and a price.");

  const lines = wanted.map((w) => {
    const item = items.find((i) => i.id === w.itemId);
    if (!item) throw new UserError("That line is not on this invoice.");
    const net = lineTotal({ qty: w.qty, unitPrice: w.unitPrice }, book.decimals);
    if (toMinor(net) > (left.get(item.id) ?? 0)) throw new UserError(`"${item.description}" has ${m(fromMinor(left.get(item.id) ?? 0))} left to credit, less than the ${m(net)} on this note.`);
    left.set(item.id, (left.get(item.id) ?? 0) - toMinor(net));
    return { item, qty: w.qty, ...unitOf(w, item), unitPrice: exact(w.unitPrice), net };
  });

  const cleared = [...left.values()].every((v) => v <= 0);
  const standardItems = items.filter((i) => i.taxCode === "SR");
  const remainingStandard = fromMinor(sumMinor(standardItems.map((i) => toMinor(i.net))) - sumMinor(credited.filter((c) => c.code === "SR").map((c) => toMinor(c.net))));
  const vatLeft = exact(inv.vatAmount - earlier.reduce((s, e) => s + e.vat, 0));
  const vat = cleared ? vatLeft : noteVat(lines.map((l) => ({ net: l.net, code: l.item.taxCode })), { standardNet: remainingStandard, vat: vatLeft }, book);
  // clearing the invoice gives back exactly its own totals, whatever old lines add up to
  const subtotal = cleared ? exact(inv.subtotal - inv.creditedNet) : fromMinor(sumMinor(lines.map((l) => toMinor(l.net))));
  const total = exact(subtotal + vat);

  const number = await takeNumber(tx, "credit_note", d.date);
  // only what was sold from stock can be back in stock
  const goodsBack = d.goodsBack && (await movesOf(tx, orgId, "invoice", inv.id, ["sale"])).length > 0;
  const [cn] = await tx.insert(n).values({ number, invoiceId: inv.id, issueDate: d.date, eventDate: d.eventDate ?? d.date, reason: d.reason, reasonCode: reasonCodeFor(book, d.reasonCode, !d.lines), subtotal, vatAmount: vat, total, goodsBack, createdBy: userId }).returning({ id: n.id });
  // stock items coming back: on a note cancelling the rest, every unit not yet back (and its serials); otherwise what the
  // line says. The stock engine (lib/ledger/stock-docs.ts) caps it at what the invoice line really sold.
  const before = await tx.select({ line: cItems.invoiceItemId, qtyBack: cItems.qtyBack, unitPer: cItems.unitPer, serials: cItems.serials }).from(cItems).innerJoin(n, eq(n.id, cItems.creditNoteId)).where(eq(n.invoiceId, inv.id));
  const backOf = (l: (typeof lines)[number], input: NoteLineInput | undefined) => {
    if (!goodsBack || l.item.itemId == null) return { qtyBack: null, serials: [] as string[] };
    const done = before.filter((b) => b.line === l.item.id);
    if (!d.lines) {
      const gone = new Set(done.flatMap((b) => b.serials));
      // counted in the item's own unit: cartons may have come back in part, as pieces
      const own = baseQty(l.item) - done.reduce((s, b) => s + baseQty({ qty: b.qtyBack ?? 0, unitPer: b.unitPer }), 0);
      return { qtyBack: roundQty(own / l.unitPer), serials: l.item.serials.filter((s) => !gone.has(s)) };
    }
    return { qtyBack: input?.qtyBack ?? l.qty, serials: input?.serials ?? [] };
  };
  await tx.insert(cItems).values(
    lines.map((l, position) => ({ organizationId: orgId, creditNoteId: cn.id, invoiceItemId: l.item.id, position, description: l.item.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, unitPrice: l.unitPrice, lineKind: l.item.lineKind, taxCode: l.item.taxCode, itemId: l.item.itemId, ...backOf(l, d.lines?.find((x) => x.itemId === l.item.id)) })),
  );
  await tx
    .update(schema.invoices)
    .set({ creditedNet: exact(inv.creditedNet + subtotal), creditedTotal: exact(inv.creditedTotal + total), ...(cleared ? { status: "cancelled" } : {}) })
    .where(eq(schema.invoices.id, inv.id));
  await postCreditNoteDoc(tx, orgId, cn.id, userId);

  const toAdvance = await releaseCustomerMoney(tx, orgId, userId, inv, exact(inv.total - inv.creditedTotal - total), d.date, number);

  if (cleared) {
    // back to where it was before the invoice: Delivered if it has a delivery note, otherwise Confirmed
    if (inv.orderId) await tx.update(schema.salesOrders).set({ status: sql`CASE WHEN ${schema.salesOrders.dnNumber} IS NULL THEN 'open' ELSE 'delivered' END` }).where(eq(schema.salesOrders.id, inv.orderId));
    await tx.delete(schema.tasks).where(and(eq(schema.tasks.status, "open"), eq(schema.tasks.title, collectTitle(inv.number))));
  } else if (exact(inv.total - inv.creditedTotal - total) <= (await paidOn(tx, inv.id))) {
    await tx.update(schema.tasks).set({ status: "done", doneAt: new Date() }).where(and(eq(schema.tasks.status, "open"), eq(schema.tasks.title, collectTitle(inv.number))));
  }
  return { id: cn.id, number, subtotal, vat, total, cleared, toAdvance };
}

async function paidOn(tx: Tx, invoiceId: number) {
  const a = schema.paymentAllocations;
  const rows = await tx.select({ amount: a.amount }).from(a).where(and(eq(a.invoiceId, invoiceId), isNull(a.voidedAt)));
  return fromMinor(sumMinor(rows.map((r) => toMinor(r.amount))));
}

/** Takes money off an invoice, newest payment first, until no more than `newValue` is set against it. */
async function releaseCustomerMoney(tx: Tx, orgId: number, userId: number, inv: Invoice, newValue: number, date: string, noteNumber: string): Promise<number> {
  const a = schema.paymentAllocations;
  const rows = await tx.select().from(a).where(and(eq(a.invoiceId, inv.id), isNull(a.voidedAt))).orderBy(desc(a.appliedOn), desc(a.id)).for("update");
  let excess = sumMinor(rows.map((r) => toMinor(r.amount))) - toMinor(newValue);
  if (excess <= 0) return 0;
  const released = excess;
  for (const r of rows) {
    if (excess <= 0) break;
    const amount = toMinor(r.amount);
    const take = Math.min(amount, excess);
    excess -= take;
    await tx.update(a).set({ voidedAt: new Date() }).where(eq(a.id, r.id));
    await postAllocationRemoved(tx, orgId, r.id, `${noteNumber} gave back part of ${inv.number}`, userId, date);
    if (take < amount) {
      const [again] = await tx.insert(a).values({ paymentId: r.paymentId, invoiceId: inv.id, amount: fromMinor(amount - take), appliedOn: date, createdBy: userId }).returning({ id: a.id });
      await postAllocationDoc(tx, orgId, again.id, userId);
    }
  }
  await audit(tx, { userId, action: "payment.unapply", entity: "invoice", entityId: inv.id, summary: `${money(fromMinor(released), await orgBook(orgId))} already paid on ${inv.number} is now an advance (${noteNumber})`, after: { noteNumber, amount: fromMinor(released) } });
  return fromMinor(released);
}

export interface DebitNoteResult {
  id: number;
  number: string;
  subtotal: number;
  vat: number;
  total: number;
  toAdvance: number;
}

/** Writes a supplier debit note and posts it. What was already paid beyond the new value of the bill becomes an advance with the supplier. */
export async function writeDebitNote(tx: Tx, orgId: number, userId: number, b: Bill, d: { date: string; reason: string; supplierRef: string; lines: NoteLineInput[]; /** Stock items go back to the supplier (they leave stock); false: only the price came down. */ goodsBack?: boolean }): Promise<DebitNoteResult> {
  const book = await orgBook(orgId);
  const m = (n: number) => money(n, book);
  const items = (await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id)).orderBy(asc(schema.billItems.position), asc(schema.billItems.id))).map((i) => ({ ...i, net: lineCost(i, book.decimals) }));
  const n = schema.debitNotes;
  const cItems = schema.debitNoteItems;
  const earlier = await tx.select({ vat: n.vatAmount }).from(n).where(eq(n.billId, b.id));
  const credited = (await tx.select({ itemId: cItems.billItemId, qty: cItems.qty, unitCost: cItems.unitCost, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.debitNoteId)).where(eq(n.billId, b.id))).map((c) => ({ ...c, net: lineCost(c, book.decimals) }));
  const left = leftPerLine(items, credited);
  const wanted = d.lines.filter((l) => l.qty > 0 && l.unitPrice > 0);
  if (!wanted.length) throw new UserError("Pick at least one line with a quantity and a price.");
  const unitOf = await noteUnits(tx, items, wanted);
  const lines = wanted.map((w) => {
    const item = items.find((i) => i.id === w.itemId);
    if (!item) throw new UserError("That line is not on this bill.");
    const net = lineCost({ qty: w.qty, unitCost: w.unitPrice }, book.decimals);
    if (toMinor(net) > (left.get(item.id) ?? 0)) throw new UserError(`"${item.description}" has ${m(fromMinor(left.get(item.id) ?? 0))} left to take back, less than the ${m(net)} on this note.`);
    left.set(item.id, (left.get(item.id) ?? 0) - toMinor(net));
    return { item, qty: w.qty, ...unitOf(w, item), unitCost: exact(w.unitPrice), net };
  });
  const cleared = [...left.values()].every((v) => v <= 0);
  const vatLeft = exact(b.vatAmount - earlier.reduce((s, e) => s + e.vat, 0));
  const remainingStandard = fromMinor(sumMinor(items.filter((i) => i.taxCode === "SR").map((i) => toMinor(i.net))) - sumMinor(credited.filter((c) => c.code === "SR").map((c) => toMinor(c.net))));
  const vat = cleared ? vatLeft : noteVat(lines.map((l) => ({ net: l.net, code: l.item.taxCode })), { standardNet: remainingStandard, vat: vatLeft }, book);
  const subtotal = cleared ? exact(b.subtotal - b.creditedNet) : fromMinor(sumMinor(lines.map((l) => toMinor(l.net))));
  const total = exact(subtotal + vat);

  const number = await takeNumber(tx, "debit_note", d.date);
  const [dn] = await tx.insert(n).values({ organizationId: orgId, number, billId: b.id, issueDate: d.date, reason: d.reason, supplierRef: d.supplierRef, goodsBack: !!d.goodsBack, subtotal, vatAmount: vat, total, createdBy: userId }).returning({ id: n.id });
  await tx.insert(cItems).values(lines.map((l, position) => ({ organizationId: orgId, debitNoteId: dn.id, billItemId: l.item.id, position, description: l.item.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, unitCost: l.unitCost, taxCode: l.item.taxCode, itemId: l.item.itemId, serials: d.goodsBack ? (d.lines.find((x) => x.itemId === l.item.id)?.serials ?? []) : [] })));
  await tx.update(schema.bills).set({ creditedNet: exact(b.creditedNet + subtotal), creditedTotal: exact(b.creditedTotal + total) }).where(eq(schema.bills.id, b.id));
  await postDebitNoteDoc(tx, orgId, dn.id, userId);
  const toAdvance = await releaseSupplierMoney(tx, orgId, userId, b, exact(b.total - b.creditedTotal - total), d.date, number);
  return { id: dn.id, number, subtotal, vat, total, toAdvance };
}

async function releaseSupplierMoney(tx: Tx, orgId: number, userId: number, b: Bill, newValue: number, date: string, noteNumber: string): Promise<number> {
  const a = schema.supplierPaymentAllocations;
  const rows = await tx.select().from(a).where(and(eq(a.billId, b.id), isNull(a.voidedAt))).orderBy(desc(a.appliedOn), desc(a.id)).for("update");
  let excess = sumMinor(rows.map((r) => toMinor(r.amount))) - toMinor(newValue);
  if (excess <= 0) return 0;
  const released = excess;
  for (const r of rows) {
    if (excess <= 0) break;
    const amount = toMinor(r.amount);
    const take = Math.min(amount, excess);
    excess -= take;
    await tx.update(a).set({ voidedAt: new Date() }).where(eq(a.id, r.id));
    await postSupplierAllocationRemoved(tx, orgId, r.id, `${noteNumber} took back part of ${b.number}`, userId, date);
    if (take < amount) {
      const [again] = await tx.insert(a).values({ paymentId: r.paymentId, billId: b.id, amount: fromMinor(amount - take), appliedOn: date, createdBy: userId }).returning({ id: a.id });
      await postSupplierAllocationDoc(tx, orgId, again.id, userId);
    }
  }
  await audit(tx, { userId, action: "supplier_payment.unapply", entity: "bill", entityId: b.id, summary: `${money(fromMinor(released), await orgBook(orgId))} already paid on ${b.number} is now an advance (${noteNumber})`, after: { noteNumber, amount: fromMinor(released) } });
  return fromMinor(released);
}
