"use server";

import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { sellerSnapshot } from "@/lib/seller";
import { dayString, toFils, toQty2 } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { customerAdvances, openInvoices } from "@/lib/accounts-data";
import { audit } from "@/lib/audit";
import { assertFinance, loadAccess } from "@/lib/auth/session";
import { assertEditableDates, notifyDecided, recordRevision } from "@/lib/doc-edit";
import { closeRequestsOnVoid, notifyClosed, notifyVoided } from "@/lib/doc-void";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { dubaiToday } from "@/lib/dates";
import { takeInvoiceNumber, takeReceiptNumber } from "@/lib/doc-numbers";
import { BANK_TRANSFER_TERMS, checkPaymentAmount, dueDateFor, invoiceState, methodLabel, termsLabel, type PaidInvoice } from "@/lib/invoicing";
import { assertSameVersion, consumeDraft, editorFields } from "@/lib/doc-drafts";
import { discountFields, lineTotal } from "@/lib/quotation";
import { collectTitle, writeCreditNote } from "@/lib/ledger/notes";
import { taxCodeForRate } from "@/lib/ledger/rules";
import { docTax, SALES_TAX_CODES } from "@/lib/tax/doc-tax";
import { fromMinor, sumMinor, toMinor } from "@/lib/money";
import { quoteDecided } from "@/lib/notifications/events";
import { longDay, money, round2 } from "@/lib/quotation";
import { acceptQuote } from "@/lib/quote-accept";
import { normName, trnProblem } from "@/lib/sales";
import { duplicateCompany } from "@/lib/sales-data";
import { getSetting } from "@/lib/settings";
import { assertInLedgerPeriod, assertOpeningDate, assertOpeningOpen, pickPaymentAccount, postAllocationDoc, postAllocationRemoved, postInvoiceDoc, postReceiptDoc, reverseDocument, reversePayment } from "@/lib/ledger/documents";
import { editInvoiceStock } from "@/lib/ledger/stock-docs";
import { currentOrgId, setTxOrg, withOrg } from "@/lib/org";
import { invoiceItemsOnly, invoiceLinesRule, lineItems } from "@/lib/items-check";
import { isDeliveryFee } from "@/lib/goods-name";
import { invoiceOneOffs } from "@/lib/one-off";
import { stageLabel } from "@/lib/sales";
import { currentViewer, dealVisible } from "@/lib/auth/visibility";
import type { Tx } from "@/lib/tx";
import { isCountryCode } from "@/lib/countries";
import { checkPartyPhone, phoneTakenError } from "@/lib/party-phone";
import { parseInput, UserError } from "@/lib/user-error";

const day = dayString("Pick a valid date");

function refresh(ids: { dealId?: number | null; orderId?: number | null; invoiceId?: number; companyId?: number }) {
  revalidatePath("/accounts", "layout");
  revalidatePath("/crm", "layout");
  if (ids.dealId) revalidatePath(`/crm/deals/${ids.dealId}`);
  if (ids.orderId) revalidatePath(`/sales/orders/${ids.orderId}`);
  if (ids.invoiceId) revalidatePath(`/accounts/invoices/${ids.invoiceId}`);
  if (ids.companyId) revalidatePath(`/crm/companies/${ids.companyId}`);
  revalidatePath("/");
}

const issueSchema = z.object({
  issueDate: day,
  termsDays: z.number().int().min(BANK_TRANSFER_TERMS).max(365),
  customerAddress: z.string().trim().max(500).default(""),
  /** Serial numbers sold, by order line id (lines of items with serials, once stock has started). */
  serials: z.record(z.string(), z.array(z.string().trim().min(1).max(80)).max(1000)).default({}),
  /** Items for lines typed by hand, by order line id (when invoices take lines from Items only). */
  links: z.record(z.string(), z.number().int().positive()).default({}),
});
export type IssueInput = z.input<typeof issueSchema>;

/**
 * The stock side of an order's lines, for the Issue invoice dialog: which lines are stock items, what is on hand and
 * which need serial numbers, and the day stock started (before it, nothing is asked). `unlinked`: typed lines to link to
 * an item first, when the settings ask for invoice lines from Items only (not on a project's order).
 */
export async function orderStockLines(orderId: number) {
  const access = await loadAccess();
  if (!access?.finance) return { stockStart: null, lines: [], unlinked: [], allowNew: false };
  const orgId = await currentOrgId();
  const [stockStart, rows, rules, [order]] = await Promise.all([
    stockStartOf(orgId),
    db
      .select({ id: schema.salesOrderItems.id, description: schema.salesOrderItems.description, qty: schema.salesOrderItems.qty, itemId: schema.salesOrderItems.itemId, serials: schema.salesOrderItems.serials })
      .from(schema.salesOrderItems)
      .where(eq(schema.salesOrderItems.orderId, orderId))
      .orderBy(asc(schema.salesOrderItems.position), asc(schema.salesOrderItems.id)),
    db.select({ itemsOnly: schema.accountingSettings.invoiceItemsOnly, negativeStock: schema.accountingSettings.negativeStock }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId)),
    db.select({ kind: schema.deals.kind }).from(schema.salesOrders).leftJoin(schema.deals, eq(schema.deals.id, schema.salesOrders.dealId)).where(eq(schema.salesOrders.id, orderId)),
  ]);
  const stock = await lineStockOf(orgId, rows.map((r) => r.itemId));
  const linkFirst = !!rules[0]?.itemsOnly && order?.kind !== "project";
  return {
    stockStart,
    unlinked: linkFirst ? rows.filter((r) => !r.itemId).map((r) => ({ id: r.id, description: r.description, qty: r.qty })) : [],
    allowNew: (rules[0]?.negativeStock ?? "allow") === "allow",
    // a project's invoice takes nothing from stock
    lines: (order?.kind === "project" ? [] : rows).flatMap((r) => {
      const s = r.itemId ? stock.get(r.itemId) : undefined;
      return s?.trackStock ? [{ id: r.id, description: r.description, qty: r.qty, serials: r.serials, ...s }] : [];
    }),
  };
}

/**
 * Issues the tax invoice for an order, delivered or not: the delivery note is optional. The number comes from the Admin
 * series, the customer details are copied as they are today, and the lines are copied from the order. The date of supply
 * is the delivery date when the goods went out first, otherwise the invoice date. A task to collect the money is put on
 * the deal owner's list for the due date.
 */
