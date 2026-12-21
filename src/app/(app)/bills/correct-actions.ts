"use server";

import { and, asc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { billSchema, expenseSchema, priceBill, priceExpense, saleLink, type BillInput, type ExpenseInput } from "@/lib/bill-input";
import { accountName, assertOpenDays, assertSameVersion, correctionSchema, fieldChanges, lineChanges, newAllocations, paymentEditSchema, saveVersion, type CorrectionInput, type LineFacts, type PaymentEditInput } from "@/lib/corrections";
import { dubaiToday } from "@/lib/dates";
import { sameNumberYear } from "@/lib/doc-numbers";
import { dueDateFor, methodLabel, termsLabel } from "@/lib/invoicing";
import { lineUnit } from "@/lib/item-units";
import { assertUnits, lineItems } from "@/lib/items-check";
import { layMatches, liftMatches } from "@/lib/ledger/bank-matches";
import { pickPaymentAccount, postBillDoc, postSupplierAllocationDoc, postSupplierPaymentDoc, reverseSupplierPayment, undoBillDoc } from "@/lib/ledger/documents";
import { stockDiffers } from "@/lib/ledger/stock-docs";
import { exact, money } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { categoryLabel, lineCost, roundUnitCost } from "@/lib/purchases";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { assertBillLinks, linesInvoice } from "@/lib/inventory/bill-links";
import { parseInput, UserError } from "@/lib/user-error";

/** Corrections of bills, expenses and payments made: changed where they are, with a reason (lib/corrections.ts). */

const A = schema.supplierPaymentAllocations;
const B = schema.bills;
const I = schema.billItems;

async function paidOnBill(tx: Tx, billId: number): Promise<number> {
  const [r] = await tx.select({ n: sql<number>`coalesce(sum(${A.amount}), 0)::float` }).from(A).where(and(eq(A.billId, billId), isNull(A.voidedAt)));
  return r.n;
}

async function nameOf(tx: Tx, contactId: number | null): Promise<string> {
  if (!contactId) return "";
  const [c] = await tx.select({ name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, contactId));
  if (!c) throw new UserError("That supplier no longer exists.");
  return c.name;
}

/** "order SO-12" or "invoice INV-7": the sale a saved bill was bought for. */
async function saleName(tx: Tx, b: { orderId: number | null; invoiceId: number | null }): Promise<string> {
  if (b.orderId) return `order ${(await tx.select({ n: schema.salesOrders.number }).from(schema.salesOrders).where(eq(schema.salesOrders.id, b.orderId)))[0]?.n ?? ""}`;
  if (b.invoiceId) return `invoice ${(await tx.select({ n: schema.invoices.number }).from(schema.invoices).where(eq(schema.invoices.id, b.invoiceId)))[0]?.n ?? ""}`;
  return "";
}

type Line = { id: number | null; description: string; qty: number; unit: string; unitPer: number; unitCost: number; taxCode: string; itemId: number | null; serials: string[] };
const facts = (ls: readonly Line[]): LineFacts[] => ls.map((l) => ({ ...l, price: l.unitCost }));

/** A bill as the ledger sees it: without a change here the books stay as they are. */
const booked = (
  b: { supplierId: number | null; billDate: string; category: string; orderId: number | null; dealId: number | null; subtotal: number; vatAmount: number; total: number },
  lines: readonly { qty: number; unitCost: number; taxCode: string }[],
) => JSON.stringify([b.supplierId, b.billDate, b.category, b.orderId, b.dealId, b.subtotal, b.vatAmount, b.total, lines.map((l) => [l.qty, l.unitCost, l.taxCode])]);

/** The sale a corrected bill is for. Left as it was it is not checked again: that order or invoice may be closed by now. */
async function saleOf(b: { orderId: number | null; invoiceId: number | null; dealId: number | null }, d: { orderId?: number | null; invoiceId?: number | null }) {
  const same = (d.orderId ?? null) === b.orderId && (d.invoiceId ?? null) === b.invoiceId;
  const sale = same ? b : await saleLink(d.orderId, d.invoiceId);
  return { orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, dealId: sale?.dealId ?? null };
}

/**
 * Corrects a supplier's bill. Its number stays. What it posted is reversed and posted again, its stock is redone when its
 * stock lines change, and the bill as it was is kept. With a debit note, or in a locked period, it does not change any more.
 */
export async function editBill(billId: number, input: BillInput, correction: CorrectionInput) {
  const me = await assertCan("bills.edit");
  const d = parseInput(billSchema, { ...input, kind: "bill" });
  const { reason, version } = parseInput(correctionSchema, correction);
  if (d.billDate > dubaiToday()) throw new UserError("The bill date cannot be in the future.");
  if (!d.supplierRef) throw new UserError("Enter the supplier's invoice number, so the same bill is never entered twice.");
  const book = await companyBook();
  const orgId = await currentOrgId();

  const number = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [b] = await tx.select().from(B).where(eq(B.id, billId)).for("update");
    if (!b) throw new UserError("That bill no longer exists.");
    if (b.kind !== "bill") throw new UserError(b.kind === "opening" ? "An opening balance is not changed here: void it and enter it again." : "This is an expense, not a bill.");
    if (b.status === "void") throw new UserError("This bill was voided, so it cannot change.");
    await assertSameVersion(tx, "bill", b.id, version);
    const [note] = await tx.select({ number: schema.debitNotes.number }).from(schema.debitNotes).where(eq(schema.debitNotes.billId, b.id)).limit(1);
    if (note) throw new UserError(`This bill has a debit note (${note.number}), so it cannot change any more. Enter another debit note, or a new bill.`);

    const old = await tx.select().from(I).where(eq(I.billId, b.id)).orderBy(asc(I.position), asc(I.id));
    const known = new Map(old.map((l) => [l.id, l.unitCost]));
    const ids = d.lines.flatMap((l) => (l.id ? [l.id] : []));
    if (ids.some((i) => !known.has(i)) || new Set(ids).size !== ids.length) throw new UserError("A line of this bill is gone. Open it again.");
    const { lines, t, notes } = priceBill(d, book, known);

    const payments = await tx.select({ on: A.appliedOn }).from(A).where(and(eq(A.billId, b.id), isNull(A.voidedAt))).orderBy(asc(A.appliedOn));
    const paid = await paidOnBill(tx, b.id);
    if (d.supplierId !== b.supplierId && b.purchaseOrderId) throw new UserError("This bill was made from a purchase order to this supplier, so the supplier stays. Void it and enter it again for the other one.");
    if (d.supplierId !== b.supplierId && payments.length) throw new UserError("This bill has payments, and they went to this supplier. Take them off before you change the supplier.");
    if (payments.length && d.billDate > payments[0].on) throw new UserError(`It was paid on ${longDay(payments[0].on)}: the bill date cannot be after that.`);
    if (t.total < paid) throw new UserError(`${money(paid, book)} of this bill is paid, more than the new total of ${money(t.total, book)}. Take the payment off first, or enter a debit note.`);
    if (!(await sameNumberYear(tx, "bill", b.billDate, d.billDate))) throw new UserError(`Number ${b.number} belongs to the financial year of ${longDay(b.billDate)}. Void it and enter it again for the other year.`);
    const supplier = await nameOf(tx, d.supplierId);
    const [dup] = await tx
      .select({ number: B.number })
      .from(B)
      .where(and(eq(B.supplierId, d.supplierId), eq(B.supplierRef, d.supplierRef), ne(B.status, "void"), ne(B.id, b.id)));
    if (dup) throw new UserError(`${supplier} invoice ${d.supplierRef} is already entered as ${dup.number}.`);

    await lineItems(tx, lines.map((l) => l.itemId), orgId);
    await assertUnits(tx, lines, old);
    const next = lines.map((l) => ({ id: l.id ?? null, description: l.description, qty: l.qty, ...lineUnit(l), unitCost: roundUnitCost(l.unitCost), taxCode: l.taxCode, itemId: l.itemId ?? null, serials: l.itemId ? l.serials : [], invoiceItemId: l.invoiceItemId !== undefined ? l.invoiceItemId : (old.find((o) => o.id === l.id)?.invoiceItemId ?? null) }));
    await assertBillLinks(tx, next, b.id);
    const header = {
      supplierId: d.supplierId,
      supplierRef: d.supplierRef,
      billDate: d.billDate,
      termsDays: d.termsDays,
      dueDate: dueDateFor(d.billDate, d.termsDays),
      category: d.category,
      // no sale picked on the header: the one invoice its lines were bought for
      ...(await saleOf(b, { orderId: d.orderId, invoiceId: d.invoiceId ?? (d.orderId ? null : await linesInvoice(next)) })),
      vatPct: t.vatPct,
      subtotal: t.subtotal,
      vatAmount: t.vat,
      total: t.total,
      notes,
    };
    const changes = [
      ...fieldChanges([
        ["Supplier", await nameOf(tx, b.supplierId), supplier],
        ["Their invoice number", b.supplierRef, header.supplierRef],
        ["Date", longDay(b.billDate), longDay(header.billDate)],
        ["Pay within", termsLabel(b.termsDays), termsLabel(header.termsDays)],
        ["Category", categoryLabel(b.category), categoryLabel(header.category)],
        ["Bought for", await saleName(tx, b), await saleName(tx, header)],
        ["Note", b.notes, header.notes],
      ]),
      ...lineChanges(facts(old), facts(next), book),
      ...fieldChanges([
        ["VAT", money(b.vatAmount, book), money(header.vatAmount, book)],
        ["Total", money(b.total, book), money(header.total, book)],
      ]),
    ];
    const link = (ls: readonly { id?: number | null; invoiceItemId: number | null }[]) => ls.map((l) => `${l.id ?? 0}:${l.invoiceItemId ?? 0}`).join();
    if (link(old) !== link(next)) changes.push("Sale lines it was bought for: changed");
    await saveVersion(tx, { docType: "bill", docId: b.id, version, reason, changes, before: { ...b, lines: old }, userId: me.id });

    const costed = (ls: readonly Line[]) => ls.map((l) => ({ ...l, cost: lineCost(l, book.decimals) }));
    const stock = await stockDiffers(tx, orgId, "bill", b.id, { date: b.billDate, lines: costed(old) }, { date: header.billDate, lines: costed(next) });
    const repost = stock || booked(b, old) !== booked(header, next);
    if (repost) {
      await assertOpenDays(tx, orgId, [b.billDate, header.billDate], "Enter a debit note if it was too much, or another bill for the rest, dated after that.");
      await undoBillDoc(tx, orgId, b, `${b.number} corrected: ${reason}`, me.id, stock);
    }
    await tx.update(B).set(header).where(eq(B.id, b.id));
    // a line keeps its id, which its stock moves point at: changed where it is, added, or taken out
    await tx.delete(I).where(and(eq(I.billId, b.id), ids.length ? notInArray(I.id, ids) : undefined));
    for (const [position, { id, ...l }] of next.entries()) {
      if (id) await tx.update(I).set({ ...l, position }).where(eq(I.id, id));
      else await tx.insert(I).values({ ...l, position, billId: b.id });
    }
    if (repost) await postBillDoc(tx, orgId, b.id, me.id, { stock });
    await audit(tx, {
      userId: me.id,
      action: "bill.correct",
      entity: "bill",
      entityId: b.id,
      summary: `${b.number} corrected: ${reason}`,
      before: { billDate: b.billDate, supplierId: b.supplierId, subtotal: b.subtotal, vatAmount: b.vatAmount, total: b.total },
      after: { billDate: header.billDate, supplierId: header.supplierId, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, changes },
    });
    return b.number;
  });
  revalidatePath("/", "layout");
  return { id: billId, number };
}

