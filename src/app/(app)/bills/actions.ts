"use server";

import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { sellerSnapshot } from "@/lib/seller";
import { dayString, toAmount } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertCan, assertSees } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { checkPaymentAmount, dueDateFor } from "@/lib/invoicing";
import { billState, categoryLabel, roundUnitCost } from "@/lib/purchases";
import { billSchema, expenseSchema, priceBill, priceExpense, saleLink, type BillInput, type ExpenseInput } from "@/lib/bill-input";
import { assertBillsOrder } from "@/lib/purchase-orders-data";
import { openBills, supplierAdvances } from "@/lib/purchases-data";
import { fromMilli, sumMinor, toMilli, exact, money } from "@/lib/money";

import { assertInLedgerPeriod, assertOpeningDate, assertOpeningOpen, pickPaymentAccount, postBillDoc, postSupplierAllocationDoc, postSupplierAllocationRemoved, postSupplierPaymentDoc, reverseDocument, reverseSupplierPayment } from "@/lib/ledger/documents";
import { currentOrgId, setTxOrg, companyBook } from "@/lib/org";
import { spendDraft } from "@/lib/drafts";
import { lineUnit, type LineUnit } from "@/lib/item-units";
import { assertUnits, lineItems } from "@/lib/items-check";
import { voidBillStock } from "@/lib/ledger/stock-docs";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";

const day = dayString("Pick a valid date");
const id = z.number().int().positive();

function refresh(ids: { billId?: number | null; supplierId?: number | null; orderId?: number | null; dealId?: number | null }) {
  revalidatePath("/", "layout");
  if (ids.billId) revalidatePath(`/bills/${ids.billId}`);
  if (ids.supplierId) revalidatePath(`/suppliers/${ids.supplierId}`);
  if (ids.orderId) revalidatePath(`/orders/${ids.orderId}`);
  if (ids.dealId) revalidatePath(`/crm/deals/${ids.dealId}`);
}

/** Next bill number and the bill row in one go, inside the transaction that saves it (no gaps, safe at the same moment). */
async function insertBill(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  v: Omit<typeof schema.bills.$inferInsert, "number">,
  lines: ({ description: string; qty: number; unitCost: number; taxCode: string; itemId?: number | null; serials?: string[]; poItemId?: number | null } & LineUnit)[],
  /** Units the lines may keep: those of the purchase order it comes from. */
  kept: Parameters<typeof assertUnits>[2] = [],
) {
  const number = await takeNumber(tx, "bill", v.billDate);
  const [b] = await tx.insert(schema.bills).values({ ...v, number }).returning({ id: schema.bills.id });
  await lineItems(tx, lines.map((l) => l.itemId), v.organizationId ?? undefined);
  await assertUnits(tx, lines, kept);
  await tx.insert(schema.billItems).values(lines.map((l, i) => ({ billId: b.id, position: i, description: l.description, qty: l.qty, ...lineUnit(l), unitCost: roundUnitCost(l.unitCost), taxCode: l.taxCode, itemId: l.itemId ?? null, serials: l.itemId ? (l.serials ?? []) : [], poItemId: l.poItemId ?? null })));
  return { id: b.id, number };
}

/**
 * Records a supplier's invoice to pay later (or, `opening`, one still unpaid from before the portal). Linked to a customer
 * order, its cost counts against that order's profit and shows on the deal timeline.
 */