export async function issueInvoice(orderId: number, input: IssueInput) {
  const me = await assertFinance();
  const d = parseInput(issueSchema, input);
  const today = dubaiToday();
  if (d.issueDate > today) throw new UserError("The invoice date cannot be in the future.");
  // a UAE tax invoice must carry the seller TRN
  if (!(await getSetting("quote_trn")).trim()) throw new UserError("Add our TRN in Admin › Settings › Company & branding first: a tax invoice must show it.");
  const orgId = await currentOrgId();

  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await assertInLedgerPeriod(tx, orgId, d.issueDate);
    const [o] = await tx.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId)).for("update");
    if (!o) throw new UserError("That order no longer exists.");
    if (o.status === "cancelled") throw new UserError("This order was cancelled.");
    if (o.status === "invoiced") throw new UserError("This order already has an invoice.");
    if (o.deliveredOn && d.issueDate < o.deliveredOn) throw new UserError("The invoice date cannot be before the delivery date.");
    const [company] = await tx.select().from(schema.companies).where(eq(schema.companies.id, o.companyId));
    // a UAE tax invoice needs the customer's address, and a registered customer's TRN must be valid
    const customerAddress = d.customerAddress || o.deliveryAddress || company.address || (company.emirate ? `${company.emirate}, United Arab Emirates` : "");
    if (!customerAddress) throw new UserError(`Add ${company.name}'s billing address (Edit on the customer) before issuing the invoice.`);
    const badTrn = trnProblem(company.trn);
    if (badTrn) throw new UserError(`${badTrn} Fix it with Edit on the customer before issuing the invoice.`);
    const items = await tx.select().from(schema.salesOrderItems).where(eq(schema.salesOrderItems.orderId, orderId)).orderBy(asc(schema.salesOrderItems.position), asc(schema.salesOrderItems.id));
    // who collects the money: the deal owner, or the salesperson of the instant quote
    const [deal] = o.dealId ? await tx.select({ ownerId: schema.deals.ownerId }).from(schema.deals).where(eq(schema.deals.id, o.dealId)) : [];
    const [quote] = await tx.select({ ownerId: schema.quotes.ownerId }).from(schema.quotes).where(eq(schema.quotes.id, o.quoteId));

    const number = await takeInvoiceNumber(tx);
    const dueDate = dueDateFor(d.issueDate, d.termsDays);
    const [inv] = await tx
      .insert(schema.invoices)
      .values({
        sellerSnapshot: await sellerSnapshot(),
        number,
        orderId,
        dealId: o.dealId,
        companyId: o.companyId,
        issueDate: d.issueDate,
        supplyDate: o.deliveredOn ?? d.issueDate,
        termsDays: d.termsDays,
        dueDate,
        customerName: company.name,
        customerAddress,
        customerTrn: company.trn,
        customerRef: o.customerRef,
        notes: await getSetting("invoice_notes"),
        terms: await getSetting("invoice_terms"),
        vatPct: o.vatPct,
        subtotal: o.subtotal,
        vatAmount: o.vatAmount,
        total: o.total,
        createdBy: me.id,
      })
      .returning({ id: schema.invoices.id });
    // a project's lines are services; on a product sale each line is what the quote said
    const [dealKind] = o.dealId ? await tx.select({ kind: schema.deals.kind }).from(schema.deals).where(eq(schema.deals.id, o.dealId)) : [];
    const project = dealKind?.kind === "project";
    // a typed order line linked to an item now (Items only): the order line keeps the link too
    const linked = items.map((i) => ({ ...i, itemId: i.itemId ?? d.links[String(i.id)] ?? null }));
    const ruled = invoiceLinesRule(
      linked.map((i) => ({ ...i, lineKind: project ? ("service" as const) : i.lineKind })),
      { itemsOnly: await invoiceItemsOnly(tx, orgId), project },
    );
    // typed products become one-off items; the order line keeps the link, so an invoice issued again sells the same goods
    const sold = await invoiceOneOffs(tx, orgId, ruled.map((i) => ({ ...i, noCost: !project && !i.itemId && isDeliveryFee(i.description) })), { date: d.issueDate, dealId: o.dealId, orderId, invoiceId: inv.id, userId: me.id });
    // a line picked from the item list follows its item (goods are product sales, services service sales)
    const kinds = await lineItems(tx, sold.map((i) => i.itemId), orgId);
    for (const i of sold) if (i.itemId && !items.find((x) => x.id === i.id)?.itemId) await tx.update(schema.salesOrderItems).set({ itemId: i.itemId }).where(eq(schema.salesOrderItems.id, i.id));
    await tx.insert(schema.invoiceItems).values(
      sold.map((i, position) => ({ invoiceId: inv.id, position, description: i.description, qty: i.qty, unitPrice: i.unitPrice, lineKind: (!project && i.itemId && kinds.get(i.itemId)?.lineKind) || i.lineKind, taxCode: taxCodeForRate(o.vatPct), itemId: i.itemId, estCost: i.estCost, listPrice: i.listPrice, discountPct: i.discountPct, section: i.section, noCost: i.noCost, serials: i.itemId ? (d.serials[String(i.id)] ?? i.serials) : [] })),
    );
    await tx.update(schema.salesOrders).set({ status: "invoiced", termsDays: d.termsDays }).where(eq(schema.salesOrders.id, orderId));
    await tx.insert(schema.activities).values({
      type: "system",
      body: `Invoice ${number} issued: ${money(o.total)} with VAT, ${termsLabel(d.termsDays).toLowerCase()}, due ${dueDate}.`,
      dealId: o.dealId,
      companyId: o.companyId,
      userId: me.id,
    });
    await tx.insert(schema.tasks).values({
      title: collectTitle(number),
      notes: `${company.name}: ${money(o.total)} due ${dueDate}. Record the payment in Accounts when it arrives.`,
      dueDate,
      priority: "normal",
      assignedTo: deal?.ownerId ?? quote?.ownerId ?? o.createdBy ?? me.id,
      createdBy: me.id,
      relatedType: o.dealId ? "deal" : null,
      relatedId: o.dealId,
    });
    await postInvoiceDoc(tx, orgId, inv.id, me.id);
    await audit(tx, {
      userId: me.id,
      action: "invoice.issue",
      entity: "invoice",
      entityId: inv.id,
      summary: `${number} issued to ${company.name}: ${money(o.total)}`,
      after: { number, orderId, issueDate: d.issueDate, dueDate, subtotal: o.subtotal, vatAmount: o.vatAmount, total: o.total },
    });
    return { id: inv.id, number, dealId: o.dealId, companyId: o.companyId };
  });
  refresh({ ...result, orderId, invoiceId: result.id });
  revalidatePath("/tasks");
  return { id: result.id, number: result.number };
}

/**
 * Cancels an invoice with a credit note for the full amount (ZCN-year-0001). Only an invoice with no payments on it: void
 * the payments first. The order goes back to Delivered (Confirmed when it had no delivery note), so a corrected invoice can
 * be issued. `goodsBack` says whether the goods are coming back: if so their cost returns to stock, if not it stays a cost.
 */
export async function cancelInvoice(invoiceId: number, reason: string, opts: { goodsBack?: boolean; /** What happens to money already set against it. */ payments?: PaidInvoice } = {}) {
  const me = await assertFinance();
  const why = parseInput(z.string().trim().min(3, "Say why the invoice is cancelled").max(300), reason);
  const today = dubaiToday();
  const orgId = await currentOrgId();
  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).for("update");
    if (!inv) throw new UserError("That invoice no longer exists.");
    if (inv.status === "cancelled") throw new UserError("This invoice is already cancelled.");
    const a = schema.paymentAllocations;
    const paidBy = await tx.selectDistinct({ id: a.paymentId }).from(a).where(and(eq(a.invoiceId, invoiceId), isNull(a.voidedAt))).orderBy(a.paymentId);
    if (paidBy.length && inv.kind === "opening") throw new UserError("This invoice has payments. Void them or take them off the invoice first, then remove it.");
    if (paidBy.length && !opts.payments) throw new UserError("This invoice has payments: say whether the customer really paid, or the payment was a mistake too.");
    // never received: the receipts go with the invoice. Really received: the credit note below leaves the money as an advance
    const voided = [];
    if (opts.payments === "void") for (const p of paidBy) voided.push(await voidReceipt(tx, orgId, me.id, p.id, `${inv.number} cancelled: ${why}`.slice(0, 300), invoiceId));
    if (inv.kind === "opening") {
      await assertOpeningOpen(tx, orgId);
      // an opening balance entered by mistake: no credit note, as the tax invoice itself lives in Zoho
      await tx.update(schema.invoices).set({ status: "cancelled" }).where(eq(schema.invoices.id, invoiceId));
      await tx.insert(schema.activities).values({ type: "system", body: `Opening invoice ${inv.number} removed: ${why}`, companyId: inv.companyId, userId: me.id });
      await audit(tx, { userId: me.id, action: "invoice.cancel", entity: "invoice", entityId: invoiceId, summary: `Opening invoice ${inv.number} removed: ${why}`, before: { status: inv.status, total: inv.total } });
      return { inv, number: null, voided, dealId: null, orderId: null, companyId: inv.companyId, closed: await closeRequestsOnVoid(tx, ["invoice"], invoiceId, me.id) };
    }
    // everything still left on the invoice: the note also takes the order back and removes the collection task
    const { number } = await writeCreditNote(tx, orgId, me.id, inv, { date: today, reason: why, goodsBack: opts.goodsBack ?? true, lines: null });
    await tx.insert(schema.activities).values({
      type: "system",
      body: `Invoice ${inv.number} cancelled with credit note ${number}: ${why}`,
      dealId: inv.dealId,
      companyId: inv.companyId,
      userId: me.id,
    });
    await audit(tx, {
      userId: me.id,
      action: "invoice.cancel",
      entity: "invoice",
      entityId: invoiceId,
      summary: `${inv.number} cancelled with credit note ${number}: ${why}`,
      before: { status: inv.status, total: inv.total },
      after: { status: "cancelled", creditNote: number },
    });
    return { inv, number, voided, dealId: inv.dealId, orderId: inv.orderId, companyId: inv.companyId, closed: await closeRequestsOnVoid(tx, ["invoice"], invoiceId, me.id) };
  });
  await notifyClosed([...result.closed, ...result.voided.flatMap((v) => v.closed)]);
  await notifyVoided({ docType: "invoice", docId: invoiceId, number: result.inv.number, amount: result.inv.total, why, me });
  for (const v of result.voided) await notifyVoided({ docType: "receipt", docId: v.id, number: v.number, amount: v.amount, why, me });
  refresh({ dealId: result.dealId, orderId: result.orderId, companyId: result.companyId, invoiceId });
  revalidatePath("/tasks");
  return { creditNote: result.number };
}

