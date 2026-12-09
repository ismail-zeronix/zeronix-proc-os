"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { dayString, toFils, toQty2 } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertFinance, requireAdmin } from "@/lib/auth/session";
import { assertEditableDates, notifyDecided, recordRevision } from "@/lib/doc-edit";
import { dubaiToday } from "@/lib/dates";
import { assertInLedgerPeriod, paymentAccount, pickPaymentAccount, postRefundDoc, reverseDocument } from "@/lib/ledger/documents";
import { nextSeq } from "@/lib/doc-numbers";
import { yearNumber } from "@/lib/invoicing";
import { fromMinor, toMinor } from "@/lib/money";
import { rewriteCreditNote, rewriteDebitNote, writeCreditNote, writeDebitNote } from "@/lib/ledger/notes";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { longDay, money, round2 } from "@/lib/quotation";
import { parseInput, UserError } from "@/lib/user-error";

const line = z.object({
  itemId: z.number().int().positive(),
  qty: z.number().min(0).max(1e7).transform(toQty2),
  unitPrice: z.number().min(0).max(1e10).transform(toFils),
  /** Stock items: units coming back (credit note) and their serial numbers. */
  qtyBack: z.number().min(0).max(1e7).transform(toQty2).nullable().optional(),
  serials: z.array(z.string().trim().min(1).max(80)).max(1000).optional(),
});

const creditSchema = z.object({
  issueDate: dayString("Pick a valid date"),
  /** The day the goods came back or the price was agreed. */
  eventDate: dayString("Pick a valid date").optional(),
  reason: z.string().trim().min(3, "Say why the credit note is issued").max(300),
  goodsBack: z.boolean().default(false),
  goodsCost: z.number().min(0).max(1e10).nullable().optional(),
  lines: z.array(line).min(1, "Pick at least one line").max(300),
});
export type CreditNoteInput = z.input<typeof creditSchema>;

/** A credit note for part of an invoice: chosen lines, a quantity or a lower price. Cancelling a whole invoice has its own button. */
export async function createCreditNote(invoiceId: number, input: CreditNoteInput) {
  const me = await assertFinance();
  const d = parseInput(creditSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The credit note date cannot be in the future.");
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).for("update");
    if (!inv) throw new UserError("That invoice no longer exists.");
    if (inv.status === "cancelled") throw new UserError("This invoice is already cancelled.");
    if (inv.kind === "opening") throw new UserError("This is an opening balance from Zoho: the tax invoice and its credit note belong there.");
    if (d.issueDate < inv.issueDate) throw new UserError("The credit note cannot be dated before the invoice.");
    if (d.eventDate && d.eventDate > d.issueDate) throw new UserError("The return date cannot be after the credit note's date.");
    if (d.eventDate && d.eventDate < inv.issueDate) throw new UserError("The return date cannot be before the invoice.");
    await assertInLedgerPeriod(tx, orgId, d.issueDate);
    const note = await writeCreditNote(tx, orgId, me.id, inv, { date: d.issueDate, eventDate: d.eventDate, reason: d.reason, goodsBack: d.goodsBack, goodsCost: d.goodsBack ? (d.goodsCost ?? 0) : null, lines: d.lines });
    await tx.insert(schema.activities).values({ type: "system", body: `Credit note ${note.number} on invoice ${inv.number}, ${money(note.total)}: ${d.reason}`, dealId: inv.dealId, companyId: inv.companyId, userId: me.id });
    await audit(tx, { userId: me.id, action: "credit_note.create", entity: "invoice", entityId: inv.id, summary: `${note.number} on ${inv.number}, ${money(note.total)}: ${d.reason}`, after: { number: note.number, subtotal: note.subtotal, vat: note.vat, total: note.total, toAdvance: note.toAdvance } });
    return { ...note, dealId: inv.dealId, orderId: inv.orderId, companyId: inv.companyId };
  });
  revalidatePath("/accounts", "layout");
  revalidatePath(`/accounts/invoices/${invoiceId}`);
  revalidatePath(`/accounts/customers/${r.companyId}`);
  if (r.orderId) revalidatePath(`/sales/orders/${r.orderId}`);
  if (r.dealId) revalidatePath(`/crm/deals/${r.dealId}`);
  revalidatePath("/tasks");
  return { number: r.number, total: r.total, toAdvance: r.toAdvance, cleared: r.cleared };
}

