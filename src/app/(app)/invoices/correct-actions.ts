"use server";

import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { assertCompany, assertInvoice, assertReceipt } from "@/lib/auth/visibility";
import { addressText } from "@/lib/contacts/address";
import { termsOf } from "@/lib/contacts/country";
import { accountName, assertOpenDays, assertSameVersion, correctionSchema, fieldChanges, lineChanges, newAllocations, paymentEditSchema, saveVersion, syncCollectTask, type CorrectionInput, type LineFacts, type PaymentEditInput } from "@/lib/corrections";
import { dubaiToday } from "@/lib/dates";
import { sameNumberYear } from "@/lib/doc-numbers";
import { directInvoiceSchema, priceInvoice, type DirectInvoiceInput } from "@/lib/invoice-input";
import { dueDateFor, invoiceState, methodLabel, termsLabel } from "@/lib/invoicing";
import { lineUnit } from "@/lib/item-units";
import { assertUnits, lineItems } from "@/lib/items-check";
import { layMatches, liftMatches } from "@/lib/ledger/bank-matches";
import { pickPaymentAccount, postAllocationDoc, postInvoiceDoc, postReceiptDoc, reversePayment, undoInvoiceDoc } from "@/lib/ledger/documents";
import { stockDiffers } from "@/lib/ledger/stock-docs";
import { exact, money } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { assertBilledLinesKept } from "@/lib/inventory/bill-links";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { assertNoTypedGoods } from "@/lib/inventory/sell-first";

/** Corrections of invoices and payments received: changed where they are, with a reason (lib/corrections.ts). */

const A = schema.paymentAllocations;

async function paidOnInvoice(tx: Tx, invoiceId: number): Promise<number> {
  const [r] = await tx.select({ n: sql<number>`coalesce(sum(${A.amount}), 0)::float` }).from(A).where(and(eq(A.invoiceId, invoiceId), isNull(A.voidedAt)));
  return r.n;
}

type Line = { id: number | null; description: string; qty: number; unitPrice: number; lineKind: string; taxCode: string; itemId: number | null; serials: readonly string[] };
const facts = (ls: readonly Line[]): LineFacts[] => ls.map((l) => ({ ...l, price: l.unitPrice }));
/** An invoice as the ledger sees it: without a change here the books stay as they are. */
const booked = (h: { companyId: number; issueDate: string; subtotal: number; vatAmount: number; total: number }, ls: readonly Line[]) =>
  JSON.stringify([h.companyId, h.issueDate, h.subtotal, h.vatAmount, h.total, ls.map((l) => [l.qty, l.unitPrice, l.lineKind, l.taxCode])]);

/**
 * Corrects an issued invoice. Its number stays. What it posted is reversed and posted again, its stock is redone when its
 * stock lines change, and the invoice as it was is kept. An invoice with a credit note, or in a locked period, is not
 * changed any more: a credit note is the way then.
 */