const paymentSchema = z.object({
  paidOn: day,
  amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils),
  method: z.enum(["cash", "bank"]),
  reference: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(500).default(""),
  /** Which bank or cash account; left out, the default of the method. */
  bankAccountId: z.number().int().positive().nullable().optional(),
});
export type PaymentInput = z.input<typeof paymentSchema>;

const receiptSchema = paymentSchema.extend({
  companyId: z.number().int().positive("Pick the customer"),
  /** What it pays. Whatever is left of the amount is kept as an advance. */
  allocations: z.array(z.object({ invoiceId: z.number().int().positive(), amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils) })).max(200),
});
export type ReceiptInput = z.input<typeof receiptSchema>;

const closeCollectTask = (tx: Tx, invoiceNumber: string) =>
  tx
    .update(schema.tasks)
    .set({ status: "done", doneAt: new Date() })
    .where(and(eq(schema.tasks.status, "open"), eq(schema.tasks.title, collectTitle(invoiceNumber))));

/** Money set against an invoice so far (inside the transaction that holds its lock). */
async function allocatedTo(tx: Tx, invoiceId: number): Promise<number> {
  const a = schema.paymentAllocations;
  const [sum] = await tx.select({ paid: sql<number>`coalesce(sum(${a.amount}), 0)::float` }).from(a).where(and(eq(a.invoiceId, invoiceId), isNull(a.voidedAt)));
  return sum.paid;
}

/**
 * Saves money received and gives the receipt its number (ZRV-year-0001). It can pay one invoice, several or none: what is
 * left is an advance, kept for the customer until it is applied to an invoice. A fully paid invoice closes its collection task.
 */
async function saveReceipt(me: { id: number }, d: z.infer<typeof receiptSchema>) {
  const today = dubaiToday();
  if (d.paidOn > today) throw new UserError("The payment date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const amount = round2(d.amount);
  const wanted = d.allocations.map((x) => ({ invoiceId: x.invoiceId, amount: round2(x.amount) }));
  if (new Set(wanted.map((x) => x.invoiceId)).size !== wanted.length) throw new UserError("The same invoice is listed twice.");
  const setAgainst = fromMinor(sumMinor(wanted.map((x) => toMinor(x.amount))));
  if (toMinor(setAgainst) > toMinor(amount)) throw new UserError(`The invoices add up to ${money(setAgainst)}, more than the ${money(amount)} received.`);
  const year = Number(d.paidOn.slice(0, 4));
  const orgId = await currentOrgId();

  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [company] = await tx.select({ id: schema.companies.id, name: schema.companies.name }).from(schema.companies).where(eq(schema.companies.id, d.companyId));
    if (!company) throw new UserError("That customer no longer exists.");
    // locked in id order, so two receipts for the same invoices cannot block each other
    const invoices = wanted.length ? await tx.select().from(schema.invoices).where(inArray(schema.invoices.id, wanted.map((x) => x.invoiceId))).orderBy(asc(schema.invoices.id)).for("update") : [];
    const parts = [];
    for (const w of wanted) {
      const inv = invoices.find((i) => i.id === w.invoiceId);
      if (!inv) throw new UserError("That invoice no longer exists.");
      if (inv.companyId !== d.companyId) throw new UserError(`Invoice ${inv.number} belongs to another customer.`);
      if (inv.status === "cancelled") throw new UserError(`Invoice ${inv.number} was cancelled.`);
      if (d.paidOn < inv.issueDate) throw new UserError(wanted.length === 1 ? "The payment date cannot be before the invoice date." : `The payment date cannot be before the date of invoice ${inv.number}.`);
      const paid = await allocatedTo(tx, inv.id);
      const problem = checkPaymentAmount(w.amount, invoiceState(inv, paid, today).balance);
      if (problem) throw new UserError(wanted.length === 1 ? problem : `${inv.number}: ${problem}`);
      parts.push({ inv, amount: w.amount, after: invoiceState(inv, paid + w.amount, today) });
    }
    await assertInLedgerPeriod(tx, orgId, d.paidOn);
    const { seq, number } = await takeReceiptNumber(tx, year);
    const [p] = await tx
      .insert(schema.payments)
      .values({
        sellerSnapshot: await sellerSnapshot(),
        year,
        seq,
        number,
        companyId: d.companyId,
        paidOn: d.paidOn,
        amount,
        method: d.method,
        bankAccountId: await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method),
        reference: d.reference,
        notes: d.notes,
        createdBy: me.id,
      })
      .returning({ id: schema.payments.id });
    if (parts.length) await tx.insert(schema.paymentAllocations).values(parts.map((x) => ({ paymentId: p.id, invoiceId: x.inv.id, amount: x.amount, appliedOn: d.paidOn, createdBy: me.id })));
    await postReceiptDoc(tx, orgId, p.id, me.id);
    const how = `by ${methodLabel(d.method).toLowerCase()}${d.reference ? ` (${d.reference})` : ""}`;
    for (const x of parts) {
      if (x.after.key === "paid") await closeCollectTask(tx, x.inv.number);
      await tx.insert(schema.activities).values({
        type: "system",
        body: `Payment ${number} received for invoice ${x.inv.number}: ${money(x.amount)} ${how}. ${x.after.key === "paid" ? "Invoice fully paid." : `Still owed: ${money(x.after.balance)}.`}`,
        dealId: x.inv.dealId,
        companyId: x.inv.companyId,
        userId: me.id,
      });
    }
    const advance = fromMinor(toMinor(amount) - toMinor(setAgainst));
    if (advance > 0) await tx.insert(schema.activities).values({ type: "system", body: `Advance ${number} received: ${money(advance)} ${how}, kept until it is applied to an invoice.`, companyId: d.companyId, userId: me.id });
    await audit(tx, {
      userId: me.id,
      action: "payment.record",
      entity: "payment",
      entityId: p.id,
      summary: `${number}: ${money(amount)} from ${company.name} by ${d.method}${parts.length ? `, for ${parts.map((x) => x.inv.number).join(", ")}` : ""}${advance > 0 ? `, advance ${money(advance)}` : ""}`,
      after: { number, companyId: d.companyId, paidOn: d.paidOn, amount, advance, method: d.method, reference: d.reference, allocations: wanted },
    });
    return { id: p.id, number, advance, parts };
  });
  revalidatePath("/tasks");
  refresh({ companyId: d.companyId });
  for (const x of result.parts) refresh({ dealId: x.inv.dealId, orderId: x.inv.orderId, invoiceId: x.inv.id });
  return { id: result.id, number: result.number, advance: result.advance, fullyPaid: result.parts.length > 0 && result.parts.every((x) => x.after.key === "paid") };
}

/** Money received for one invoice, full or part (the invoice page). */
export async function recordPayment(invoiceId: number, input: PaymentInput) {
  const me = await assertFinance();
  const d = parseInput(paymentSchema, input);
  const [inv] = await db.select({ companyId: schema.invoices.companyId }).from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv) throw new UserError("That invoice no longer exists.");
  const r = await saveReceipt(me, { ...d, companyId: inv.companyId, allocations: [{ invoiceId, amount: d.amount }] });
  return { id: r.id, number: r.number, fullyPaid: r.fullyPaid };
}

/** A new receipt: pick the customer, tick the invoices it pays and split the amount. What is left stays as an advance. */
export async function createReceipt(input: ReceiptInput) {
  const me = await assertFinance();
  return saveReceipt(me, parseInput(receiptSchema, input));
}

const applySchema = z.object({
  paymentId: z.number().int().positive(),
  invoiceId: z.number().int().positive(),
  amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils),
  appliedOn: day,
});