const debitSchema = z.object({
  issueDate: dayString("Pick a valid date"),
  reason: z.string().trim().min(3, "Say why the debit note is issued").max(300),
  supplierRef: z.string().trim().max(60).default(""),
  /** Stock items on it go back to the supplier (they leave stock); false: only the price came down. */
  goodsBack: z.boolean().default(false),
  lines: z.array(line).min(1, "Pick at least one line").max(200),
});
export type DebitNoteInput = z.input<typeof debitSchema>;

/** Goods sent back to a supplier, or a price they reduced: takes the cost and the VAT we reclaim off a bill. */
export async function createDebitNote(billId: number, input: DebitNoteInput) {
  const me = await assertFinance();
  const d = parseInput(debitSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The debit note date cannot be in the future.");
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId)).for("update");
    if (!b) throw new UserError("That bill no longer exists.");
    if (b.status === "void") throw new UserError("This bill was voided.");
    if (b.kind === "expense") throw new UserError("This is an expense paid on the spot. Void it and enter the corrected amount.");
    if (b.kind === "opening") throw new UserError("This is an opening balance from Zoho: its debit note belongs there.");
    if (d.issueDate < b.billDate) throw new UserError("The debit note cannot be dated before the bill.");
    await assertInLedgerPeriod(tx, orgId, d.issueDate);
    const note = await writeDebitNote(tx, orgId, me.id, b, { date: d.issueDate, reason: d.reason, supplierRef: d.supplierRef, goodsBack: d.goodsBack, lines: d.lines });
    await audit(tx, { userId: me.id, action: "debit_note.create", entity: "bill", entityId: b.id, summary: `${note.number} on ${b.number}, ${money(note.total)}: ${d.reason}`, after: { number: note.number, subtotal: note.subtotal, vat: note.vat, total: note.total, toAdvance: note.toAdvance } });
    return { ...note, supplierId: b.supplierId };
  });
  revalidatePath("/accounts", "layout");
  revalidatePath(`/accounts/bills/${billId}`);
  if (r.supplierId) revalidatePath(`/accounts/suppliers/${r.supplierId}`);
  return { id: r.id, number: r.number, total: r.total, toAdvance: r.toAdvance };
}

const refundSchema = z.object({
  party: z.enum(["customer", "supplier"]),
  /** The receipt or voucher holding the advance. */
  paymentId: z.number().int().positive(),
  amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils),
  refundedOn: dayString("Pick a valid date"),
  method: z.enum(["cash", "bank"]),
  bankAccountId: z.number().int().positive().nullable().optional(),
  reference: z.string().trim().max(120).default(""),
  reason: z.string().trim().min(3, "Say why it is refunded").max(300),
});
export type RefundInput = z.input<typeof refundSchema>;

