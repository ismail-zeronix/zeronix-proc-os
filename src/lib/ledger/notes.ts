import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { nextSeq } from "@/lib/doc-numbers";
import { yearNumber } from "@/lib/invoicing";
import { fromMinor, sumMinor, toMinor } from "@/lib/money";
import { lineCost } from "@/lib/purchases";
import { lineTotal, money, round2 } from "@/lib/quotation";
import { noteVat } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { postAllocationDoc, postAllocationRemoved, postCreditNoteDoc, postDebitNoteDoc, postSupplierAllocationDoc, postSupplierAllocationRemoved, reverseDocument, soldCostOf } from "./documents";
import { liveEntry } from "./period";
import { reverseEntry } from "./post";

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
  /** Stock items: units coming back (credit note; default: the note's quantity when goods come back). */
  qtyBack?: number | null;
  /** Stock items with serial numbers: which serials come back or go back. */
  serials?: string[];
}

type Invoice = typeof schema.invoices.$inferSelect;
type Bill = typeof schema.bills.$inferSelect;

/** The collection task of an invoice is found by this exact title (never LIKE: INV-12 must not match INV-123, and "_" or "%" in a number are not wildcards). */
export const collectTitle = (number: string) => `Collect payment: ${number}`;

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
export async function writeCreditNote(tx: Tx, orgId: number, userId: number, inv: Invoice, d: { date: string; eventDate?: string; reason: string; goodsBack: boolean; goodsCost?: number | null; lines: NoteLineInput[] | null }): Promise<CreditNoteResult> {
  const items = (await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id))).map((i) => ({ ...i, net: lineTotal(i) }));
  const n = schema.creditNotes;
  const earlier = await tx.select({ id: n.id, vat: n.vatAmount }).from(n).where(eq(n.invoiceId, inv.id));
  const cItems = schema.creditNoteItems;
  const credited = (await tx.select({ itemId: cItems.invoiceItemId, qty: cItems.qty, unitPrice: cItems.unitPrice, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.creditNoteId)).where(eq(n.invoiceId, inv.id))).map((c) => ({ ...c, net: lineTotal(c) }));
  const left = leftPerLine(items, credited);
  const wanted = (d.lines ?? wholeRest(items, left)).filter((l) => l.qty > 0 && l.unitPrice > 0);
  if (!wanted.length) throw new UserError("Pick at least one line with a quantity and a price.");

  const lines = wanted.map((w) => {
    const item = items.find((i) => i.id === w.itemId);
    if (!item) throw new UserError("That line is not on this invoice.");
    const net = lineTotal({ qty: w.qty, unitPrice: w.unitPrice });
    if (toMinor(net) > (left.get(item.id) ?? 0)) throw new UserError(`"${item.description}" has ${money(fromMinor(left.get(item.id) ?? 0))} left to credit, less than the ${money(net)} on this note.`);
    left.set(item.id, (left.get(item.id) ?? 0) - toMinor(net));
    return { item, qty: w.qty, unitPrice: round2(w.unitPrice), net };
  });

  const cleared = [...left.values()].every((v) => v <= 0);
  const standardItems = items.filter((i) => i.taxCode === "SR");
  const remainingStandard = fromMinor(sumMinor(standardItems.map((i) => toMinor(i.net))) - sumMinor(credited.filter((c) => c.code === "SR").map((c) => toMinor(c.net))));
  const vatLeft = round2(inv.vatAmount - earlier.reduce((s, e) => s + e.vat, 0));
  const vat = cleared ? vatLeft : noteVat(lines.map((l) => ({ net: l.net, code: l.item.taxCode })), { standardNet: remainingStandard, vat: vatLeft });
  // clearing the invoice gives back exactly its own totals, whatever old lines add up to
  const subtotal = cleared ? round2(inv.subtotal - inv.creditedNet) : fromMinor(sumMinor(lines.map((l) => toMinor(l.net))));
  const total = round2(subtotal + vat);

  if (d.goodsCost != null) {
    const sold = await soldCostOf(tx, orgId, inv.id);
    if (d.goodsBack && round2(d.goodsCost) > sold) throw new UserError(`Only ${money(sold)} of this sale's cost is in cost of goods sold, less than the ${money(d.goodsCost)} entered as coming back.`);
  }

  const year = Number(d.date.slice(0, 4));
  const seq = await nextSeq(tx, "credit", n, n.year, n.seq, year);
  const number = yearNumber("ZCN", year, seq);
  // a note cancelling a whole untouched invoice sends every cost back; otherwise only what is said to be coming back
  const goodsCost = d.goodsBack ? (d.goodsCost != null ? round2(d.goodsCost) : cleared && !earlier.length ? null : await soldCostOf(tx, orgId, inv.id)) : null;
  const [cn] = await tx.insert(n).values({ year, seq, number, invoiceId: inv.id, issueDate: d.date, eventDate: d.eventDate ?? d.date, reason: d.reason, subtotal, vatAmount: vat, total, goodsBack: d.goodsBack, goodsCost, createdBy: userId }).returning({ id: n.id });
  // stock items coming back: on a note cancelling the rest, every unit not yet back (and its serials); otherwise what the
  // line says. The stock engine (lib/ledger/stock-docs.ts) caps it at what the invoice line really sold.
  const before = await tx.select({ line: cItems.invoiceItemId, qtyBack: cItems.qtyBack, serials: cItems.serials }).from(cItems).innerJoin(n, eq(n.id, cItems.creditNoteId)).where(eq(n.invoiceId, inv.id));
  const backOf = (l: (typeof lines)[number], input: NoteLineInput | undefined) => {
    if (!d.goodsBack || l.item.itemId == null) return { qtyBack: null, serials: [] as string[] };
    const done = before.filter((b) => b.line === l.item.id);
    if (!d.lines) {
      const gone = new Set(done.flatMap((b) => b.serials));
      return { qtyBack: round2(l.item.qty - done.reduce((s, b) => s + (b.qtyBack ?? 0), 0)), serials: l.item.serials.filter((s) => !gone.has(s)) };
    }
    return { qtyBack: input?.qtyBack ?? l.qty, serials: input?.serials ?? [] };
  };
  await tx.insert(cItems).values(
    lines.map((l, position) => ({ organizationId: orgId, creditNoteId: cn.id, invoiceItemId: l.item.id, position, description: l.item.description, qty: l.qty, unitPrice: l.unitPrice, lineKind: l.item.lineKind, taxCode: l.item.taxCode, itemId: l.item.itemId, ...backOf(l, d.lines?.find((x) => x.itemId === l.item.id)) })),
  );
  await tx
    .update(schema.invoices)
    .set({ creditedNet: round2(inv.creditedNet + subtotal), creditedTotal: round2(inv.creditedTotal + total), ...(cleared ? { status: "cancelled" } : {}) })
    .where(eq(schema.invoices.id, inv.id));
  await postCreditNoteDoc(tx, orgId, cn.id, userId);

  const toAdvance = await releaseCustomerMoney(tx, orgId, userId, inv, round2(inv.total - inv.creditedTotal - total), d.date, number);

  if (cleared) {
    // back to where it was before the invoice: Delivered if it has a delivery note, otherwise Confirmed
    if (inv.orderId) await tx.update(schema.salesOrders).set({ status: sql`CASE WHEN ${schema.salesOrders.dnNumber} IS NULL THEN 'open' ELSE 'delivered' END` }).where(eq(schema.salesOrders.id, inv.orderId));
    await tx.delete(schema.tasks).where(and(eq(schema.tasks.status, "open"), eq(schema.tasks.title, collectTitle(inv.number))));
  } else if (round2(inv.total - inv.creditedTotal - total) <= (await paidOn(tx, inv.id))) {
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
  await audit(tx, { userId, action: "payment.unapply", entity: "invoice", entityId: inv.id, summary: `${money(fromMinor(released))} already paid on ${inv.number} is now an advance (${noteNumber})`, after: { noteNumber, amount: fromMinor(released) } });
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
  const items = (await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id)).orderBy(asc(schema.billItems.position), asc(schema.billItems.id))).map((i) => ({ ...i, net: lineCost(i) }));
  const n = schema.debitNotes;
  const cItems = schema.debitNoteItems;
  const earlier = await tx.select({ vat: n.vatAmount }).from(n).where(eq(n.billId, b.id));
  const credited = (await tx.select({ itemId: cItems.billItemId, qty: cItems.qty, unitCost: cItems.unitCost, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.debitNoteId)).where(eq(n.billId, b.id))).map((c) => ({ ...c, net: lineCost(c) }));
  const left = leftPerLine(items, credited);
  const wanted = d.lines.filter((l) => l.qty > 0 && l.unitPrice > 0);
  if (!wanted.length) throw new UserError("Pick at least one line with a quantity and a price.");
  const lines = wanted.map((w) => {
    const item = items.find((i) => i.id === w.itemId);
    if (!item) throw new UserError("That line is not on this bill.");
    const net = lineCost({ qty: w.qty, unitCost: w.unitPrice });
    if (toMinor(net) > (left.get(item.id) ?? 0)) throw new UserError(`"${item.description}" has ${money(fromMinor(left.get(item.id) ?? 0))} left to take back, less than the ${money(net)} on this note.`);
    left.set(item.id, (left.get(item.id) ?? 0) - toMinor(net));
    return { item, qty: w.qty, unitCost: round2(w.unitPrice), net };
  });
  const cleared = [...left.values()].every((v) => v <= 0);
  const vatLeft = round2(b.vatAmount - earlier.reduce((s, e) => s + e.vat, 0));
  const remainingStandard = fromMinor(sumMinor(items.filter((i) => i.taxCode === "SR").map((i) => toMinor(i.net))) - sumMinor(credited.filter((c) => c.code === "SR").map((c) => toMinor(c.net))));
  const vat = cleared ? vatLeft : noteVat(lines.map((l) => ({ net: l.net, code: l.item.taxCode })), { standardNet: remainingStandard, vat: vatLeft });
  const subtotal = cleared ? round2(b.subtotal - b.creditedNet) : fromMinor(sumMinor(lines.map((l) => toMinor(l.net))));
  // the note that clears the bill takes the supplier's round-off back too, so no fils stay owed
  const total = round2(subtotal + vat + (cleared ? b.roundOff : 0));

  const year = Number(d.date.slice(0, 4));
  const seq = await nextSeq(tx, "debit", n, n.year, n.seq, year);
  const number = yearNumber("ZDB", year, seq);
  const [dn] = await tx.insert(n).values({ organizationId: orgId, year, seq, number, billId: b.id, issueDate: d.date, reason: d.reason, supplierRef: d.supplierRef, goodsBack: !!d.goodsBack, subtotal, vatAmount: vat, total, createdBy: userId }).returning({ id: n.id });
  await tx.insert(cItems).values(lines.map((l, position) => ({ organizationId: orgId, debitNoteId: dn.id, billItemId: l.item.id, position, description: l.item.description, qty: l.qty, unitCost: l.unitCost, taxCode: l.item.taxCode, itemId: l.item.itemId, serials: d.goodsBack ? (d.lines.find((x) => x.itemId === l.item.id)?.serials ?? []) : [] })));
  await tx.update(schema.bills).set({ creditedNet: round2(b.creditedNet + subtotal), creditedTotal: round2(b.creditedTotal + total) }).where(eq(schema.bills.id, b.id));
  await postDebitNoteDoc(tx, orgId, dn.id, userId);
  const toAdvance = await releaseSupplierMoney(tx, orgId, userId, b, round2(b.total - b.creditedTotal - total), d.date, number);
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
  await audit(tx, { userId, action: "supplier_payment.unapply", entity: "bill", entityId: b.id, summary: `${money(fromMinor(released))} already paid on ${b.number} is now an advance (${noteNumber})`, after: { noteNumber, amount: fromMinor(released) } });
  return fromMinor(released);
}