/** Sets an advance (what is left of a receipt) against an invoice of the same customer, on the day it is applied. */
export async function applyAdvance(input: z.input<typeof applySchema>) {
  const me = await assertFinance();
  const d = parseInput(applySchema, input);
  const today = dubaiToday();
  if (d.appliedOn > today) throw new UserError("The date cannot be in the future.");
  const amount = round2(d.amount);
  const orgId = await currentOrgId();
  const a = schema.paymentAllocations;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, d.paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided.");
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, d.invoiceId)).for("update");
    if (!inv) throw new UserError("That invoice no longer exists.");
    if (inv.companyId !== p.companyId) throw new UserError(`Invoice ${inv.number} belongs to another customer.`);
    if (inv.status === "cancelled") throw new UserError(`Invoice ${inv.number} was cancelled.`);
    if (d.appliedOn < inv.issueDate || d.appliedOn < p.paidOn) throw new UserError("The date cannot be before the invoice or the payment.");
    await assertInLedgerPeriod(tx, orgId, d.appliedOn);
    const [{ used }] = await tx.select({ used: sql<number>`coalesce(sum(${a.amount}), 0)::float` }).from(a).where(and(eq(a.paymentId, p.id), isNull(a.voidedAt)));
    const [{ refunded }] = await tx.select({ refunded: sql<number>`coalesce(sum(${schema.advanceRefunds.amount}), 0)::float` }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.paymentId, p.id), isNull(schema.advanceRefunds.voidedAt)));
    const left = fromMinor(toMinor(p.amount) - toMinor(used) - toMinor(refunded));
    if (toMinor(amount) > toMinor(left)) throw new UserError(`Only ${money(left)} of ${p.number} is left to apply.`);
    const paid = await allocatedTo(tx, inv.id);
    const problem = checkPaymentAmount(amount, invoiceState(inv, paid, today).balance);
    if (problem) throw new UserError(problem);
    const [row] = await tx.insert(a).values({ paymentId: p.id, invoiceId: inv.id, amount, appliedOn: d.appliedOn, createdBy: me.id }).returning({ id: a.id });
    await postAllocationDoc(tx, orgId, row.id, me.id);
    const after = invoiceState(inv, paid + amount, today);
    if (after.key === "paid") await closeCollectTask(tx, inv.number);
    await tx.insert(schema.activities).values({ type: "system", body: `Advance ${p.number} applied to invoice ${inv.number}: ${money(amount)}. ${after.key === "paid" ? "Invoice fully paid." : `Still owed: ${money(after.balance)}.`}`, dealId: inv.dealId, companyId: inv.companyId, userId: me.id });
    await audit(tx, { userId: me.id, action: "payment.apply", entity: "payment", entityId: p.id, summary: `${money(amount)} of ${p.number} applied to ${inv.number}`, after: { allocationId: row.id, invoiceId: inv.id, amount, appliedOn: d.appliedOn } });
    return { allocationId: row.id, dealId: inv.dealId, orderId: inv.orderId, companyId: inv.companyId, invoiceId: inv.id };
  });
  refresh(r);
  revalidatePath("/tasks");
  return { allocationId: r.allocationId };
}

/**
 * Takes a receipt's money off one invoice: the invoice is owed again and the money stays with us as an advance, for
 * another invoice. Also what is needed before cancelling an invoice that was paid.
 */
export async function removeAllocation(allocationId: number, reason: string) {
  const me = await assertFinance();
  const why = parseInput(z.string().trim().min(3, "Say why it is taken off").max(300), reason);
  const orgId = await currentOrgId();
  const a = schema.paymentAllocations;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [row] = await tx.select().from(a).where(eq(a.id, allocationId)).for("update");
    if (!row) throw new UserError("That payment no longer exists.");
    if (row.voidedAt) throw new UserError("This payment is already off the invoice.");
    const [[p], [inv]] = await Promise.all([tx.select().from(schema.payments).where(eq(schema.payments.id, row.paymentId)), tx.select().from(schema.invoices).where(eq(schema.invoices.id, row.invoiceId))]);
    await assertInLedgerPeriod(tx, orgId, row.appliedOn);
    await tx.update(a).set({ voidedAt: new Date() }).where(eq(a.id, allocationId));
    await postAllocationRemoved(tx, orgId, allocationId, why, me.id);
    await tx.insert(schema.activities).values({ type: "system", body: `${money(row.amount)} of ${p.number} taken off invoice ${inv.number}, kept as an advance: ${why}`, dealId: inv.dealId, companyId: inv.companyId, userId: me.id });
    await audit(tx, { userId: me.id, action: "payment.unapply", entity: "payment", entityId: p.id, summary: `${money(row.amount)} of ${p.number} taken off ${inv.number}: ${why}`, before: { allocationId, invoiceId: inv.id, amount: row.amount } });
    return { dealId: inv.dealId, orderId: inv.orderId, companyId: inv.companyId, invoiceId: inv.id };
  });
  refresh(r);
}

/** A payment entered by mistake is voided (kept, crossed out) with a reason; every invoice it paid is owed again. */
export async function voidPayment(paymentId: number, reason: string) {
  const me = await assertFinance();
  const why = parseInput(z.string().trim().min(3, "Say why the payment is voided").max(300), reason);
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    return voidReceipt(tx, orgId, me.id, paymentId, why);
  });
  await notifyClosed(r.closed);
  await notifyVoided({ docType: "receipt", docId: paymentId, number: r.number, amount: r.amount, why, me });
  refresh({ companyId: r.companyId });
  for (const x of r.live) refresh({ dealId: x.dealId, orderId: x.orderId, invoiceId: x.invoiceId });
}

/** Voids a receipt inside the caller's transaction. With `onlyInvoice` (cancelled with it), one that also pays another invoice is refused. */
async function voidReceipt(tx: Tx, orgId: number, userId: number, paymentId: number, why: string, onlyInvoice?: number) {
  const a = schema.paymentAllocations;
  const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId)).for("update");
  if (!p) throw new UserError("That payment no longer exists.");
  if (p.voidedAt) throw new UserError("This payment is already voided.");
  await assertInLedgerPeriod(tx, orgId, p.paidOn);
  const live = await tx
    .select({ amount: a.amount, invoiceId: a.invoiceId, number: schema.invoices.number, dealId: schema.invoices.dealId, orderId: schema.invoices.orderId, companyId: schema.invoices.companyId })
    .from(a)
    .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
    .where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
  const other = onlyInvoice ? live.find((x) => x.invoiceId !== onlyInvoice) : undefined;
  if (other) throw new UserError(`${p.number} also pays ${other.number}. Keep the money as an advance, or correct that receipt first.`);
  // the same moment on both, so the receipt can still show what it had paid
  const now = new Date();
  const [refund] = await tx.select({ number: schema.advanceRefunds.number }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.paymentId, paymentId), isNull(schema.advanceRefunds.voidedAt))).limit(1);
  if (refund) throw new UserError(`Part of this payment was refunded (${refund.number}). Void that refund first.`);
  await tx.update(schema.payments).set({ voidedAt: now, voidReason: why }).where(eq(schema.payments.id, paymentId));
  await tx.update(a).set({ voidedAt: now }).where(and(eq(a.paymentId, paymentId), isNull(a.voidedAt)));
  await reversePayment(tx, orgId, paymentId, `payment ${p.number} voided: ${why}`, userId);
  for (const x of live) {
    await tx.insert(schema.activities).values({ type: "system", body: `Payment ${p.number} (${money(x.amount)}) on invoice ${x.number} voided: ${why}`, dealId: x.dealId, companyId: x.companyId, userId });
  }
  if (!live.length) await tx.insert(schema.activities).values({ type: "system", body: `Advance ${p.number} (${money(p.amount)}) voided: ${why}`, companyId: p.companyId, userId });
  await audit(tx, {
    userId,
    action: "payment.void",
    entity: "payment",
    entityId: paymentId,
    summary: `${p.number} (${money(p.amount)}) voided: ${why}`,
    before: { amount: p.amount, paidOn: p.paidOn, allocations: live.map((x) => ({ invoiceId: x.invoiceId, amount: x.amount })) },
    after: { voided: true, reason: why },
  });
  return { id: p.id, number: p.number, amount: p.amount, companyId: p.companyId, live, closed: await closeRequestsOnVoid(tx, ["receipt"], paymentId, userId) };
}