/** Hands an advance back: to a customer, or received back from a supplier. It can only be what is left of that advance. */
export async function refundAdvance(input: RefundInput) {
  const me = await assertFinance();
  const d = parseInput(refundSchema, input);
  if (d.refundedOn > dubaiToday()) throw new UserError("The refund date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the refund can be found on the statement.");
  const amount = round2(d.amount);
  const orgId = await currentOrgId();
  const customer = d.party === "customer";
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const refunds = schema.advanceRefunds;
    const [p] = customer
      ? await tx.select({ id: schema.payments.id, number: schema.payments.number, amount: schema.payments.amount, paidOn: schema.payments.paidOn, voidedAt: schema.payments.voidedAt, partyId: schema.payments.companyId }).from(schema.payments).where(eq(schema.payments.id, d.paymentId)).for("update")
      : await tx.select({ id: schema.supplierPayments.id, number: schema.supplierPayments.number, amount: schema.supplierPayments.amount, paidOn: schema.supplierPayments.paidOn, voidedAt: schema.supplierPayments.voidedAt, partyId: schema.supplierPayments.supplierId }).from(schema.supplierPayments).where(eq(schema.supplierPayments.id, d.paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided.");
    if (d.refundedOn < p.paidOn) throw new UserError("The refund cannot be dated before the payment.");
    await assertInLedgerPeriod(tx, orgId, d.refundedOn);
    const [{ used }] = customer
      ? await tx.select({ used: sql<number>`coalesce(sum(${schema.paymentAllocations.amount}), 0)::float` }).from(schema.paymentAllocations).where(and(eq(schema.paymentAllocations.paymentId, p.id), isNull(schema.paymentAllocations.voidedAt)))
      : await tx.select({ used: sql<number>`coalesce(sum(${schema.supplierPaymentAllocations.amount}), 0)::float` }).from(schema.supplierPaymentAllocations).where(and(eq(schema.supplierPaymentAllocations.paymentId, p.id), isNull(schema.supplierPaymentAllocations.voidedAt)));
    const [{ done }] = await tx.select({ done: sql<number>`coalesce(sum(${refunds.amount}), 0)::float` }).from(refunds).where(and(customer ? eq(refunds.paymentId, p.id) : eq(refunds.supplierPaymentId, p.id), isNull(refunds.voidedAt)));
    const left = fromMinor(toMinor(p.amount) - toMinor(used) - toMinor(done));
    if (toMinor(amount) > toMinor(left)) throw new UserError(`Only ${money(left)} of ${p.number} is left to refund.`);
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    await paymentAccount(tx, orgId, bankAccountId, d.method);
    const year = Number(d.refundedOn.slice(0, 4));
    const seq = await nextSeq(tx, "refund", refunds, refunds.year, refunds.seq, year);
    const number = yearNumber("ZRF", year, seq);
    const [row] = await tx
      .insert(refunds)
      .values({ organizationId: orgId, year, seq, number, party: d.party, paymentId: customer ? p.id : null, supplierPaymentId: customer ? null : p.id, refundedOn: d.refundedOn, amount, method: d.method, bankAccountId, reference: d.reference, reason: d.reason, createdBy: me.id })
      .returning({ id: refunds.id });
    await postRefundDoc(tx, orgId, row.id, me.id);
    await audit(tx, { userId: me.id, action: "refund.create", entity: "advance_refund", entityId: row.id, summary: `${number}: ${money(amount)} of ${p.number} refunded: ${d.reason}`, after: { number, party: d.party, paymentId: p.id, amount, refundedOn: d.refundedOn, method: d.method } });
    return { id: row.id, number, partyId: p.partyId };
  });
  revalidatePath("/accounts", "layout");
  if (r.partyId) revalidatePath(customer ? `/accounts/customers/${r.partyId}` : `/accounts/suppliers/${r.partyId}`);
  return { id: r.id, number: r.number };
}

/** A refund entered by mistake: the money is an advance again. Kept, crossed out. */
export async function voidAdvanceRefund(refundId: number, reason: string) {
  const me = await assertFinance();
  const why = parseInput(z.string().trim().min(3, "Say why the refund is voided").max(300), reason);
  const orgId = await currentOrgId();
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const t = schema.advanceRefunds;
    const [r] = await tx.select().from(t).where(eq(t.id, refundId)).for("update");
    if (!r) throw new UserError("That refund no longer exists.");
    if (r.voidedAt) throw new UserError("This refund is already voided.");
    await assertInLedgerPeriod(tx, orgId, r.refundedOn);
    await tx.update(t).set({ voidedAt: new Date(), voidReason: why }).where(eq(t.id, refundId));
    await reverseDocument(tx, orgId, "advance_refund", refundId, `refund ${r.number} voided: ${why}`, me.id);
    await audit(tx, { userId: me.id, action: "refund.void", entity: "advance_refund", entityId: refundId, summary: `${r.number} (${money(r.amount)}) voided, on ${longDay(r.refundedOn)}: ${why}`, before: { amount: r.amount }, after: { voided: true, reason: why } });
  });
  revalidatePath("/accounts", "layout");
}

