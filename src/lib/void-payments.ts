import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { schema } from "@/db";
import { assertInLedgerPeriod, reversePayment, reverseSupplierPayment } from "@/lib/ledger/documents";
import { money } from "@/lib/money";
import { orgBook } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * Taking back a payment: entered by mistake (undone on its own day) or a cheque the bank returned (undone on the day it
 * came back, `on`). Kept and crossed out either way; what it paid is owed again.
 */
export interface VoidWhy {
  why: string;
  userId: number;
  on?: string;
}

const latest = (days: readonly string[]) => days.reduce((a, b) => (a > b ? a : b), "");

export async function voidReceipt(tx: Tx, orgId: number, paymentId: number, { why, userId, on }: VoidWhy) {
  const book = await orgBook(orgId);
  const a = schema.paymentAllocations;
  const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId)).for("update");
  if (!p) throw new UserError("That payment no longer exists.");
  if (p.voidedAt) throw new UserError("This payment is already voided.");
  await assertInLedgerPeriod(tx, orgId, p.paidOn);
  const live = await tx
    .select({ amount: a.amount, invoiceId: a.invoiceId, appliedOn: a.appliedOn, number: schema.invoices.number, dealId: schema.invoices.dealId, orderId: schema.invoices.orderId, companyId: schema.invoices.companyId })
    .from(a)
    .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
    .where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
  if (on && on < latest(live.map((x) => x.appliedOn))) throw new UserError(`Part of ${p.number} was set against an invoice on ${longDay(latest(live.map((x) => x.appliedOn)))}: it cannot come back before that day.`);
  // the same moment on both, so the receipt can still show what it had paid
  const now = new Date();
  const [refund] = await tx.select({ number: schema.advanceRefunds.number }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.paymentId, paymentId), isNull(schema.advanceRefunds.voidedAt))).limit(1);
  if (refund) throw new UserError(`Part of this payment was refunded (${refund.number}). Void that refund first.`);
  await tx.update(schema.payments).set({ voidedAt: now, voidReason: why }).where(eq(schema.payments.id, paymentId));
  await tx.update(a).set({ voidedAt: now }).where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
  await reversePayment(tx, orgId, paymentId, `payment ${p.number} voided: ${why}`, userId, on);
  for (const x of live) {
    await tx.insert(schema.activities).values({ type: "note", body: `Payment ${p.number} (${money(x.amount, book)}) on invoice ${x.number} voided: ${why}`, dealId: x.dealId, companyId: x.companyId, userId });
  }
  if (!live.length) await tx.insert(schema.activities).values({ type: "note", body: `Advance ${p.number} (${money(p.amount, book)}) voided: ${why}`, companyId: p.companyId, userId });
  return { payment: p, live, book };
}

export async function voidVoucher(tx: Tx, orgId: number, paymentId: number, { why, userId, on }: VoidWhy) {
  const a = schema.supplierPaymentAllocations;
  const [p] = await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, paymentId)).for("update");
  if (!p) throw new UserError("That payment no longer exists.");
  if (p.voidedAt) throw new UserError("This payment is already voided.");
  await assertInLedgerPeriod(tx, orgId, p.paidOn);
  const docs = await tx
    .select({ billId: a.billId, amount: a.amount, appliedOn: sql<string>`${a.appliedOn}::text`, voidedAt: a.voidedAt, kind: schema.bills.kind, status: schema.bills.status })
    .from(a)
    .innerJoin(schema.bills, eq(schema.bills.id, a.billId))
    .where(eq(a.paymentId, paymentId));
  if (docs.some((d) => d.kind === "expense" && d.status !== "void")) throw new UserError("This is an expense paid on the spot: void the expense itself instead.");
  const last = latest(docs.filter((d) => !d.voidedAt).map((d) => d.appliedOn));
  if (on && on < last) throw new UserError(`Part of ${p.number} was set against a bill on ${longDay(last)}: it cannot come back before that day.`);
  const now = new Date();
  const [refund] = await tx.select({ number: schema.advanceRefunds.number }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.supplierPaymentId, paymentId), isNull(schema.advanceRefunds.voidedAt))).limit(1);
  if (refund) throw new UserError(`Part of this payment was refunded (${refund.number}). Void that refund first.`);
  await tx.update(schema.supplierPayments).set({ voidedAt: now, voidReason: why }).where(eq(schema.supplierPayments.id, paymentId));
  await tx.update(a).set({ voidedAt: now }).where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
  await reverseSupplierPayment(tx, orgId, paymentId, `payment ${p.number} voided: ${why}`, userId, on);
  return { payment: p, docs, book: await orgBook(orgId) };
}