const invoiceLineSchema = z.object({
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty2),
  unitPrice: z.number().min(0, "Price cannot be below zero").max(1e10).transform(toFils),
  lineKind: z.enum(["product", "service"]).default("product"),
  /** VAT code of the line; left out, what the invoice's rate means. */
  taxCode: z.enum(SALES_TAX_CODES).optional(),
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
  /** Our expected cost per unit, from the quote line. */
  estCost: z.number().min(0).max(1e10).nullable().optional(),
  /** The price before a discount, and the discount (the unit price is after it). */
  listPrice: z.number().min(0).max(1e10).nullable().optional(),
  discountPct: z.number().min(0).max(99.99).nullable().optional(),
  /** The heading it prints under. */
  section: z.string().trim().max(200).default(""),
  /** No supplier bill will come for this line (setNoCost). */
  noCost: z.boolean().optional(),
  /** Serial numbers sold on this line (items with serials). */
  serials: z.array(z.string().trim().min(1).max(80)).max(1000).default([]),
});

const directInvoiceSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  issueDate: day,
  supplyDate: day.nullable().optional(),
  termsDays: z.number().int().min(BANK_TRANSFER_TERMS).max(365),
  customerAddress: z.string().trim().max(500).default(""),
  customerRef: z.string().trim().max(60).default(""),
  /** Printed under the totals. Left out: the invoice_notes / invoice_terms settings (new), or unchanged (edit). */
  notes: z.string().trim().max(1000).optional(),
  terms: z.string().trim().max(4000).optional(),
  vatPct: z.number().min(0).max(100),
  /** The quote it is made from, if any. */
  quoteId: z.number().int().positive().nullable().optional(),
  /** A product sale, or a project's invoice (which may carry typed service lines). */
  kind: z.enum(["product", "project"]).default("product"),
  /** The CRM deal it is for (optional for a product sale; the project, for a project invoice). */
  dealId: z.number().int().positive().nullable().optional(),
  /** Part of a project's agreed amount, such as a 50% advance: its quote can be invoiced again for the rest. */
  stage: z.boolean().optional(),
  lines: z.array(invoiceLineSchema).min(1, "Add at least one line").max(300),
  ...editorFields,
});
export type DirectInvoiceInput = z.input<typeof directInvoiceSchema>;

/** The rows of an invoice's lines. A line picked from the item list follows its item (goods are product sales, services service sales); a project's are all services. */
async function invoiceLineRows(tx: Tx, orgId: number, invoiceId: number, project: boolean, lines: readonly (Omit<z.infer<typeof invoiceLineSchema>, "taxCode"> & { taxCode: string })[]) {
  const kinds = await lineItems(tx, lines.map((l) => l.itemId), orgId);
  return lines.map((l, position) => ({ invoiceId, position, description: l.description, qty: l.qty, unitPrice: round2(l.unitPrice), lineKind: (!project && l.itemId && kinds.get(l.itemId)?.lineKind) || l.lineKind, taxCode: l.taxCode, itemId: l.itemId ?? null, estCost: l.estCost ?? null, ...discountFields(l), section: l.section, noCost: !l.itemId && !!l.noCost, serials: l.itemId ? l.serials : [] }));
}

/**
 * A tax invoice with no sales order: typed directly, or made from a quote. The same rules and number series as an invoice
 * made from an order, and it posts to the ledger the same way.
 */
export async function createInvoice(input: DirectInvoiceInput) {
  const me = await assertFinance();
  const parsed = directInvoiceSchema.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Check the invoice.");
  const d = parsed.data;
  if (d.issueDate > dubaiToday()) throw new UserError("The invoice date cannot be in the future.");
  if (!(await getSetting("quote_trn")).trim()) throw new UserError("Add our TRN in Admin › Settings › Company & branding first: a tax invoice must show it.");
  const coded = d.lines.map((l) => ({ ...l, taxCode: l.taxCode ?? taxCodeForRate(d.vatPct) }));
  const t = docTax(coded.map((l) => ({ net: lineTotal(l), code: l.taxCode })));
  if (t.total <= 0) throw new UserError("The invoice total must be above zero.");
  const orgId = await currentOrgId();

  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await consumeDraft(tx, me.id, d.draftId);
    await assertInLedgerPeriod(tx, orgId, d.issueDate);
    const [company] = await tx.select().from(schema.companies).where(eq(schema.companies.id, d.companyId));
    if (!company) throw new UserError("That customer no longer exists.");
    const customerAddress = d.customerAddress || company.address || (company.emirate ? `${company.emirate}, United Arab Emirates` : "");
    if (!customerAddress) throw new UserError(`Add ${company.name}'s billing address before issuing the invoice.`);
    const badTrn = trnProblem(company.trn);
    if (badTrn) throw new UserError(`${badTrn} Fix it in the customer's billing details before issuing the invoice.`);

    let quote: typeof schema.quotes.$inferSelect | null = null;
    if (d.quoteId) {
      const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, d.quoteId)).for("update");
      if (!q) throw new UserError("That quote no longer exists.");
      if (q.companyId !== d.companyId) throw new UserError(`Quote ${q.number} is for another customer.`);
      if (q.status === "rejected") throw new UserError("This quote was rejected. Set it back to Sent first if the customer changed their mind.");
      const [order] = await tx.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, q.id), ne(schema.salesOrders.status, "cancelled")));
      if (order) throw new UserError(`This quote is already order ${order.number}: make the invoice from the order.`);
      const live = await tx.select({ number: schema.invoices.number, stage: schema.invoices.stage }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, q.id), ne(schema.invoices.status, "cancelled")));
      const whole = live.find((i) => !i.stage);
      if (whole) throw new UserError(`This quote is already invoice ${whole.number}.`);
      if (live.length && !d.stage) throw new UserError(`Part of this quote is already invoiced (${live.map((i) => i.number).join(", ")}): invoice the rest as a part.`);
      quote = q;
    }
    // the deal: the quote's, or the one picked on the form; the sale is won now
    if (quote?.dealId && d.dealId && d.dealId !== quote.dealId) throw new UserError(`Quote ${quote.number} belongs to another deal.`);
    const dealId = quote?.dealId ?? d.dealId ?? null;
    const [deal] = dealId ? await tx.select().from(schema.deals).where(and(eq(schema.deals.id, dealId), dealVisible(await currentViewer(true), schema.deals.id))).for("update") : [];
    if (dealId && !deal) throw new UserError("That deal no longer exists, or is not yours to invoice.");
    if (deal && deal.companyId !== d.companyId) throw new UserError(`The deal "${deal.title}" is for another customer.`);
    const project = deal?.kind === "project";
    if (!quote && d.kind === "project" && !project) throw new UserError("Pick the project this invoice is for.");
    if (!quote && d.kind === "product" && project) throw new UserError(`"${deal!.title}" is a project: switch the invoice to Project.`);
    if (d.stage) {
      if (!project) throw new UserError("Only a project is invoiced in parts.");
      // an open order would invoice the whole amount again
      const [order] = await tx.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.dealId, deal.id), inArray(schema.salesOrders.status, ["open", "delivered"])));
      if (order) throw new UserError(`This project has sales order ${order.number}: invoice the order, or cancel it to invoice in parts.`);
    }
    const ruled = invoiceLinesRule(coded, { itemsOnly: await invoiceItemsOnly(tx, orgId), project });

    const number = await takeInvoiceNumber(tx);
    const dueDate = dueDateFor(d.issueDate, d.termsDays);
    const [inv] = await tx
      .insert(schema.invoices)
      .values({
        sellerSnapshot: await sellerSnapshot(),
        number,
        quoteId: quote?.id ?? null,
        dealId,
        stage: !!d.stage,
        companyId: d.companyId,
        issueDate: d.issueDate,
        supplyDate: d.supplyDate ?? d.issueDate,
        termsDays: d.termsDays,
        dueDate,
        customerName: company.name,
        customerAddress,
        customerTrn: company.trn,
        customerRef: d.customerRef,
        notes: d.notes ?? (await getSetting("invoice_notes")),
        terms: d.terms ?? (await getSetting("invoice_terms")),
        vatPct: t.vatPct,
        subtotal: t.subtotal,
        vatAmount: t.vat,
        total: t.total,
        createdBy: me.id,
      })
      .returning({ id: schema.invoices.id });
    const taken = await takeOverBills(tx, { id: inv.id, companyId: d.companyId, quoteId: quote?.id ?? null, dealId, total: t.total });
    const sold = await invoiceOneOffs(tx, orgId, ruled, { date: d.issueDate, dealId, invoiceId: inv.id, userId: me.id });
    await tx.insert(schema.invoiceItems).values(await invoiceLineRows(tx, orgId, inv.id, project, sold));
    // the same acceptance rule as the quote page (lib/quote-accept.ts): other open quotes rejected, deal Won
    const accepted = quote ? (await acceptQuote(tx, { quoteId: quote.id, userId: me.id, via: `invoice ${number}` })).changed : false;
    // invoiced against a deal with no quote: the deal is won by this invoice
    if (deal && !quote?.dealId && deal.stage !== "won") {
      await tx.update(schema.deals).set({ stage: "won", stageChangedAt: new Date(), closedAt: new Date(), lostReason: "", valueAed: deal.valueAed ?? t.subtotal, followUpAt: null, nextStep: "" }).where(eq(schema.deals.id, deal.id));
      await tx.insert(schema.activities).values({ type: "stage", body: `Moved from ${stageLabel(deal.stage)} to Won: invoiced ${number} (${money(t.total)}).`, dealId: deal.id, companyId: d.companyId, userId: me.id });
    }
    await tx.insert(schema.activities).values({
      type: "system",
      body: `Invoice ${number} issued${quote ? ` from quote ${quote.number}` : ""}: ${money(t.total)} with VAT, ${termsLabel(d.termsDays).toLowerCase()}, due ${dueDate}.${taken ? ` ${taken}` : ""}`,
      dealId,
      companyId: d.companyId,
      userId: me.id,
    });
    await tx.insert(schema.tasks).values({
      title: collectTitle(number),
      notes: `${company.name}: ${money(t.total)} due ${dueDate}. Record the payment in Accounts when it arrives.`,
      dueDate,
      priority: "normal",
      assignedTo: deal?.ownerId ?? quote?.ownerId ?? company.ownerId ?? me.id,
      createdBy: me.id,
      relatedType: dealId ? "deal" : null,
      relatedId: dealId,
    });
    await postInvoiceDoc(tx, orgId, inv.id, me.id);
    await audit(tx, {
      userId: me.id,
      action: "invoice.issue",
      entity: "invoice",
      entityId: inv.id,
      summary: `${number} issued to ${company.name}${quote ? ` from ${quote.number}` : ""}: ${money(t.total)}`,
      after: { number, quoteId: quote?.id ?? null, dealId, issueDate: d.issueDate, dueDate, subtotal: t.subtotal, vatAmount: t.vat, total: t.total },
    });
    return { id: inv.id, number, dealId, quoteId: quote?.id ?? null, accepted, taken };
  });
  if (result.accepted && result.quoteId) await quoteDecided(result.quoteId, "accepted", me.id);
  refresh({ dealId: result.dealId, invoiceId: result.id, companyId: d.companyId });
  revalidatePath("/tasks");
  if (result.quoteId) revalidatePath("/sales", "layout");
  return { id: result.id, number: result.number, note: result.taken };
}