/** A note being corrected: its new date, wording and lines (the document's line ids, as on a new note). */
export interface NoteEditInput {
  date: string;
  eventDate?: string;
  reason: string;
  supplierRef?: string;
  lines: NoteLineInput[];
}

/** The values a corrected note works out to, against what the other notes on the same document already gave back. */
function noteFigures<T extends { id: number; net: number; taxCode: string; description: string }>(
  items: T[],
  others: { itemId: number | null; net: number; code: string }[],
  otherVat: number,
  docVat: number,
  wanted: NoteLineInput[],
  net: (w: NoteLineInput) => number,
) {
  const left = leftPerLine(items, others);
  const picked = wanted.filter((l) => l.qty > 0 && l.unitPrice > 0);
  if (!picked.length) throw new UserError("Keep at least one line with a quantity and a price.");
  const lines = picked.map((w) => {
    const item = items.find((i) => i.id === w.itemId);
    if (!item) throw new UserError("That line is not on the document.");
    const n = net(w);
    if (toMinor(n) > (left.get(item.id) ?? 0)) throw new UserError(`"${item.description}" has ${money(fromMinor(left.get(item.id) ?? 0))} left to give back, less than the ${money(n)} on this note.`);
    left.set(item.id, (left.get(item.id) ?? 0) - toMinor(n));
    return { item, w, net: n };
  });
  if ([...left.values()].every((v) => v <= 0)) throw new UserError("Corrected like this, the note gives back everything that is left. Cancel the document instead.");
  const remainingStandard = fromMinor(sumMinor(items.filter((i) => i.taxCode === "SR").map((i) => toMinor(i.net))) - sumMinor(others.filter((c) => c.code === "SR").map((c) => toMinor(c.net))));
  const vat = noteVat(lines.map((l) => ({ net: l.net, code: l.item.taxCode })), { standardNet: remainingStandard, vat: round2(docVat - otherVat) });
  const subtotal = fromMinor(sumMinor(lines.map((l) => toMinor(l.net))));
  return { lines, subtotal, vat, total: round2(subtotal + vat) };
}

