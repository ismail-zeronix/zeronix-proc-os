import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { pickPaymentAccount } from "@/lib/ledger/documents";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { dayString } from "@/lib/validation";

/** What is written on a cheque, sent with a payment made by one. */
export const chequeSchema = z.object({
  number: z.string().trim().min(1, "Enter the cheque number").max(30),
  bank: z.string().trim().max(80).default(""),
  dueOn: dayString("Enter the date on the cheque"),
});
export type ChequeInput = z.input<typeof chequeSchema>;
type Cheque = z.output<typeof chequeSchema>;

/** A payment by cheque needs the cheque, and no other payment has one. */
export function chequeOf(d: { method: string; cheque?: Cheque | null }): Cheque | null {
  if (d.method !== "cheque") return null;
  if (!d.cheque) throw new UserError("Enter the number and the date of the cheque.");
  return d.cheque;
}

/** How a cheque is named on the receipt, the voucher and the lists. */
export const chequeReference = (c: Cheque) => [`No. ${c.number}`, c.bank, `dated ${longDay(c.dueOn)}`].filter(Boolean).join(", ");

/** The same cheque twice would be deposited twice. A returned or cancelled one may come again. */
async function assertNewCheque(tx: Tx, orgId: number, direction: "in" | "out", c: Cheque, bankAccountId: number | null): Promise<void> {
  const q = schema.cheques;
  const [same] = await tx
    .select({ status: q.status, received: schema.payments.number, paid: schema.supplierPayments.number })
    .from(q)
    .leftJoin(schema.payments, eq(schema.payments.id, q.paymentId))
    .leftJoin(schema.supplierPayments, eq(schema.supplierPayments.id, q.supplierPaymentId))
    .where(and(eq(q.organizationId, orgId), eq(q.direction, direction), eq(q.number, c.number), direction === "in" ? eq(q.bank, c.bank) : eq(q.bankAccountId, bankAccountId as number), eq(q.status, "held")))
    .limit(1);
  if (same) throw new UserError(`Cheque ${c.number} is already entered on ${same.received ?? same.paid}.`);
}

/** The account a cheque we give is drawn on: one of our bank accounts. A customer's cheque has none until it is deposited. */
export async function drawnOn(tx: Tx, orgId: number, bankAccountId: number | null | undefined): Promise<number> {
  return pickPaymentAccount(tx, orgId, bankAccountId, "cheque");
}

export async function saveCheque(
  tx: Tx,
  orgId: number,
  userId: number,
  c: Cheque,
  of: { amount: number } & ({ direction: "in"; paymentId: number } | { direction: "out"; supplierPaymentId: number; bankAccountId: number }),
): Promise<void> {
  const bankAccountId = of.direction === "out" ? of.bankAccountId : null;
  await assertNewCheque(tx, orgId, of.direction, c, bankAccountId);
  await tx.insert(schema.cheques).values({
    direction: of.direction,
    paymentId: of.direction === "in" ? of.paymentId : null,
    supplierPaymentId: of.direction === "out" ? of.supplierPaymentId : null,
    number: c.number,
    bank: c.bank,
    dueOn: c.dueOn,
    amount: of.amount,
    bankAccountId,
    createdBy: userId,
  });
}

/** Before a payment is voided: its cheque goes with it, unless the bank already has it. */
export async function cancelChequeOf(tx: Tx, of: { paymentId: number } | { supplierPaymentId: number }): Promise<void> {
  const q = schema.cheques;
  const [c] = await tx
    .select({ id: q.id, number: q.number, direction: q.direction, status: q.status })
    .from(q)
    .where("paymentId" in of ? eq(q.paymentId, of.paymentId) : eq(q.supplierPaymentId, of.supplierPaymentId))
    .for("update");
  if (!c) return;
  if (c.status === "cleared") throw new UserError(`Cheque ${c.number} was ${c.direction === "in" ? "deposited" : "paid by the bank"}. If the bank returned it, mark it as returned in Accounting › Cheques; if that was a mistake, take it back there first.`);
  await tx.update(q).set({ status: "cancelled" }).where(eq(q.id, c.id));
}