/**
 * A direct invoice issued again after a cancelled one takes over the supplier bills bought for it, or their cost would stay
 * with the cancelled invoice. The cancelled one is found by its quote and deal; with no quote, by the same customer, deal
 * and total. Says what moved, in words.
 */
async function takeOverBills(tx: Tx, inv: { id: number; companyId: number; quoteId: number | null; dealId: number | null; total: number }): Promise<string | null> {
  const i = schema.invoices;
  const b = schema.bills;
  const [old] = await tx
    .select({ id: i.id, number: i.number })
    .from(i)
    .where(
      and(
        eq(i.companyId, inv.companyId),
        eq(i.kind, "sale"),
        eq(i.status, "cancelled"),
        isNull(i.orderId),
        inv.quoteId ? eq(i.quoteId, inv.quoteId) : and(isNull(i.quoteId), eq(i.total, inv.total)),
        inv.dealId ? eq(i.dealId, inv.dealId) : isNull(i.dealId),
        sql`EXISTS (SELECT 1 FROM bills x WHERE x.invoice_id = invoices.id AND x.status <> 'void')`,
      ),
    )
    .orderBy(desc(i.id))
    .limit(1);
  if (!old) return null;
  const moved = await tx.update(b).set({ invoiceId: inv.id }).where(and(eq(b.invoiceId, old.id), ne(b.status, "void"))).returning({ number: b.number });
  return `Supplier ${moved.length === 1 ? "bill" : "bills"} ${moved.map((m) => m.number).join(", ")} moved here from cancelled ${old.number}.`;
}

/** Why a saved document is edited (shown in its History), and the change request it carries out, if any. */
const editSchema = z.object({
  reason: z.string().trim().min(3, "Say why it is changed").max(300),
  requestId: z.number().int().positive().nullable().optional(),
});

const invoiceEditSchema = directInvoiceSchema.omit({ quoteId: true, kind: true, dealId: true, stage: true }).extend(editSchema.shape).extend({
  /** The customer was corrected while editing: the invoice takes the name and TRN on their record now. */
  updateCustomer: z.boolean().optional(),
});
export type InvoiceEditInput = z.input<typeof invoiceEditSchema>;

/** What an invoice says, for its History (before and after an edit). */
function invoiceSnapshot(inv: typeof schema.invoices.$inferSelect, lines: { description: string; qty: number; unitPrice: number; taxCode: string; lineKind: string }[]) {
  return {
    customer: inv.customerName,
    customerTrn: inv.customerTrn,
    customerAddress: inv.customerAddress,
    customerRef: inv.customerRef,
    notes: inv.notes,
    terms: inv.terms,
    issueDate: inv.issueDate,
    supplyDate: inv.supplyDate,
    termsDays: inv.termsDays,
    dueDate: inv.dueDate,
    lines: lines.map((l) => `${l.description} · ${l.qty} × ${money(l.unitPrice)} · ${l.taxCode}${l.lineKind === "service" ? " · service" : ""}`),
    subtotal: inv.subtotal,
    vatAmount: inv.vatAmount,
    total: inv.total,
  };
}

/**
 * Anyone with Accounts corrects an issued invoice: customer, dates, terms, lines and VAT. It keeps its number; what it posted is
 * reversed (":edit") and posted again, and its History keeps what it said before. Refused once money or a credit note
 * would no longer fit, later stock movements depend on a changed line, or the period is closed.
 */