/* ---------- edits by an admin (lib/doc-edit.ts): same number, reversed as an edit and posted again ---------- */

const noteEditSchema = z.object({
  issueDate: dayString("Pick a valid date"),
  eventDate: dayString("Pick a valid date").optional(),
  noteReason: z.string().trim().min(3, "Say why the note is issued").max(300),
  supplierRef: z.string().trim().max(60).optional(),
  lines: z.array(line.pick({ itemId: true, qty: true, unitPrice: true })).min(1, "Keep at least one line").max(300),
  /** Why the admin changes it (or the change request it carries out). */
  reason: z.string().trim().min(3, "Say why it is changed").max(300),
  requestId: z.number().int().positive().nullable().optional(),
});
export type NoteEditInput = z.input<typeof noteEditSchema>;

const noteLineText = (l: { description: string; qty: number; price: number; taxCode: string }) => `${l.description} · ${l.qty} × ${money(l.price)} · ${l.taxCode}`;

/**
 * A note may be corrected while it is the newest on its document and both days are open. Once goods came back with it, only
 * its prices, reason and reference change: the date and the units stay, so stock stays as it is.
 */
async function noteGuards(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], orgId: number, p: { type: "credit_note" | "debit_note"; id: number; number: string; sameGoods: boolean; newer: boolean; days: string[] }) {
  if (!p.sameGoods) throw new UserError(`Goods came back on ${p.number}: its date and quantities stay as they are (prices and the reason can change). Issue another note instead.`);
  if (p.newer) throw new UserError(`A later note was issued after ${p.number}. Only the newest note on a document can be edited.`);
  await assertEditableDates(tx, orgId, p.days);
}

/** The edit keeps the units of every line (the same lines, the same quantities). */
const sameUnits = (was: readonly { lineId: number | null; qty: number }[], now: readonly { itemId: number; qty: number }[]) => was.length === now.length && was.every((w) => now.some((n) => n.itemId === w.lineId && n.qty === w.qty));

/** An admin corrects a saved credit note: its date, reason and how much each line gives back. */
export async function updateCreditNote(noteId: number, input: NoteEditInput) {
  const me = await requireAdmin();
  const d = parseInput(noteEditSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The credit note date cannot be in the future.");
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const n = schema.creditNotes;
    const [cn] = await tx.select().from(n).where(eq(n.id, noteId)).for("update");
    if (!cn) throw new UserError("That credit note no longer exists.");
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, cn.invoiceId)).for("update");
    if (!inv || inv.status === "cancelled") throw new UserError("Its invoice is cancelled: the note that cancelled it stays as it is.");
    if (d.issueDate < inv.issueDate) throw new UserError("The credit note cannot be dated before the invoice.");
    if (d.eventDate && (d.eventDate > d.issueDate || d.eventDate < inv.issueDate)) throw new UserError("The return date must fall between the invoice and the credit note.");
    const [newer] = await tx.select({ id: n.id }).from(n).where(and(eq(n.invoiceId, inv.id), sql`${n.id} > ${cn.id}`)).limit(1);
    const was = await tx.select({ lineId: schema.creditNoteItems.invoiceItemId, qty: schema.creditNoteItems.qty }).from(schema.creditNoteItems).where(eq(schema.creditNoteItems.creditNoteId, cn.id));
    // with no typed cost (goodsCost empty) posting it again would also take back a bill's cost that came in later
    await noteGuards(tx, orgId, { type: "credit_note", id: cn.id, number: cn.number, sameGoods: !cn.goodsBack || (cn.goodsCost != null && d.issueDate === cn.issueDate && sameUnits(was, d.lines)), newer: !!newer, days: [cn.issueDate, d.issueDate] });
    const snap = async () => {
      const [x] = await tx.select().from(n).where(eq(n.id, cn.id));
      const lines = await tx.select().from(schema.creditNoteItems).where(eq(schema.creditNoteItems.creditNoteId, cn.id)).orderBy(schema.creditNoteItems.position);
      return { issueDate: x.issueDate, reason: x.reason, lines: lines.map((l) => noteLineText({ ...l, price: l.unitPrice })), subtotal: x.subtotal, vatAmount: x.vatAmount, total: x.total };
    };
    const before = await snap();
    const why = `credit note ${cn.number} edited: ${d.reason}`;
    const out = await rewriteCreditNote(tx, orgId, me.id, inv, cn, { date: d.issueDate, eventDate: d.eventDate, reason: d.noteReason, lines: d.lines }, why);
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "credit_note", docId: cn.id, docNumber: cn.number, reason: d.reason, before, after: await snap(), requestId: d.requestId });
    return { cn, inv, out, done };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: "credit_note", docId: noteId, docNumber: r.cn.number, approved: true, actorId: me.id });
  revalidatePath("/accounts", "layout");
  revalidatePath(`/accounts/invoices/${r.inv.id}`);
  revalidatePath(`/accounts/customers/${r.inv.companyId}`);
  revalidatePath("/tasks");
  return { number: r.cn.number, total: r.out.total };
}