export async function createBill(input: BillInput, draftId?: number | null) {
  const me = await assertCan("bills.make");
  const d = parseInput(billSchema, input);
  if (d.billDate > dubaiToday()) throw new UserError("The bill date cannot be in the future.");
  if (d.kind === "bill" && !d.supplierRef) throw new UserError("Enter the supplier's invoice number, so the same bill is never entered twice.");
  const [supplier] = await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, d.supplierId));
  if (!supplier) throw new UserError("That supplier no longer exists.");
  if (d.supplierRef) {
    const [dup] = await db
      .select({ number: schema.bills.number })
      .from(schema.bills)
      .where(and(eq(schema.bills.supplierId, d.supplierId), eq(schema.bills.supplierRef, d.supplierRef), ne(schema.bills.status, "void")));
    if (dup) throw new UserError(`${supplier.name} invoice ${d.supplierRef} is already entered as ${dup.number}.`);
  }
  const sale = await saleLink(d.orderId, d.invoiceId);
  const book = await companyBook();
  const { registered, lines: coded, t, notes } = priceBill(d, book);
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await spendDraft(tx, me.id, "bill", draftId);
    if (d.kind === "opening") {
      await assertOpeningDate(tx, orgId, d.billDate);
      await assertOpeningOpen(tx, orgId);
    } else await assertInLedgerPeriod(tx, orgId, d.billDate);
    const po = d.purchaseOrderId && d.kind === "bill" ? { id: d.purchaseOrderId, ...(await assertBillsOrder(tx, d.purchaseOrderId, d.supplierId, d.lines)) } : null;
    const b = await insertBill(
      tx,
      {
        kind: d.kind,
        supplierId: d.supplierId,
        supplierRef: d.supplierRef,
        billDate: d.billDate,
        termsDays: d.termsDays,
        dueDate: dueDateFor(d.billDate, d.termsDays),
        category: d.category,
        orderId: sale?.orderId ?? null,
        invoiceId: sale?.invoiceId ?? null,
        dealId: sale?.dealId ?? null,
        purchaseOrderId: po?.id ?? null,
        vatPct: t.vatPct,
        subtotal: t.subtotal,
        vatAmount: t.vat,
        total: t.total,
        notes,
        createdBy: me.id,
      },
      po ? coded : coded.map((l) => ({ ...l, poItemId: null })),
      po?.lines,
    );
    if (sale) {
      await tx.insert(schema.activities).values({
        type: "note",
        body: `Supplier bill ${b.number} from ${supplier.name}${d.supplierRef ? ` (${d.supplierRef})` : ""} for ${sale.label}: ${money(t.subtotal, book)}${registered ? " before VAT" : ""}.`,
        dealId: sale.dealId,
        companyId: sale.companyId,
        userId: me.id,
      });
    }
    await postBillDoc(tx, orgId, b.id, me.id);
    await audit(tx, {
      userId: me.id,
      action: d.kind === "opening" ? "bill.opening" : "bill.create",
      entity: "bill",
      entityId: b.id,
      summary: `${b.number} from ${supplier.name}${d.supplierRef ? ` (${d.supplierRef})` : ""}${po ? `, from ${po.number}` : ""}: ${money(t.total, await companyBook())}`,
      after: { number: b.number, kind: d.kind, supplierRef: d.supplierRef, billDate: d.billDate, category: d.category, orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, subtotal: t.subtotal, vatAmount: t.vat, selfAssessed: t.selfAssessed, total: t.total },
    });
    return b;
  });
  refresh({ billId: r.id, supplierId: d.supplierId, orderId: sale?.orderId, dealId: sale?.dealId });
  return r;
}

/** Money spent on the spot (rent, fuel, a visa fee...): the expense and its payment voucher are saved together. */
export async function createExpense(input: ExpenseInput) {
  const me = await assertCan("expenses.make");
  const d = parseInput(expenseSchema, input);
  if (d.paidOn > dubaiToday()) throw new UserError("The date cannot be in the future.");
  const book = await companyBook();
  const { lines, t } = priceExpense(d, book);
  const supplier = d.supplierId
    ? (await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, d.supplierId)))[0]
    : null;
  if (d.supplierId && !supplier) throw new UserError("That supplier no longer exists.");
  const sale = await saleLink(d.orderId, d.invoiceId);
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await assertInLedgerPeriod(tx, orgId, d.paidOn);
    const b = await insertBill(
      tx,
      {
        kind: "expense",
        supplierId: supplier?.id ?? null,
        paidTo: supplier ? "" : d.paidTo,
        billDate: d.paidOn,
        termsDays: 0,
        dueDate: d.paidOn,
        category: d.category,
        orderId: sale?.orderId ?? null,
        invoiceId: sale?.invoiceId ?? null,
        dealId: sale?.dealId ?? null,
        vatPct: t.vatPct,
        subtotal: t.subtotal,
        vatAmount: t.vat,
        total: t.total,
        notes: d.notes,
        createdBy: me.id,
      },
      lines,
    );
    const number = await takeNumber(tx, "payout", d.paidOn);
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const [voucher] = await tx
      .insert(schema.supplierPayments)
      .values({ sellerSnapshot: await sellerSnapshot(), number, supplierId: supplier?.id ?? null, paidTo: supplier ? "" : d.paidTo, paidOn: d.paidOn, amount: t.total, method: d.method, bankAccountId, reference: d.reference, createdBy: me.id })
      .returning({ id: schema.supplierPayments.id });
    await tx.insert(schema.supplierPaymentAllocations).values({ paymentId: voucher.id, billId: b.id, amount: t.total, appliedOn: d.paidOn, createdBy: me.id });
    await postBillDoc(tx, orgId, b.id, me.id);
    await audit(tx, {
      userId: me.id,
      action: "expense.create",
      entity: "bill",
      entityId: b.id,
      summary: `${b.number} paid ${money(t.total, await companyBook())} to ${supplier?.name ?? d.paidTo} (${categoryLabel(d.category)}), voucher ${number}`,
      after: { number: b.number, voucher: number, paidOn: d.paidOn, category: d.category, method: d.method, subtotal: t.subtotal, vatAmount: t.vat, selfAssessed: t.selfAssessed, total: t.total },
    });
    return { ...b, voucher: number };
  });
  refresh({ billId: r.id, supplierId: supplier?.id, orderId: sale?.orderId, dealId: sale?.dealId });
  return r;
}