export async function updateInvoice(invoiceId: number, input: InvoiceEditInput) {
  const me = await assertFinance();
  const d = parseInput(invoiceEditSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The invoice date cannot be in the future.");
  const coded = d.lines.map((l) => ({ ...l, taxCode: l.taxCode ?? taxCodeForRate(d.vatPct) }));
  const t = docTax(coded.map((l) => ({ net: lineTotal(l), code: l.taxCode })));
  if (t.total <= 0) throw new UserError("The invoice total must be above zero.");
  const today = dubaiToday();
  const orgId = await currentOrgId();

  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).for("update");
    if (!inv) throw new UserError("That invoice no longer exists.");
    if (inv.status === "cancelled") throw new UserError("This invoice is cancelled: it cannot be edited.");
    await assertSameVersion(tx, "invoice", inv.id, d.version);
    await consumeDraft(tx, me.id, d.draftId);
    if (inv.kind === "opening") throw new UserError("An opening invoice from Zoho is not edited: remove it and enter it again.");
    if (inv.creditedTotal > 0) throw new UserError("This invoice has a credit note. Edits would no longer match it: issue another credit note, or cancel the invoice and issue a corrected one.");
    await assertEditableDates(tx, orgId, [inv.issueDate, d.issueDate]);

    const a = schema.paymentAllocations;
    const allocations = await tx.select({ amount: a.amount, appliedOn: a.appliedOn }).from(a).where(and(eq(a.invoiceId, inv.id), isNull(a.voidedAt)));
    const paid = fromMinor(sumMinor(allocations.map((x) => toMinor(x.amount))));
    if (toMinor(t.total) < toMinor(paid)) throw new UserError(`${money(paid)} is already paid against this invoice, more than the new total of ${money(t.total)}. Take a payment off the invoice first.`);
    const early = allocations.find((x) => x.appliedOn < d.issueDate);
    if (early) throw new UserError(`A payment on it is dated ${longDay(early.appliedOn)}, before the new invoice date.`);

    let company = { name: inv.customerName, trn: inv.customerTrn, address: "" };
    const other = d.companyId !== inv.companyId;
    if (other || d.updateCustomer) {
      if (other && (inv.orderId || inv.quoteId)) throw new UserError("This invoice was made from an order or a quote: its customer cannot change. Cancel it and issue a new one.");
      if (other && allocations.length) throw new UserError("Payments are set against this invoice: take them off before changing the customer.");
      const [c] = await tx.select().from(schema.companies).where(eq(schema.companies.id, d.companyId));
      if (!c) throw new UserError("That customer no longer exists.");
      const badTrn = trnProblem(c.trn);
      if (badTrn) throw new UserError(`${badTrn} Fix it in the customer's billing details first.`);
      company = { name: c.name, trn: c.trn, address: c.address || (c.emirate ? `${c.emirate}, United Arab Emirates` : "") };
    }
    const customerAddress = d.customerAddress || company.address || inv.customerAddress;
    if (!customerAddress) throw new UserError("A tax invoice needs the customer's address.");

    const oldLines = await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id));
    const before = invoiceSnapshot(inv, oldLines);
    const dueDate = dueDateFor(d.issueDate, d.termsDays);
    const supplyDate = d.supplyDate ?? (inv.supplyDate === inv.issueDate ? d.issueDate : inv.supplyDate);
    const [updated] = await tx
      .update(schema.invoices)
      .set({ companyId: d.companyId, customerName: company.name, customerTrn: company.trn, customerAddress, customerRef: d.customerRef, ...(d.notes !== undefined ? { notes: d.notes } : {}), ...(d.terms !== undefined ? { terms: d.terms } : {}), issueDate: d.issueDate, supplyDate, termsDays: d.termsDays, dueDate, vatPct: t.vatPct, subtotal: t.subtotal, vatAmount: t.vat, total: t.total })
      .where(eq(schema.invoices.id, inv.id))
      .returning();
    await tx.delete(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id));
    const [dealKind] = inv.dealId ? await tx.select({ kind: schema.deals.kind }).from(schema.deals).where(eq(schema.deals.id, inv.dealId)) : [];
    const project = dealKind?.kind === "project";
    const ruled = invoiceLinesRule(coded, { itemsOnly: await invoiceItemsOnly(tx, orgId), project });
    // a project invoice saved before all its lines became services keeps its items under Sales, products
    const asBefore = oldLines.some((l) => l.itemId && l.lineKind === "product");
    const newLines = await invoiceLineRows(tx, orgId, inv.id, project && !asBefore, await invoiceOneOffs(tx, orgId, ruled, { date: d.issueDate, dealId: inv.dealId, orderId: inv.orderId, invoiceId: inv.id, userId: me.id, old: oldLines }));
    await tx.insert(schema.invoiceItems).values(newLines);

    // the ledger: what it posted undone as an edit, then posted again as it is now
    await reverseDocument(tx, orgId, "invoice", inv.id, `invoice ${inv.number} edited: ${d.reason}`, me.id, { edit: true });
    await editInvoiceStock(tx, orgId, inv.id, `invoice ${inv.number} edited: ${d.reason}`, me.id);
    await postInvoiceDoc(tx, orgId, inv.id, me.id);

    // the collection task follows the new due date and total
    const state = invoiceState(updated, paid, today);
    if (state.key === "paid") await closeCollectTask(tx, inv.number);
    else
      await tx
        .update(schema.tasks)
        .set({ dueDate, notes: `${company.name}: ${money(t.total)} due ${dueDate}. Record the payment in Accounts when it arrives.` })
        .where(and(eq(schema.tasks.status, "open"), eq(schema.tasks.title, collectTitle(inv.number))));
    await tx.insert(schema.activities).values({ type: "system", body: `Invoice ${inv.number} edited: ${d.reason}`, dealId: inv.dealId, companyId: d.companyId, userId: me.id });
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "invoice", docId: inv.id, docNumber: inv.number, reason: d.reason, before, after: invoiceSnapshot(updated, newLines), requestId: d.requestId });
    return { inv, done };
  });
  if (result.done.request) await notifyDecided({ requestId: result.done.request.id, requestedBy: result.done.request.requestedBy, docType: "invoice", docId: invoiceId, docNumber: result.inv.number, approved: true, actorId: me.id });
  refresh({ dealId: result.inv.dealId, orderId: result.inv.orderId, invoiceId, companyId: d.companyId });
  if (d.companyId !== result.inv.companyId) refresh({ companyId: result.inv.companyId });
  revalidatePath("/tasks");
  return { id: invoiceId, number: result.inv.number };
}

/**
 * A sold line no supplier bill will come for (a delivery fee, work by our own staff): it stops waiting for a cost. Only
 * while it has none, and never for an item from the list: that one is bought or counted.
 */
export async function setNoCost(invoiceId: number, lineId: number) {
  const me = await assertFinance();
  const orgId = await currentOrgId();
  const inv = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const L = schema.invoiceItems;
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).for("update");
    const [line] = await tx.select({ id: L.id, description: L.description, qty: L.qty, lineKind: L.lineKind, itemId: L.itemId, noCost: L.noCost, oneOff: schema.items.oneOff }).from(L).leftJoin(schema.items, eq(schema.items.id, L.itemId)).where(and(eq(L.id, lineId), eq(L.invoiceId, invoiceId)));
    if (!inv || !line || inv.status === "cancelled" || inv.kind !== "sale") throw new UserError("That invoice changed meanwhile. Reload the page.");
    if (line.noCost || line.lineKind === "service") return inv;
    if (line.itemId) {
      if (!line.oneOff) throw new UserError("This line is an item from your list: enter its supplier bill, or count the stock.");
      const M = schema.stockMoves;
      const [waits] = await tx.select({ qty: sql<number>`coalesce(sum(${M.uncostedQty}), 0)::float` }).from(M).where(and(eq(M.organizationId, orgId), eq(M.sourceType, "invoice"), eq(M.sourceId, invoiceId), eq(M.sourceLineId, lineId), eq(M.kind, "sale")));
      if (waits.qty < line.qty) throw new UserError("Part of this line already has a supplier bill.");
      await assertEditableDates(tx, orgId, [inv.issueDate]);
    }
    await tx.update(L).set({ noCost: true, itemId: null, serials: [] }).where(eq(L.id, lineId));
    if (line.itemId) await editInvoiceStock(tx, orgId, invoiceId, `${inv.number}: no supplier bill for "${line.description.slice(0, 60)}"`, me.id);
    await audit(tx, { userId: me.id, action: "invoice.no_cost", entity: "invoice", entityId: invoiceId, summary: `${inv.number}: no supplier bill will come for "${line.description.slice(0, 80)}"`, before: { lineId, itemId: line.itemId } });
    return inv;
  });
  refresh({ dealId: inv.dealId, orderId: inv.orderId, invoiceId, companyId: inv.companyId });
}

const receiptEditSchema = paymentSchema.extend(editSchema.shape);
export type ReceiptEditInput = z.input<typeof receiptEditSchema>;

/**
 * Corrects a saved receipt: date, amount, cash or bank, account, reference and note. What it paid stays (take
 * money off an invoice or apply it with the existing buttons); the amount cannot go below what it already paid or
 * refunded. Refused once part of it was taken off an invoice (that left its own entry) or the period is closed.
 */