export async function editInvoice(invoiceId: number, input: DirectInvoiceInput, correction: CorrectionInput) {
  const me = await assertCan("invoices.edit");
  await assertInvoice(invoiceId);
  const d = parseInput(directInvoiceSchema, input);
  const { reason, version } = parseInput(correctionSchema, correction);
  const today = dubaiToday();
  if (d.issueDate > today) throw new UserError("The invoice date cannot be in the future.");
  const book = await companyBook();
  const { lines, t } = await priceInvoice(d, book);
  const orgId = await currentOrgId();

  const number = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).for("update");
    if (!inv) throw new UserError("That invoice no longer exists.");
    if (inv.kind !== "sale") throw new UserError("An opening balance is not changed here: remove it and enter it again.");
    if (inv.status === "cancelled") throw new UserError("This invoice is cancelled, so it cannot change.");
    await assertSameVersion(tx, "invoice", inv.id, version);
    const [note] = await tx.select({ number: schema.creditNotes.number }).from(schema.creditNotes).where(eq(schema.creditNotes.invoiceId, inv.id)).limit(1);
    if (note) throw new UserError(`This invoice has a credit note (${note.number}), so it cannot change any more. Give another credit note, or make a new invoice.`);

    const payments = await tx.select({ on: A.appliedOn }).from(A).where(and(eq(A.invoiceId, inv.id), isNull(A.voidedAt))).orderBy(asc(A.appliedOn));
    const paid = await paidOnInvoice(tx, inv.id);
    if (d.companyId !== inv.companyId) {
      if (payments.length) throw new UserError("This invoice has payments, and they are the customer's. Take them off before you change the customer.");
      if (inv.orderId || inv.quoteId || inv.dealId) throw new UserError("This invoice was made from an order, a quote or a deal of this customer. Cancel it and make a new one for the other customer.");
      await assertCompany(d.companyId);
    }
    if (payments.length && d.issueDate > payments[0].on) throw new UserError(`It was paid on ${longDay(payments[0].on)}: the invoice date cannot be after that.`);
    if (t.total < paid) throw new UserError(`The customer paid ${money(paid, book)} on this invoice, more than the new total of ${money(t.total, book)}. Take the payment off first, or give a credit note.`);
    if (!(await sameNumberYear(tx, "invoice", inv.issueDate, d.issueDate))) throw new UserError(`Number ${inv.number} belongs to the financial year of ${longDay(inv.issueDate)}. Cancel it and make a new invoice for the other year.`);
    if (inv.orderId) {
      const [o] = await tx.select({ deliveredOn: schema.salesOrders.deliveredOn }).from(schema.salesOrders).where(eq(schema.salesOrders.id, inv.orderId));
      if (o?.deliveredOn && d.issueDate < o.deliveredOn) throw new UserError("The invoice date cannot be before the delivery date.");
    }

    const [company] = await tx.select().from(schema.contacts).where(eq(schema.contacts.id, d.companyId));
    if (!company) throw new UserError("That customer no longer exists.");
    const customerAddress = d.customerAddress || addressText(company);
    if (!customerAddress) throw new UserError(`Add ${company.name}'s billing address: a tax invoice shows it.`);
    const badTrn = termsOf(company.country).taxIdProblem(company.taxNumber);
    if (badTrn) throw new UserError(`${badTrn} Fix it in the customer's billing details first.`);

    const old = await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id));
    const ids = lines.flatMap((l) => (l.id ? [l.id] : []));
    if (ids.some((i) => !old.some((o) => o.id === i)) || new Set(ids).size !== ids.length) throw new UserError("A line of this invoice is gone. Open it again.");
    const kinds = await lineItems(tx, lines.map((l) => l.itemId), orgId);
    await assertUnits(tx, lines, old);
    const next = lines.map((l) => ({ id: l.id ?? null, description: l.description, qty: l.qty, ...lineUnit(l), unitPrice: exact(l.unitPrice), lineKind: (l.itemId && kinds.get(l.itemId)?.lineKind) || l.lineKind, taxCode: l.taxCode, itemId: l.itemId ?? null, serials: l.itemId ? l.serials : [] }));

    await assertBilledLinesKept(tx, inv.id, next);
    await assertNoTypedGoods(next);
    const header = {
      companyId: d.companyId,
      customerName: company.name,
      customerTrn: company.taxNumber,
      customerAddress,
      customerRef: d.customerRef,
      issueDate: d.issueDate,
      // the day of supply follows the invoice, unless it was set apart from it (goods delivered first)
      supplyDate: inv.supplyDate === inv.issueDate ? d.issueDate : inv.supplyDate,
      termsDays: d.termsDays,
      dueDate: dueDateFor(d.issueDate, d.termsDays),
      vatPct: t.vatPct,
      subtotal: t.subtotal,
      vatAmount: t.vat,
      total: t.total,
    };
    const changes = [
      ...fieldChanges([
        ["Customer", inv.customerName, header.customerName],
        ["Tax number", inv.customerTrn, header.customerTrn],
        ["Address", inv.customerAddress, header.customerAddress],
        ["Date", longDay(inv.issueDate), longDay(header.issueDate)],
        ["Credit terms", termsLabel(inv.termsDays), termsLabel(header.termsDays)],
        ["Their PO number", inv.customerRef, header.customerRef],
      ]),
      ...lineChanges(facts(old), facts(next), book),
      ...fieldChanges([["Total", money(inv.total, book), money(header.total, book)]]),
    ];
    if (next.some((l) => l.id && old.find((o) => o.id === l.id)?.lineKind !== l.lineKind)) changes.push("Products and services: changed on some lines");
    await saveVersion(tx, { docType: "invoice", docId: inv.id, version, reason, changes, before: { ...inv, lines: old }, userId: me.id });

    const stock = await stockDiffers(tx, orgId, "invoice", inv.id, { date: inv.issueDate, lines: old }, { date: header.issueDate, lines: next });
    const repost = stock || booked(inv, old) !== booked(header, next);
    if (repost) {
      await assertOpenDays(tx, orgId, [inv.issueDate, header.issueDate], "Give a credit note instead, and make a new invoice, both dated after that.");
      await undoInvoiceDoc(tx, orgId, inv, `${inv.number} corrected: ${reason}`, me.id, stock);
    }
    await tx.update(schema.invoices).set(header).where(eq(schema.invoices.id, inv.id));
    // a line keeps its id, which its stock moves point at: changed where it is, added, or taken out
    await tx.delete(schema.invoiceItems).where(and(eq(schema.invoiceItems.invoiceId, inv.id), ids.length ? notInArray(schema.invoiceItems.id, ids) : undefined));
    for (const [position, { id, ...l }] of next.entries()) {
      if (id) await tx.update(schema.invoiceItems).set({ ...l, position }).where(eq(schema.invoiceItems.id, id));
      else await tx.insert(schema.invoiceItems).values({ ...l, position, invoiceId: inv.id });
    }
    if (repost) await postInvoiceDoc(tx, orgId, inv.id, me.id, { stock });

    await syncCollectTask(tx, { ...inv, ...header }, paid, invoiceState(inv, paid, today).balance <= 0, today, book);
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Invoice ${inv.number} corrected (${reason})${inv.total === header.total ? "" : `: total ${money(inv.total, book)} → ${money(header.total, book)}`}`,
      dealId: inv.dealId,
      companyId: header.companyId,
      userId: me.id,
    });
    await audit(tx, {
      userId: me.id,
      action: "invoice.correct",
      entity: "invoice",
      entityId: inv.id,
      summary: `${inv.number} corrected: ${reason}`,
      before: { issueDate: inv.issueDate, companyId: inv.companyId, subtotal: inv.subtotal, vatAmount: inv.vatAmount, total: inv.total },
      after: { issueDate: header.issueDate, companyId: header.companyId, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, changes },
    });
    return inv.number;
  });
  revalidatePath("/", "layout");
  return { id: invoiceId, number };
}

/** Corrects a payment received: its day, amount, account, reference. The receipt number stays, and what it pays follows the amount. */
export async function editReceipt(paymentId: number, input: PaymentEditInput, correction: CorrectionInput) {
  const me = await assertCan("receipts.edit");
  await assertReceipt(paymentId);
  const d = parseInput(paymentEditSchema, input);
  const { reason, version } = parseInput(correctionSchema, correction);
  const today = dubaiToday();
  if (d.paidOn > today) throw new UserError("The payment date cannot be in the future.");
  const book = await companyBook();
  const orgId = await currentOrgId();
  const P = schema.payments;

  const number = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(P).where(eq(P.id, paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided, so it cannot change.");
    if (p.method === "cheque") throw new UserError("A payment by cheque is not corrected: void it and enter it again.");
    await assertSameVersion(tx, "payment", p.id, version);
    if (!(await sameNumberYear(tx, "receipt", p.paidOn, d.paidOn))) throw new UserError(`Number ${p.number} belongs to the financial year of ${longDay(p.paidOn)}. Void it and enter a new receipt for the other year.`);

    const rows = await tx.select().from(A).where(and(eq(A.paymentId, p.id), isNull(A.voidedAt))).orderBy(asc(A.id));
    const invoices = rows.length ? await tx.select().from(schema.invoices).where(inArray(schema.invoices.id, rows.map((x) => x.invoiceId))).orderBy(asc(schema.invoices.id)).for("update") : [];
    const parts = [];
    for (const a of rows) {
      const inv = invoices.find((i) => i.id === a.invoiceId)!;
      const paid = await paidOnInvoice(tx, inv.id);
      // money that came in for the invoice moves with the payment; an advance applied later keeps its own day
      const on = a.appliedOn === p.paidOn ? d.paidOn : a.appliedOn;
      if (on < inv.issueDate) throw new UserError(`The payment date cannot be before the date of invoice ${inv.number} (${longDay(inv.issueDate)}).`);
      if (on < d.paidOn) throw new UserError(`It was set against ${inv.number} on ${longDay(a.appliedOn)}: the payment date cannot be after that.`);
      parts.push({ a, inv, paid, on, amount: a.amount, number: inv.number, open: exact(inv.total - inv.creditedTotal - paid + a.amount) });
    }
    const R = schema.advanceRefunds;
    const [back] = await tx.select({ amount: sql<number>`coalesce(sum(${R.amount}), 0)::float`, first: sql<string | null>`min(${R.refundedOn})::text` }).from(R).where(and(eq(R.paymentId, p.id), isNull(R.voidedAt)));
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
    await saveVersion(tx, { docType: "payment", docId: p.id, version, reason, changes, before: { ...p, allocations: rows }, userId: me.id });

    let held: Awaited<ReturnType<typeof liftMatches>> = [];
    const repost = p.paidOn !== d.paidOn || p.amount !== amount || oldAccount !== bankAccountId;
    if (repost) {
      await assertOpenDays(tx, orgId, [p.paidOn, d.paidOn, ...rows.map((a) => a.appliedOn)], "Post the difference as a journal entry, or ask your accountant.");
      held = await liftMatches(tx, "receipt", p.id);
      await reversePayment(tx, orgId, p.id, `${p.number} corrected: ${reason}`, me.id);
    }
    await tx.update(P).set({ paidOn: d.paidOn, amount, method: d.method, bankAccountId, reference: d.reference, notes: d.notes }).where(eq(P.id, p.id));
    for (const x of now) if (x.now !== x.amount || x.on !== x.a.appliedOn) await tx.update(A).set({ amount: x.now, appliedOn: x.on }).where(eq(A.id, x.a.id));
    if (repost) {
      await postReceiptDoc(tx, orgId, p.id, me.id);
      await layMatches(tx, "receipt", p.id, held, me.id);
      // an advance applied on a later day has its own entry
      for (const x of now) if (x.on !== d.paidOn) await postAllocationDoc(tx, orgId, x.a.id, me.id);
    }
    for (const x of now) await syncCollectTask(tx, x.inv, exact(x.paid - x.amount + x.now), invoiceState(x.inv, x.paid, today).balance <= 0, today, book);

    await tx.insert(schema.activities).values({ type: "note", body: `Payment ${p.number} corrected (${reason})${p.amount === amount ? "" : `: ${money(p.amount, book)} → ${money(amount, book)}`}`, dealId: parts[0]?.inv.dealId ?? null, companyId: p.companyId, userId: me.id });
    await audit(tx, {
      userId: me.id,
      action: "payment.correct",
      entity: "payment",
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