/** An admin corrects a saved debit note: its date, reason, the supplier's reference and how much each line takes back. */
export async function updateDebitNote(noteId: number, input: NoteEditInput) {
  const me = await requireAdmin();
  const d = parseInput(noteEditSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The debit note date cannot be in the future.");
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const n = schema.debitNotes;
    const [dn] = await tx.select().from(n).where(eq(n.id, noteId)).for("update");
    if (!dn) throw new UserError("That debit note no longer exists.");
    const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, dn.billId)).for("update");
    if (!b || b.status === "void") throw new UserError("Its bill was voided.");
    if (d.issueDate < b.billDate) throw new UserError("The debit note cannot be dated before the bill.");
    const [newer] = await tx.select({ id: n.id }).from(n).where(and(eq(n.billId, b.id), sql`${n.id} > ${dn.id}`)).limit(1);
    const was = await tx.select({ lineId: schema.debitNoteItems.billItemId, qty: schema.debitNoteItems.qty }).from(schema.debitNoteItems).where(eq(schema.debitNoteItems.debitNoteId, dn.id));
    await noteGuards(tx, orgId, { type: "debit_note", id: dn.id, number: dn.number, sameGoods: !dn.goodsBack || (d.issueDate === dn.issueDate && sameUnits(was, d.lines)), newer: !!newer, days: [dn.issueDate, d.issueDate] });
    const snap = async () => {
      const [x] = await tx.select().from(n).where(eq(n.id, dn.id));
      const lines = await tx.select().from(schema.debitNoteItems).where(eq(schema.debitNoteItems.debitNoteId, dn.id)).orderBy(schema.debitNoteItems.position);
      return { issueDate: x.issueDate, reason: x.reason, supplierRef: x.supplierRef, lines: lines.map((l) => noteLineText({ ...l, price: l.unitCost })), subtotal: x.subtotal, vatAmount: x.vatAmount, total: x.total };
    };
    const before = await snap();
    const why = `debit note ${dn.number} edited: ${d.reason}`;
    const out = await rewriteDebitNote(tx, orgId, me.id, b, dn, { date: d.issueDate, reason: d.noteReason, supplierRef: d.supplierRef, lines: d.lines }, why);
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "debit_note", docId: dn.id, docNumber: dn.number, reason: d.reason, before, after: await snap(), requestId: d.requestId });
    return { dn, b, out, done };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: "debit_note", docId: noteId, docNumber: r.dn.number, approved: true, actorId: me.id });
  revalidatePath("/accounts", "layout");
  revalidatePath(`/accounts/bills/${r.b.id}`);
  if (r.b.supplierId) revalidatePath(`/accounts/suppliers/${r.b.supplierId}`);
  return { number: r.dn.number, total: r.out.total };
}