/** Corrects an expense paid on the spot, and its payment voucher with it. Both keep their numbers. */
export async function editExpense(billId: number, input: ExpenseInput, correction: CorrectionInput) {
  const me = await assertCan("expenses.edit");
  const d = parseInput(expenseSchema, input);
  const { reason, version } = parseInput(correctionSchema, correction);
  if (d.paidOn > dubaiToday()) throw new UserError("The date cannot be in the future.");
  const book = await companyBook();
  const { lines, t } = priceExpense(d, book);
  const [line] = lines;
  const orgId = await currentOrgId();
  const P = schema.supplierPayments;

  const number = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [b] = await tx.select().from(B).where(eq(B.id, billId)).for("update");
    if (!b || b.kind !== "expense") throw new UserError("That expense no longer exists.");
    if (b.status === "void") throw new UserError("This expense was voided, so it cannot change.");
    await assertSameVersion(tx, "bill", b.id, version);
    const old = await tx.select().from(I).where(eq(I.billId, b.id));
    const paid = await tx.select({ a: A, p: P }).from(A).innerJoin(P, eq(P.id, A.paymentId)).where(and(eq(A.billId, b.id), isNull(A.voidedAt)));
    if (old.length !== 1 || old[0].itemId || paid.length !== 1) throw new UserError("This expense has several lines or payments. Void it and enter it again.");
    const [{ a, p }] = paid;
    for (const key of ["bill", "payout"] as const)
      if (!(await sameNumberYear(tx, key, b.billDate, d.paidOn))) throw new UserError(`Number ${b.number} belongs to the financial year of ${longDay(b.billDate)}. Void it and enter it again for the other year.`);

    const supplierId = d.supplierId ?? null;
    const supplier = await nameOf(tx, supplierId);
    const paidTo = supplierId ? "" : d.paidTo;
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const oldAccount = p.bankAccountId ?? (await pickPaymentAccount(tx, orgId, null, p.method));
    const header = { supplierId, paidTo, billDate: d.paidOn, dueDate: d.paidOn, category: d.category, ...(await saleOf(b, d)), vatPct: t.vatPct, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, notes: d.notes };
    const changes = fieldChanges([
      ["Paid to", (await nameOf(tx, b.supplierId)) || b.paidTo, supplier || paidTo],
      ["Date", longDay(b.billDate), longDay(d.paidOn)],
      ["What for", old[0].description, line.description],
      ["Category", categoryLabel(b.category), categoryLabel(d.category)],
      ["Amount", money(lineCost(old[0], book.decimals), book), money(line.unitCost, book)],
      ["Tax code", old[0].taxCode, line.taxCode],
      ["Total", money(b.total, book), money(t.total, book)],
      ["Paid by", methodLabel(p.method), methodLabel(d.method)],
      ["Account", await accountName(tx, oldAccount), await accountName(tx, bankAccountId)],
      ["Reference", p.reference, d.reference],
      ["Bought for", await saleName(tx, b), await saleName(tx, header)],
      ["Note", b.notes, d.notes],
    ]);
    await saveVersion(tx, { docType: "bill", docId: b.id, version, reason, changes, before: { ...b, lines: old, payment: p }, userId: me.id });

    let held: Awaited<ReturnType<typeof liftMatches>> = [];
    const repost = oldAccount !== bankAccountId || booked(b, old) !== booked(header, lines);
    if (repost) {
      await assertOpenDays(tx, orgId, [b.billDate, d.paidOn], "Post the difference as a journal entry, or ask your accountant.");
      held = await liftMatches(tx, "expense", b.id);
      await undoBillDoc(tx, orgId, b, `${b.number} corrected: ${reason}`, me.id, false);
    }
    await tx.update(B).set(header).where(eq(B.id, b.id));
    await tx.update(I).set(line).where(eq(I.id, old[0].id));
    await tx.update(P).set({ supplierId, paidTo, paidOn: d.paidOn, amount: t.total, method: d.method, bankAccountId, reference: d.reference }).where(eq(P.id, p.id));
    await tx.update(A).set({ amount: t.total, appliedOn: d.paidOn }).where(eq(A.id, a.id));
    if (repost) {
      await postBillDoc(tx, orgId, b.id, me.id, { stock: false });
      await layMatches(tx, "expense", b.id, held, me.id);
    }
    await audit(tx, {
      userId: me.id,
      action: "expense.correct",
      entity: "bill",
      entityId: b.id,
      summary: `${b.number} corrected: ${reason}`,
      before: { billDate: b.billDate, category: b.category, subtotal: b.subtotal, vatAmount: b.vatAmount, total: b.total },
      after: { billDate: d.paidOn, category: d.category, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, changes },
    });
    return b.number;
  });
  revalidatePath("/", "layout");
  return { id: billId, number };
}