/** The stock a note moved stays; it now points at the note's new lines. */
async function keepNoteMoves(tx: Tx, orgId: number, type: "credit_note" | "debit_note", noteId: number, was: { id: number; lineId: number | null }[], now: { id: number; lineId: number | null }[]) {
  const m = schema.stockMoves;
  for (const w of was) {
    const next = now.find((n) => n.lineId === w.lineId);
    if (next) await tx.update(m).set({ sourceLineId: next.id }).where(and(eq(m.organizationId, orgId), eq(m.sourceType, type), eq(m.sourceId, noteId), eq(m.sourceLineId, w.id)));
  }
}

/**
 * Corrects a saved credit note in place (same number): new lines, date and reason, the invoice's credited totals moved by
 * the difference, the ledger entry reversed and posted again. The caller checks it may be edited (newest note, dates open,
 * and the same units when goods came back); this refuses a correction that would cancel the invoice or leave it worth less than is paid on it.
 */
export async function rewriteCreditNote(tx: Tx, orgId: number, userId: number, inv: Invoice, cn: typeof schema.creditNotes.$inferSelect, d: NoteEditInput, why: string) {
  const items = (await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id))).map((i) => ({ ...i, net: lineTotal(i) }));
  const n = schema.creditNotes;
  const cItems = schema.creditNoteItems;
  const otherVat = (await tx.select({ vat: n.vatAmount }).from(n).where(and(eq(n.invoiceId, inv.id), sql`${n.id} <> ${cn.id}`))).reduce((s, e) => s + e.vat, 0);
  const others = (await tx.select({ itemId: cItems.invoiceItemId, qty: cItems.qty, unitPrice: cItems.unitPrice, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.creditNoteId)).where(and(eq(n.invoiceId, inv.id), sql`${n.id} <> ${cn.id}`))).map((c) => ({ ...c, net: lineTotal(c) }));
  const f = noteFigures(items, others, otherVat, inv.vatAmount, d.lines, (w) => lineTotal({ qty: w.qty, unitPrice: w.unitPrice }));
  const creditedTotal = round2(inv.creditedTotal - cn.total + f.total);
  const paid = await paidOn(tx, inv.id);
  if (round2(inv.total - creditedTotal) < paid) throw new UserError(`${money(paid)} is paid on ${inv.number}, more than the ${money(round2(inv.total - creditedTotal))} it would still be worth. Take the payment off it first, then edit the note.`);
  await tx.update(n).set({ issueDate: d.date, eventDate: d.eventDate ?? d.date, reason: d.reason, subtotal: f.subtotal, vatAmount: f.vat, total: f.total }).where(eq(n.id, cn.id));
  const was = await tx.delete(cItems).where(eq(cItems.creditNoteId, cn.id)).returning();
  const saved = await tx.insert(cItems).values(f.lines.map((l, position) => ({ organizationId: orgId, creditNoteId: cn.id, invoiceItemId: l.item.id, position, description: l.item.description, qty: l.w.qty, unitPrice: round2(l.w.unitPrice), lineKind: l.item.lineKind, taxCode: l.item.taxCode, itemId: l.item.itemId, qtyBack: was.find((w) => w.invoiceItemId === l.item.id)?.qtyBack ?? null, serials: was.find((w) => w.invoiceItemId === l.item.id)?.serials ?? [] }))).returning({ id: cItems.id, lineId: cItems.invoiceItemId });
  await keepNoteMoves(tx, orgId, "credit_note", cn.id, was.map((w) => ({ id: w.id, lineId: w.invoiceItemId })), saved);
  await tx.update(schema.invoices).set({ creditedNet: round2(inv.creditedNet - cn.subtotal + f.subtotal), creditedTotal }).where(eq(schema.invoices.id, inv.id));
  await reverseDocument(tx, orgId, "credit_note", cn.id, why, userId, { edit: true });
  await postCreditNoteDoc(tx, orgId, cn.id, userId);
  const t = schema.tasks;
  const covered = round2(inv.total - creditedTotal) <= paid;
  await tx
    .update(t)
    .set(covered ? { status: "done", doneAt: new Date() } : { status: "open", doneAt: null })
    .where(and(eq(t.status, covered ? "open" : "done"), eq(t.title, collectTitle(inv.number))));
  return { subtotal: f.subtotal, vat: f.vat, total: f.total };
}