const paySchema = z.object({
  paidOn: day,
  amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toAmount),
  method: z.enum(["cash", "bank"]),
  reference: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(500).default(""),
  bankAccountId: id.nullable().optional(),
});
export type SupplierPaymentInput = z.input<typeof paySchema>;

const voucherSchema = paySchema.extend({
  supplierId: id,
  /** What it pays. Whatever is left of the amount is an advance to the supplier. */
  allocations: z.array(z.object({ billId: id, amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toAmount) })).max(200),
});
export type VoucherInput = z.input<typeof voucherSchema>;

/** Money set against a bill so far (inside the transaction that holds its lock). */
async function allocatedToBill(tx: Tx, billId: number): Promise<number> {
  const a = schema.supplierPaymentAllocations;
  const [sum] = await tx.select({ paid: sql<number>`coalesce(sum(${a.amount}), 0)::float` }).from(a).where(and(eq(a.billId, billId), isNull(a.voidedAt)));
  return sum.paid;
}

/**
 * Saves money paid to a supplier and gives the voucher its number. It can pay one bill, several or none:
 * what is left is an advance, kept until it is applied to a bill.
 */
async function saveVoucher(me: { id: number }, d: z.infer<typeof voucherSchema>) {
  const today = dubaiToday();
  if (d.paidOn > today) throw new UserError("The payment date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const amount = exact(d.amount);
  const wanted = d.allocations.map((x) => ({ billId: x.billId, amount: exact(x.amount) }));
  if (new Set(wanted.map((x) => x.billId)).size !== wanted.length) throw new UserError("The same bill is listed twice.");
  const setAgainst = fromMilli(sumMinor(wanted.map((x) => toMilli(x.amount))));
  if (toMilli(setAgainst) > toMilli(amount)) throw new UserError(`The bills add up to ${money(setAgainst, await companyBook())}, more than the ${money(amount, await companyBook())} paid.`);
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [supplier] = await tx.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, d.supplierId));
    if (!supplier) throw new UserError("That supplier no longer exists.");
    // locked in id order, so two vouchers for the same bills cannot block each other
    const bills = wanted.length ? await tx.select().from(schema.bills).where(inArray(schema.bills.id, wanted.map((x) => x.billId))).orderBy(asc(schema.bills.id)).for("update") : [];
    const parts = [];
    for (const w of wanted) {
      const b = bills.find((x) => x.id === w.billId);
      if (!b) throw new UserError("That bill no longer exists.");
      if (b.supplierId !== d.supplierId) throw new UserError(`Bill ${b.number} belongs to another supplier.`);
      if (b.kind === "expense") throw new UserError(`${b.number} is an expense, already paid on the spot.`);
      if (b.status === "void") throw new UserError(wanted.length === 1 ? "This bill was voided." : `Bill ${b.number} was voided.`);
      if (d.paidOn < b.billDate) throw new UserError(wanted.length === 1 ? "The payment date cannot be before the bill date." : `The payment date cannot be before the date of bill ${b.number}.`);
      const paid = await allocatedToBill(tx, b.id);
      const problem = checkPaymentAmount(w.amount, billState(b, paid, today).balance, await companyBook());
      if (problem) throw new UserError((wanted.length === 1 ? problem : `${b.number}: ${problem}`).replace("still owed", "still to pay"));
      parts.push({ b, amount: w.amount, after: billState(b, paid + w.amount, today) });
    }
    await assertInLedgerPeriod(tx, orgId, d.paidOn);
    const number = await takeNumber(tx, "payout", d.paidOn);
    const [p] = await tx
      .insert(schema.supplierPayments)
      .values({
        sellerSnapshot: await sellerSnapshot(),
        number,
        supplierId: d.supplierId,
        paidOn: d.paidOn,
        amount,
        method: d.method,
        bankAccountId: await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method),
        reference: d.reference,
        notes: d.notes,
        createdBy: me.id,
      })
      .returning({ id: schema.supplierPayments.id });
    if (parts.length) await tx.insert(schema.supplierPaymentAllocations).values(parts.map((x) => ({ paymentId: p.id, billId: x.b.id, amount: x.amount, appliedOn: d.paidOn, createdBy: me.id })));
    await postSupplierPaymentDoc(tx, orgId, p.id, me.id);
    const advance = fromMilli(toMilli(amount) - toMilli(setAgainst));
    await audit(tx, {
      userId: me.id,
      action: "supplier_payment.record",
      entity: "supplier_payment",
      entityId: p.id,
      summary: `${number}: ${money(amount, await companyBook())} to ${supplier.name} by ${d.method}${parts.length ? `, for ${parts.map((x) => x.b.number).join(", ")}` : ""}${advance > 0 ? `, advance ${money(advance, await companyBook())}` : ""}`,
      after: { number, supplierId: d.supplierId, paidOn: d.paidOn, amount, advance, method: d.method, reference: d.reference, allocations: wanted },
    });
    return { id: p.id, number, advance, parts };
  });
  refresh({ supplierId: d.supplierId });
  for (const x of r.parts) refresh({ billId: x.b.id, orderId: x.b.orderId, dealId: x.b.dealId });
  return { id: r.id, number: r.number, advance: r.advance, supplierId: d.supplierId, fullyPaid: r.parts.length > 0 && r.parts.every((x) => x.after.key === "paid") };
}