export async function updateReceipt(paymentId: number, input: ReceiptEditInput) {
  const me = await assertFinance();
  const d = parseInput(receiptEditSchema, input);
  if (d.paidOn > dubaiToday()) throw new UserError("The payment date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const amount = round2(d.amount);
  const orgId = await currentOrgId();
  const a = schema.paymentAllocations;

  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided: it cannot be edited.");
    await assertEditableDates(tx, orgId, [p.paidOn, d.paidOn]);
    const allocs = await tx
      .select({ id: a.id, amount: a.amount, appliedOn: a.appliedOn, voidedAt: a.voidedAt, invoiceNumber: schema.invoices.number, issueDate: schema.invoices.issueDate, dealId: schema.invoices.dealId, orderId: schema.invoices.orderId, invoiceId: schema.invoices.id })
      .from(a)
      .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
      .where(eq(a.paymentId, p.id));
    if (allocs.some((x) => x.voidedAt)) throw new UserError("Part of this receipt was taken off an invoice, so it cannot be edited. Void it and enter it again.");
    // money applied on the day it came in is part of the receipt and moves with its date; applied later it has its own entry
    const sameDay = allocs.filter((x) => x.appliedOn === p.paidOn);
    const later = allocs.filter((x) => x.appliedOn !== p.paidOn);
    const tooLate = later.find((x) => x.appliedOn <= d.paidOn);
    if (tooLate) throw new UserError(`Part of it was applied to ${tooLate.invoiceNumber} on ${longDay(tooLate.appliedOn)}: the receipt must stay dated before that.`);
    const beforeInvoice = sameDay.find((x) => d.paidOn < x.issueDate);
    if (beforeInvoice) throw new UserError(`The payment date cannot be before the date of invoice ${beforeInvoice.invoiceNumber}.`);
    const [{ refunded }] = await tx.select({ refunded: sql<number>`coalesce(sum(${schema.advanceRefunds.amount}), 0)::float` }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.paymentId, p.id), isNull(schema.advanceRefunds.voidedAt)));
    const used = fromMinor(sumMinor(allocs.map((x) => toMinor(x.amount))) + toMinor(refunded));
    if (toMinor(amount) < toMinor(used)) throw new UserError(`${money(used)} of this receipt is already set against invoices or refunded: the amount cannot be less.`);

    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const accountName = async (id: number | null) => (id ? ((await tx.select({ name: schema.bankAccounts.name }).from(schema.bankAccounts).where(eq(schema.bankAccounts.id, id)))[0]?.name ?? "") : "");
    const snap = async (x: { paidOn: string; amount: number; method: string; bankAccountId: number | null; reference: string; notes: string }) => ({ paidOn: x.paidOn, amount: x.amount, method: methodLabel(x.method as "cash" | "bank"), bankAccount: await accountName(x.bankAccountId), reference: x.reference, notes: x.notes });
    const before = await snap(p);
    await tx.update(schema.payments).set({ paidOn: d.paidOn, amount, method: d.method, bankAccountId, reference: d.reference, notes: d.notes }).where(eq(schema.payments.id, p.id));
    if (sameDay.length && d.paidOn !== p.paidOn) await tx.update(a).set({ appliedOn: d.paidOn }).where(inArray(a.id, sameDay.map((x) => x.id)));

    await reverseDocument(tx, orgId, "receipt", p.id, `receipt ${p.number} edited: ${d.reason}`, me.id, { edit: true });
    await postReceiptDoc(tx, orgId, p.id, me.id);
    await tx.insert(schema.activities).values({ type: "system", body: `Receipt ${p.number} edited: ${d.reason}`, companyId: p.companyId, userId: me.id });
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "receipt", docId: p.id, docNumber: p.number, reason: d.reason, before, after: await snap({ ...d, amount, bankAccountId }), requestId: d.requestId });
    return { p, allocs, done };
  });
  if (result.done.request) await notifyDecided({ requestId: result.done.request.id, requestedBy: result.done.request.requestedBy, docType: "receipt", docId: paymentId, docNumber: result.p.number, approved: true, actorId: me.id });
  refresh({ companyId: result.p.companyId });
  for (const x of result.allocs) refresh({ dealId: x.dealId, orderId: x.orderId, invoiceId: x.invoiceId });
  return { id: paymentId, number: result.p.number };
}

const customerSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer name").max(200),
  country: z.string().trim().refine(isCountryCode, "Pick the country").default("AE"),
  trn: z.string().trim().max(30).default(""),
  address: z.string().trim().max(500).default(""),
  emirate: z.string().trim().max(60).default(""),
  phone: z.string().trim().max(60).default(""),
  email: z.string().trim().max(200).default(""),
});
export type NewCustomerInput = z.input<typeof customerSchema>;

/** A customer's open invoices and unused advances, for the new receipt form. */
export async function customerOpenItems(companyId: number) {
  await assertFinance();
  const [items, advances] = await Promise.all([openInvoices(companyId), customerAdvances(companyId)]);
  return { items, advance: round2(advances.reduce((s, a) => s + a.left, 0)) };
}

/** A customer added in Accounts, with no lead or deal: the same company record CRM and Sales use, with the same duplicate check. */
export async function createCustomerFromAccounts(input: NewCustomerInput) {
  const me = await assertFinance();
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Check the customer.");
  const d = parsed.data;
  const badTrn = trnProblem(d.trn);
  if (badTrn) throw new UserError(badTrn);
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new UserError("Check the email address.");
  const dup = await duplicateCompany(d.name);
  if (dup) throw new UserError(`"${dup.name}" is already in the list. Pick it instead of adding it twice.`);
  const ph = await checkPartyPhone("customer", d.phone, d.country);
  const values = { ...d, ...ph, emirate: d.country === "AE" ? d.emirate : "Outside UAE" };
  const [row] = await db
    .insert(schema.companies)
    .values({ ...values, nameNorm: normName(d.name), isCustomer: true, ownerId: me.id })
    .returning({ id: schema.companies.id })
    .catch((e) => phoneTakenError(e, "customer", ph.phoneE164));
  await audit(db, { userId: me.id, action: "customer.create", entity: "company", entityId: row.id, summary: `Customer ${d.name} added`, after: d });
  refresh({ companyId: row.id });
  revalidatePath("/sales", "layout");
  return { id: row.id, name: d.name, trn: d.trn, address: d.address, emirate: values.emirate };
}

const openingSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  number: z.string().trim().min(1, "Enter the Zoho invoice number").max(40),
  issueDate: day,
  termsDays: z.number().int().min(0).max(365),
  total: z.number().positive("Enter what is still owed").max(1e10),
  customerRef: z.string().trim().max(60).default(""),
});
export type OpeningInput = z.input<typeof openingSchema>;

/**
 * A customer invoice still unpaid when the portal took over from Zoho: kept with Zoho's number and the amount still owed,
 * so payments and statements work here. Not a sale of this period, so it stays out of profit and VAT reports.
 */
export async function createOpeningInvoice(input: OpeningInput) {
  const me = await assertFinance();
  const d = parseInput(openingSchema, input);
  if (d.issueDate > dubaiToday()) throw new UserError("The invoice date cannot be in the future.");
  const orgId = await currentOrgId();
  await withOrg(orgId, async (tx) => {
    await assertOpeningDate(tx, orgId, d.issueDate);
    await assertOpeningOpen(tx, orgId);
  });
  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, d.companyId));
  if (!company) throw new UserError("That customer no longer exists.");
  const [dup] = await db.select({ id: schema.invoices.id }).from(schema.invoices).where(eq(schema.invoices.number, d.number));
  if (dup) throw new UserError(`Invoice ${d.number} is already in the portal.`);
  const total = round2(d.total);
  const [inv] = await db
    .insert(schema.invoices)
    .values({
      number: d.number,
      kind: "opening",
      companyId: d.companyId,
      issueDate: d.issueDate,
      supplyDate: d.issueDate,
      termsDays: d.termsDays,
      dueDate: dueDateFor(d.issueDate, d.termsDays),
      customerName: company.name,
      customerAddress: company.address,
      customerTrn: company.trn,
      customerRef: d.customerRef,
      vatPct: 0,
      subtotal: total,
      vatAmount: 0,
      total,
      createdBy: me.id,
    })
    .returning({ id: schema.invoices.id });
  await db.insert(schema.activities).values({ type: "system", body: `Opening balance from Zoho: invoice ${d.number}, ${money(total)} still owed.`, companyId: d.companyId, userId: me.id });
  await audit(db, { userId: me.id, action: "invoice.opening", entity: "invoice", entityId: inv.id, summary: `Opening invoice ${d.number} for ${company.name}: ${money(total)}`, after: { number: d.number, issueDate: d.issueDate, total } });
  refresh({ companyId: d.companyId, invoiceId: inv.id });
  return { id: inv.id };
}