/** Corrects a saved debit note in place, like rewriteCreditNote; its entry sits under the bill (purpose debit:<id>). */
export async function rewriteDebitNote(tx: Tx, orgId: number, userId: number, b: Bill, dn: typeof schema.debitNotes.$inferSelect, d: NoteEditInput, why: string) {
  const items = (await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id)).orderBy(asc(schema.billItems.position), asc(schema.billItems.id))).map((i) => ({ ...i, net: lineCost(i) }));
  const n = schema.debitNotes;
  const cItems = schema.debitNoteItems;
  const otherVat = (await tx.select({ vat: n.vatAmount }).from(n).where(and(eq(n.billId, b.id), sql`${n.id} <> ${dn.id}`))).reduce((s, e) => s + e.vat, 0);
  const others = (await tx.select({ itemId: cItems.billItemId, qty: cItems.qty, unitCost: cItems.unitCost, code: cItems.taxCode }).from(cItems).innerJoin(n, eq(n.id, cItems.debitNoteId)).where(and(eq(n.billId, b.id), sql`${n.id} <> ${dn.id}`))).map((c) => ({ ...c, net: lineCost(c) }));
  const f = noteFigures(items, others, otherVat, b.vatAmount, d.lines, (w) => lineCost({ qty: w.qty, unitCost: w.unitPrice }));
  const creditedTotal = round2(b.creditedTotal - dn.total + f.total);
  const a = schema.supplierPaymentAllocations;
  const paid = fromMinor(sumMinor((await tx.select({ amount: a.amount }).from(a).where(and(eq(a.billId, b.id), isNull(a.voidedAt)))).map((r) => toMinor(r.amount))));
  if (round2(b.total - creditedTotal) < paid) throw new UserError(`${money(paid)} is paid on ${b.number}, more than the ${money(round2(b.total - creditedTotal))} it would still be worth. Take the payment off it first, then edit the note.`);
  await tx.update(n).set({ issueDate: d.date, reason: d.reason, supplierRef: d.supplierRef ?? dn.supplierRef, subtotal: f.subtotal, vatAmount: f.vat, total: f.total }).where(eq(n.id, dn.id));
  const was = await tx.delete(cItems).where(eq(cItems.debitNoteId, dn.id)).returning();
  const saved = await tx.insert(cItems).values(f.lines.map((l, position) => ({ organizationId: orgId, debitNoteId: dn.id, billItemId: l.item.id, position, description: l.item.description, qty: l.w.qty, unitCost: round2(l.w.unitPrice), taxCode: l.item.taxCode, itemId: l.item.itemId, serials: was.find((w) => w.billItemId === l.item.id)?.serials ?? [] }))).returning({ id: cItems.id, lineId: cItems.billItemId });
  await keepNoteMoves(tx, orgId, "debit_note", dn.id, was.map((w) => ({ id: w.id, lineId: w.billItemId })), saved);
  await tx.update(schema.bills).set({ creditedNet: round2(b.creditedNet - dn.subtotal + f.subtotal), creditedTotal }).where(eq(schema.bills.id, b.id));
  const live = await liveEntry(tx, orgId, "bill", b.id, `debit:${dn.id}`);
  if (live && !live.reversedBy) await reverseEntry(tx, { orgId, entryId: live.id, reason: why, createdBy: userId, edit: true });
  await postDebitNoteDoc(tx, orgId, dn.id, userId);
  return { subtotal: f.subtotal, vat: f.vat, total: f.total };
}