/** Pays one bill, in full or in part (the bill page). */
export async function recordSupplierPayment(billId: number, input: SupplierPaymentInput) {
  const me = await assertCan("payouts.make");
  const d = parseInput(paySchema, input);
  const [b] = await db.select({ supplierId: schema.bills.supplierId, kind: schema.bills.kind }).from(schema.bills).where(eq(schema.bills.id, billId));
  if (!b) throw new UserError("That bill no longer exists.");
  if (!b.supplierId) throw new UserError("This has no supplier: it is an expense, already paid on the spot.");
  return saveVoucher(me, { ...d, supplierId: b.supplierId, allocations: [{ billId, amount: d.amount }] });
}

/** A new voucher: pick the supplier, tick the bills it pays and split the amount. What is left stays as an advance. */
export async function createVoucher(input: VoucherInput) {
  const me = await assertCan("payouts.make");
  return saveVoucher(me, parseInput(voucherSchema, input));
}

const applySchema = z.object({ paymentId: id, billId: id, amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toAmount), appliedOn: day });

/** Sets an advance (what is left of a voucher) against a bill of the same supplier, on the day it is applied. */
export async function applySupplierAdvance(input: z.input<typeof applySchema>) {
  const me = await assertCan("payouts.make");
  const d = parseInput(applySchema, input);
  const today = dubaiToday();
  if (d.appliedOn > today) throw new UserError("The date cannot be in the future.");
  const amount = exact(d.amount);
  const orgId = await currentOrgId();
  const a = schema.supplierPaymentAllocations;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, d.paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided.");
    const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, d.billId)).for("update");
    if (!b) throw new UserError("That bill no longer exists.");
    if (b.supplierId !== p.supplierId) throw new UserError(`Bill ${b.number} belongs to another supplier.`);
    if (b.kind === "expense") throw new UserError(`${b.number} is an expense, already paid on the spot.`);
    if (b.status === "void") throw new UserError(`Bill ${b.number} was voided.`);
    if (d.appliedOn < b.billDate || d.appliedOn < p.paidOn) throw new UserError("The date cannot be before the bill or the payment.");
    await assertInLedgerPeriod(tx, orgId, d.appliedOn);
    const [{ used }] = await tx.select({ used: sql<number>`coalesce(sum(${a.amount}), 0)::float` }).from(a).where(and(eq(a.paymentId, p.id), isNull(a.voidedAt)));
    const [{ refunded }] = await tx.select({ refunded: sql<number>`coalesce(sum(${schema.advanceRefunds.amount}), 0)::float` }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.supplierPaymentId, p.id), isNull(schema.advanceRefunds.voidedAt)));
    const left = fromMilli(toMilli(p.amount) - toMilli(used) - toMilli(refunded));
    if (toMilli(amount) > toMilli(left)) throw new UserError(`Only ${money(left, await companyBook())} of ${p.number} is left to apply.`);
    const problem = checkPaymentAmount(amount, billState(b, await allocatedToBill(tx, b.id), today).balance, await companyBook());
    if (problem) throw new UserError(problem.replace("still owed", "still to pay"));
    const [row] = await tx.insert(a).values({ paymentId: p.id, billId: b.id, amount, appliedOn: d.appliedOn, createdBy: me.id }).returning({ id: a.id });
    await postSupplierAllocationDoc(tx, orgId, row.id, me.id);
    await audit(tx, { userId: me.id, action: "supplier_payment.apply", entity: "supplier_payment", entityId: p.id, summary: `${money(amount, await companyBook())} of ${p.number} applied to ${b.number}`, after: { allocationId: row.id, billId: b.id, amount, appliedOn: d.appliedOn } });
    return { allocationId: row.id, billId: b.id, supplierId: b.supplierId };
  });
  refresh(r);
  return { allocationId: r.allocationId };
}