/** Corrects a payment to a supplier: its day, amount, account, reference. The voucher number stays, and what it pays follows the amount. */
export async function editSupplierPayment(paymentId: number, input: PaymentEditInput, correction: CorrectionInput) {
  const me = await assertCan("payouts.edit");
  const d = parseInput(paymentEditSchema, input);
  const { reason, version } = parseInput(correctionSchema, correction);
  if (d.paidOn > dubaiToday()) throw new UserError("The payment date cannot be in the future.");
  const book = await companyBook();
  const orgId = await currentOrgId();
  const P = schema.supplierPayments;

  const number = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(P).where(eq(P.id, paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided, so it cannot change.");
    if (p.method === "cheque") throw new UserError("A payment by cheque is not corrected: void it and enter it again.");
    await assertSameVersion(tx, "supplier_payment", p.id, version);
    if (!(await sameNumberYear(tx, "payout", p.paidOn, d.paidOn))) throw new UserError(`Number ${p.number} belongs to the financial year of ${longDay(p.paidOn)}. Void it and enter a new payment for the other year.`);

    const rows = await tx.select().from(A).where(and(eq(A.paymentId, p.id), isNull(A.voidedAt))).orderBy(asc(A.id));
    const bills = rows.length ? await tx.select().from(B).where(inArray(B.id, rows.map((x) => x.billId))).orderBy(asc(B.id)).for("update") : [];
    if (bills.some((b) => b.kind === "expense")) throw new UserError("This is the payment of an expense: correct the expense itself.");
    const parts = [];
    for (const a of rows) {
      const b = bills.find((x) => x.id === a.billId)!;
      // money that went out for the bill moves with the payment; an advance applied later keeps its own day
      const on = a.appliedOn === p.paidOn ? d.paidOn : a.appliedOn;
      if (on < b.billDate) throw new UserError(`The payment date cannot be before the date of bill ${b.number} (${longDay(b.billDate)}).`);
      if (on < d.paidOn) throw new UserError(`It was set against ${b.number} on ${longDay(a.appliedOn)}: the payment date cannot be after that.`);
      parts.push({ a, on, amount: a.amount, number: b.number, open: exact(b.total - b.creditedTotal - (await paidOnBill(tx, b.id)) + a.amount) });
    }
    const R = schema.advanceRefunds;
    const [back] = await tx.select({ amount: sql<number>`coalesce(sum(${R.amount}), 0)::float`, first: sql<string | null>`min(${R.refundedOn})::text` }).from(R).where(and(eq(R.supplierPaymentId, p.id), isNull(R.voidedAt)));
    if (back.first && d.paidOn > back.first) throw new UserError(`Part of it was handed back on ${longDay(back.first)}: the payment date cannot be after that.`);
    const amount = exact(d.amount);
    const now = newAllocations({ before: p.amount, after: amount, refunded: back.amount, parts, book });
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const oldAccount = p.bankAccountId ?? (await pickPaymentAccount(tx, orgId, null, p.method));
    const changes = [
      ...fieldChanges([
        ["Date", longDay(p.paidOn), longDay(d.paidOn)],
        ["Amount", money(p.amount, book), money(amount, book)],
        ["Paid by", methodLabel(p.method), methodLabel(d.method)],
        ["Account", await accountName(tx, oldAccount), await accountName(tx, bankAccountId)],
        ["Reference", p.reference, d.reference],
        ["Note", p.notes, d.notes],
      ]),
      ...now.flatMap((x) => fieldChanges([[`Set against ${x.number}`, money(x.amount, book), money(x.now, book)]])),
    ];
    await saveVersion(tx, { docType: "supplier_payment", docId: p.id, version, reason, changes, before: { ...p, allocations: rows }, userId: me.id });

    let held: Awaited<ReturnType<typeof liftMatches>> = [];
    const repost = p.paidOn !== d.paidOn || p.amount !== amount || oldAccount !== bankAccountId;
    if (repost) {
      await assertOpenDays(tx, orgId, [p.paidOn, d.paidOn, ...rows.map((a) => a.appliedOn)], "Post the difference as a journal entry, or ask your accountant.");
      held = await liftMatches(tx, "supplier_payment", p.id);
      await reverseSupplierPayment(tx, orgId, p.id, `${p.number} corrected: ${reason}`, me.id);
    }
    await tx.update(P).set({ paidOn: d.paidOn, amount, method: d.method, bankAccountId, reference: d.reference, notes: d.notes }).where(eq(P.id, p.id));
    for (const x of now) if (x.now !== x.amount || x.on !== x.a.appliedOn) await tx.update(A).set({ amount: x.now, appliedOn: x.on }).where(eq(A.id, x.a.id));
    if (repost) {
      await postSupplierPaymentDoc(tx, orgId, p.id, me.id);
      await layMatches(tx, "supplier_payment", p.id, held, me.id);
      for (const x of now) if (x.on !== d.paidOn) await postSupplierAllocationDoc(tx, orgId, x.a.id, me.id);
    }
    await audit(tx, {
      userId: me.id,
      action: "supplier_payment.correct",
      entity: "supplier_payment",
      entityId: p.id,
      summary: `${p.number} corrected: ${reason}`,
      before: { paidOn: p.paidOn, amount: p.amount, method: p.method, bankAccountId: p.bankAccountId, reference: p.reference },
      after: { paidOn: d.paidOn, amount, method: d.method, bankAccountId, reference: d.reference, changes },
    });
    return p.number;
  });
  revalidatePath("/", "layout");
  return { id: paymentId, number };
}