/** Takes a voucher's money off one bill: the bill is owed again and the supplier holds the money as an advance. */
export async function removeSupplierAllocation(allocationId: number, reason: string) {
  const me = await assertCan("payouts.cancel");
  const why = parseInput(z.string().trim().min(3, "Say why it is taken off").max(300), reason);
  const orgId = await currentOrgId();
  const a = schema.supplierPaymentAllocations;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [row] = await tx.select().from(a).where(eq(a.id, allocationId)).for("update");
    if (!row) throw new UserError("That payment no longer exists.");
    if (row.voidedAt) throw new UserError("This payment is already off the bill.");
    const [[p], [b]] = await Promise.all([tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, row.paymentId)), tx.select().from(schema.bills).where(eq(schema.bills.id, row.billId))]);
    if (b.kind === "expense") throw new UserError("This is an expense paid on the spot: void the expense itself instead.");
    await assertInLedgerPeriod(tx, orgId, row.appliedOn);
    await tx.update(a).set({ voidedAt: new Date() }).where(eq(a.id, allocationId));
    await postSupplierAllocationRemoved(tx, orgId, allocationId, why, me.id);
    await audit(tx, { userId: me.id, action: "supplier_payment.unapply", entity: "supplier_payment", entityId: p.id, summary: `${money(row.amount, await companyBook())} of ${p.number} taken off ${b.number}: ${why}`, before: { allocationId, billId: b.id, amount: row.amount } });
    return { billId: b.id, supplierId: b.supplierId };
  });
  refresh(r);
}

/** A payment entered by mistake is voided (kept, crossed out) with a reason; every bill it paid is owed again. */
export async function voidSupplierPayment(paymentId: number, reason: string) {
  const me = await assertCan("payouts.cancel");
  const why = parseInput(z.string().trim().min(3, "Say why the payment is voided").max(300), reason);
  const orgId = await currentOrgId();
  const a = schema.supplierPaymentAllocations;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment is already voided.");
    await assertInLedgerPeriod(tx, orgId, p.paidOn);
    const docs = await tx.select({ billId: a.billId, amount: a.amount, voidedAt: a.voidedAt, kind: schema.bills.kind, status: schema.bills.status }).from(a).innerJoin(schema.bills, eq(schema.bills.id, a.billId)).where(eq(a.paymentId, paymentId));
    if (docs.some((d) => d.kind === "expense" && d.status !== "void")) throw new UserError("This is an expense paid on the spot: void the expense itself instead.");
    const now = new Date();
    const [refund] = await tx.select({ number: schema.advanceRefunds.number }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.supplierPaymentId, paymentId), isNull(schema.advanceRefunds.voidedAt))).limit(1);
    if (refund) throw new UserError(`Part of this payment was refunded (${refund.number}). Void that refund first.`);
    await tx.update(schema.supplierPayments).set({ voidedAt: now, voidReason: why }).where(eq(schema.supplierPayments.id, paymentId));
    await tx.update(a).set({ voidedAt: now }).where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
    await reverseSupplierPayment(tx, orgId, paymentId, `payment ${p.number} voided: ${why}`, me.id);
    await audit(tx, {
      userId: me.id,
      action: "supplier_payment.void",
      entity: "supplier_payment",
      entityId: paymentId,
      summary: `${p.number} (${money(p.amount, await companyBook())}) voided: ${why}`,
      before: { amount: p.amount, paidOn: p.paidOn, allocations: docs.filter((d) => !d.voidedAt).map((d) => ({ billId: d.billId, amount: d.amount })) },
      after: { voided: true, reason: why },
    });
    return { supplierId: p.supplierId, bills: docs.map((d) => d.billId) };
  });
  refresh({ supplierId: r.supplierId });
  for (const billId of r.bills) refresh({ billId });
}

/**
 * Voids a bill or expense entered by mistake (kept, crossed out, out of every total). A bill with payments needs them
 * voided first; an expense takes its own payment with it.
 */
export async function voidBill(billId: number, reason: string) {
  const [of] = await db.select({ kind: schema.bills.kind }).from(schema.bills).where(eq(schema.bills.id, billId));
  const me = await assertCan(of?.kind === "expense" ? "expenses.cancel" : "bills.cancel");
  const why = parseInput(z.string().trim().min(3, "Say why it is voided").max(300), reason);
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId)).for("update");
    if (!b) throw new UserError("That bill no longer exists.");
    if (b.status === "void") throw new UserError("This is already voided.");
    if (b.kind === "opening") await assertOpeningOpen(tx, orgId);
    else await assertInLedgerPeriod(tx, orgId, b.billDate);
    const a = schema.supplierPaymentAllocations;
    const live = await tx.select({ paymentId: a.paymentId }).from(a).where(and(eq(a.billId, billId), isNull(a.voidedAt)));
    if (live.length && b.kind !== "expense") throw new UserError("This bill has payments. Void them or take them off the bill first, then void it.");
    if (b.creditedTotal > 0) throw new UserError("This bill has a debit note. Issue a debit note for the rest instead of voiding it.");
    if (live.length) {
      const now = new Date();
      await tx.update(schema.supplierPayments).set({ voidedAt: now, voidReason: `Expense ${b.number} voided: ${why}` }).where(inArray(schema.supplierPayments.id, live.map((x) => x.paymentId)));
      await tx.update(a).set({ voidedAt: now }).where(and(eq(a.billId, billId), isNull(a.voidedAt)));
    }
    // its stock items leave stock again first (refused when they have moved since: then a debit note is the way)
    await voidBillStock(tx, orgId, b, `${b.number} voided: ${why}`, me.id);
    await tx.update(schema.bills).set({ status: "void", voidedAt: new Date(), voidReason: why }).where(eq(schema.bills.id, billId));
    await reverseDocument(tx, orgId, b.kind === "expense" ? "expense" : "bill", billId, `${b.number} voided: ${why}`, me.id);
    await audit(tx, {
      userId: me.id,
      action: b.kind === "expense" ? "expense.void" : "bill.void",
      entity: "bill",
      entityId: billId,
      summary: `${b.number} (${money(b.total, await companyBook())}) voided: ${why}`,
      before: { status: b.status, total: b.total },
      after: { status: "void", reason: why },
    });
    if (b.dealId) {
      const [o] = b.orderId ? await tx.select({ companyId: schema.salesOrders.companyId }).from(schema.salesOrders).where(eq(schema.salesOrders.id, b.orderId)) : [];
      await tx.insert(schema.activities).values({ type: "note", body: `Supplier bill ${b.number} (${categoryLabel(b.category)}, ${money(b.subtotal, await companyBook())}) voided: ${why}`, dealId: b.dealId, companyId: o?.companyId ?? null, userId: me.id });
    }
    return { billId, supplierId: b.supplierId, orderId: b.orderId, dealId: b.dealId };
  });
  refresh(r);
}

/** A supplier's unpaid bills and unused advances, for the new voucher form. */
export async function supplierOpenItems(supplierId: number) {
  await assertSees("payouts.make", "bills.make");
  const [items, advances] = await Promise.all([openBills(supplierId), supplierAdvances(supplierId)]);
  return { items, advance: exact(advances.reduce((s, a) => s + a.left, 0)) };
}


