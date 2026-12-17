"use server";

import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { sellerSnapshot } from "@/lib/seller";
import { dayString, toFils, toQty2 } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertFinance } from "@/lib/auth/session";
import { assertEditableDates, notifyDecided, recordRevision } from "@/lib/doc-edit";
import { closeRequestsOnVoid, notifyClosed, notifyVoided } from "@/lib/doc-void";
import { assertSameVersion, consumeDraft, editorFields, scansToBill } from "@/lib/doc-drafts";
import { dubaiToday } from "@/lib/dates";
import { nextSeq } from "@/lib/doc-numbers";
import { checkPaymentAmount, dueDateFor, yearNumber } from "@/lib/invoicing";
import { billState, billTax, categoryLabel, isCategory, MAX_ROUND_OFF, typedVatProblem } from "@/lib/purchases";
import { purchaseTaxCode } from "@/lib/ledger/rules";
import { PURCHASE_TAX_CODES } from "@/lib/tax/doc-tax";
import { openBills, supplierAdvances } from "@/lib/purchases-data";
import { fromMinor, sumMinor, toMinor } from "@/lib/money";
import { longDay, money, round2 } from "@/lib/quotation";
import { assertInLedgerPeriod, assertOpeningDate, assertOpeningOpen, pickPaymentAccount, postBillDoc, postSupplierAllocationDoc, postSupplierAllocationRemoved, postSupplierPaymentDoc, reverseDocument, reverseSupplierPayment } from "@/lib/ledger/documents";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { lineItems } from "@/lib/items-check";
import { billOneOffs } from "@/lib/one-off";
import { editBillStock, itemsOfMoves, settleAfterEdit, voidBillStock } from "@/lib/ledger/stock-docs";
import { isProject, liveEntry } from "@/lib/ledger/period";
import { postEntry, reverseEntry } from "@/lib/ledger/post";
import { linkEntry, movesOf, notUndone } from "@/lib/inventory/engine";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { saleCostOf } from "@/lib/sale-cost";
import { saveSupplierRecord, supplierRecord, type SupplierInput } from "@/lib/supplier-save";

const day = dayString("Pick a valid date");
const id = z.number().int().positive();

function refresh(ids: { billId?: number | null; supplierId?: number | null; orderId?: number | null; dealId?: number | null }) {
  revalidatePath("/accounts", "layout");
  // a bill can receive a purchase order, or void the one that did
  revalidatePath("/sales/purchase-orders", "layout");
  if (ids.billId) revalidatePath(`/accounts/bills/${ids.billId}`);
  if (ids.supplierId) revalidatePath(`/accounts/suppliers/${ids.supplierId}`);
  if (ids.orderId) revalidatePath(`/sales/orders/${ids.orderId}`);
  if (ids.dealId) revalidatePath(`/crm/deals/${ids.dealId}`);
}

const lineSchema = z.object({
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty2),
  unitCost: z.number().min(0, "Cost cannot be below zero").max(1e10).transform(toFils),
  /** VAT code of the line; left out, what the bill's rate means. */
  taxCode: z.enum(PURCHASE_TAX_CODES).optional(),
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
  /** The line of an open sales order these goods are for ("Waiting for a bill"). */
  orderLineId: z.number().int().positive().nullable().optional(),
  /** "Other cost": a category of its own (delivery, bank charge). Left out, the bill's. */
  category: z.string().refine(isCategory, "Pick a category").nullable().optional(),
  /** Serial numbers received on this line (items with serials). */
  serials: z.array(z.string().trim().min(1).max(80)).max(1000).default([]),
});

const billSchema = z.object({
  kind: z.enum(["bill", "opening"]).default("bill"),
  supplierId: id,
  supplierRef: z.string().trim().max(60).default(""),
  billDate: day,
  termsDays: z.number().int().min(0).max(365),
  category: z.string().refine(isCategory, "Pick a category"),
  orderId: id.nullable().optional(),
  /** Bought for a direct invoice (one with no order). */
  invoiceId: id.nullable().optional(),
  /** Bought for a project (its deal), before or besides an order. */
  projectDealId: id.nullable().optional(),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(200),
  vatPct: z.number().min(0).max(100).default(5),
  /** Only when the supplier's invoice shows a different VAT amount (rounding). */
  vatAmount: z.number().min(0).max(1e10).nullable().optional(),
  /** What the supplier rounded their total by; it posts to Rounding differences. */
  roundOff: z.number().min(-MAX_ROUND_OFF, `The round-off is AED ${MAX_ROUND_OFF} at most`).max(MAX_ROUND_OFF, `The round-off is AED ${MAX_ROUND_OFF} at most`).default(0).transform(round2),
  /** A proforma is no tax invoice: it stays a draft. */
  proforma: z.boolean().optional(),
  notes: z.string().trim().max(1000).default(""),
  /** Ticked when goods lines at cost 0 really were free: a forgotten cost would make their sale look like pure profit. */
  freeLines: z.boolean().optional(),
  /** A new bill: the purchase order whose goods it receives. Saving it marks that order received. */
  purchaseOrderId: id.nullable().optional(),
  ...editorFields,
});
export type BillInput = z.input<typeof billSchema>;

function checkFreeLines(d: { kind?: string; category: string; freeLines?: boolean; lines: { description: string; unitCost: number; category?: string | null }[] }) {
  if (d.kind === "opening" || d.freeLines) return;
  const zero = d.lines.find((l) => (l.category ?? d.category) === "cogs" && !(l.unitCost > 0));
  if (zero) throw new UserError(`"${zero.description}" has no cost. Type its cost, or tick "Free of charge" if you did not pay for it.`);
}

type SavedLine = Omit<z.infer<typeof lineSchema>, "itemId" | "serials" | "taxCode"> & { taxCode: string; itemId?: number | null; serials?: string[] };

/** The rows of a bill's lines, its items checked. A goods item is always goods; a category equal to the bill's is left empty. */
async function billLineRows(tx: Tx, orgId: number | undefined, bill: { id: number; category: string }, lines: readonly SavedLine[]) {
  const kinds = await lineItems(tx, lines.map((l) => l.itemId), orgId);
  return lines.map((l, i) => {
    const goodsItem = !!l.itemId && kinds.get(l.itemId)?.kind === "goods";
    return { billId: bill.id, position: i, description: l.description, qty: l.qty, unitCost: round2(l.unitCost), taxCode: l.taxCode, itemId: l.itemId ?? null, category: goodsItem || !l.category || l.category === bill.category ? null : l.category, serials: l.itemId ? (l.serials ?? []) : [] };
  });
}

/** Why the bill just saved cannot give its sale a cost (an item on one side, a typed line on the other), if so. */
async function saleWarning(sale: { orderId: number | null; invoiceId: number | null } | null): Promise<string | null> {
  if (!sale?.orderId && !sale?.invoiceId) return null;
  const i = schema.invoices;
  const [inv] = sale.invoiceId ? [{ id: sale.invoiceId }] : await db.select({ id: i.id }).from(i).where(and(eq(i.orderId, sale.orderId!), ne(i.status, "cancelled")));
  return inv ? ((await saleCostOf(inv.id))?.mismatch ?? null) : null;
}

/** Next bill number and the bill row in one go, inside the transaction that saves it (no gaps, safe at the same moment). */
async function insertBill(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  v: Omit<typeof schema.bills.$inferInsert, "year" | "seq" | "number">,
  lines: SavedLine[],
) {
  const year = Number(v.billDate.slice(0, 4));
  const seq = await nextSeq(tx, "bill", schema.bills, schema.bills.year, schema.bills.seq, year);
  const number = yearNumber("ZBL", year, seq);
  const [b] = await tx.insert(schema.bills).values({ ...v, year, seq, number }).returning({ id: schema.bills.id });
  await tx.insert(schema.billItems).values(await billLineRows(tx, v.organizationId ?? undefined, { id: b.id, category: v.category }, lines));
  return { id: b.id, number };
}

/**
 * The sale a cost was bought for: a customer order, a direct invoice with no order, or a project (its deal) before it has
 * either. An order or invoice of another project than the one picked is refused.
 */
async function saleLink(orderId: number | null | undefined, invoiceId: number | null | undefined, projectDealId?: number | null) {
  const sale = await orderOrInvoice(orderId, invoiceId);
  if (!projectDealId) return sale;
  const [p] = await db
    .select({ dealId: schema.deals.id, kind: schema.deals.kind, title: schema.deals.title, companyId: schema.deals.companyId, number: schema.projects.number })
    .from(schema.deals)
    .leftJoin(schema.projects, eq(schema.projects.dealId, schema.deals.id))
    .where(eq(schema.deals.id, projectDealId));
  if (!p || p.kind !== "project") throw new UserError("That project no longer exists.");
  if (sale && sale.dealId !== p.dealId) throw new UserError(`${sale.label} is not part of project ${p.number ?? p.title}.`);
  return sale ?? { orderId: null, invoiceId: null, number: p.number ?? "", dealId: p.dealId, companyId: p.companyId, label: `project ${p.number ?? p.title}` };
}

async function orderOrInvoice(orderId: number | null | undefined, invoiceId: number | null | undefined) {
  if (orderId && invoiceId) throw new UserError("Pick the order or the invoice, not both.");
  if (orderId) {
    const [o] = await db.select({ id: schema.salesOrders.id, number: schema.salesOrders.number, dealId: schema.salesOrders.dealId, companyId: schema.salesOrders.companyId }).from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId));
    if (!o) throw new UserError("That customer order no longer exists.");
    return { orderId: o.id, invoiceId: null, number: o.number, dealId: o.dealId, companyId: o.companyId, label: `order ${o.number}` };
  }
  if (invoiceId) {
    const [i] = await db.select({ id: schema.invoices.id, number: schema.invoices.number, dealId: schema.invoices.dealId, companyId: schema.invoices.companyId, orderId: schema.invoices.orderId, status: schema.invoices.status }).from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
    if (!i) throw new UserError("That invoice no longer exists.");
    if (i.status === "cancelled") throw new UserError(`Invoice ${i.number} was cancelled.`);
    // an invoice made from an order keeps its costs on the order, as before
    return { orderId: i.orderId, invoiceId: i.orderId ? null : i.id, number: i.number, dealId: i.dealId, companyId: i.companyId, label: `invoice ${i.number}` };
  }
  return null;
}

/** A bill's figures: its lines and VAT, with the supplier's rounding in the total. */
function withRoundOff<T extends { total: number }>(t: T, roundOff: number): T & { roundOff: number } {
  return { ...t, roundOff, total: round2(t.total + roundOff) };
}

/** A VAT amount typed over ours may only differ by rounding. */
function checkTypedVat(lines: Parameters<typeof typedVatProblem>[0], vatAmount: number | null | undefined) {
  const bad = typedVatProblem(lines, vatAmount);
  if (bad) throw new UserError(bad);
}

/**
 * Records a supplier's invoice to pay later (or, `opening`, one still unpaid from before the portal). Linked to a customer
 * order, its cost counts against that order's profit and shows on the deal timeline.
 */
export async function createBill(input: BillInput) {
  const me = await assertFinance();
  const d = parseInput(billSchema, input);
  if (d.billDate > dubaiToday()) throw new UserError("The bill date cannot be in the future.");
  if (d.proforma) throw new UserError("This is a proforma, not a tax invoice: it stays a draft. When the tax invoice comes, untick Proforma and type its number and date.");
  if (d.kind === "bill" && !d.supplierRef) throw new UserError("Enter the supplier's invoice number, so the same bill is never entered twice.");
  checkFreeLines(d);
  const [supplier] = await db.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId));
  if (!supplier) throw new UserError("That supplier no longer exists.");
  if (d.supplierRef) {
    const [dup] = await db
      .select({ number: schema.bills.number })
      .from(schema.bills)
      .where(and(eq(schema.bills.supplierId, d.supplierId), eq(schema.bills.supplierRef, d.supplierRef), ne(schema.bills.status, "void")));
    if (dup) throw new UserError(`${supplier.name} invoice ${d.supplierRef} is already entered as ${dup.number}.`);
  }
  const sale = await saleLink(d.orderId, d.invoiceId, d.projectDealId);
  // an opening balance was reported in Zoho's VAT returns already
  const coded = d.lines.map((l) => ({ ...l, taxCode: d.kind === "opening" ? "OS" : (l.taxCode ?? purchaseTaxCode(d.vatPct)) }));
  const t = withRoundOff(billTax(coded, d.kind === "opening" ? null : d.vatAmount), d.kind === "opening" ? 0 : d.roundOff);
  if (d.kind === "bill") checkTypedVat(coded, d.vatAmount);
  if (t.total <= 0) throw new UserError("The bill total must be above zero.");
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await consumeDraft(tx, me.id, d.draftId, true);
    // the purchase order it receives: still open, from the same supplier, and received once
    const P = schema.purchaseOrders;
    const [po] = d.purchaseOrderId && d.kind === "bill" ? await tx.select({ id: P.id, number: P.number, status: P.status, supplierId: P.supplierId }).from(P).where(eq(P.id, d.purchaseOrderId)).for("update") : [];
    if (d.purchaseOrderId && d.kind === "bill") {
      if (!po) throw new UserError("That purchase order no longer exists.");
      if (po.status !== "open") throw new UserError(`${po.number} is already ${po.status}. Remove the link to it, or open its own bill.`);
      if (po.supplierId !== d.supplierId) throw new UserError(`${po.number} is to another supplier. Pick that supplier, or start a bill of its own.`);
    }
    if (d.kind === "opening") {
      await assertOpeningDate(tx, orgId, d.billDate);
      await assertOpeningOpen(tx, orgId);
    } else await assertInLedgerPeriod(tx, orgId, d.billDate);
    const lines = d.kind === "opening" ? coded : await billOneOffs(tx, orgId, coded, { date: d.billDate, category: d.category, sale, userId: me.id });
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
        vatPct: t.vatPct,
        subtotal: t.subtotal,
        vatAmount: t.vat,
        roundOff: t.roundOff,
        total: t.total,
        notes: d.notes,
        createdBy: me.id,
      },
      lines,
    );
    if (d.draftId) await scansToBill(tx, d.draftId, b.id);
    if (po) await tx.update(P).set({ status: "received", billId: b.id }).where(eq(P.id, po.id));
    if (sale) {
      await tx.insert(schema.activities).values({
        type: "system",
        body: `Supplier bill ${b.number} from ${supplier.name}${d.supplierRef ? ` (${d.supplierRef})` : ""} for ${sale.label}: ${money(t.subtotal)} before VAT.`,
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
      summary: `${b.number} from ${supplier.name}${d.supplierRef ? ` (${d.supplierRef})` : ""}${po ? `, receives ${po.number}` : ""}: ${money(t.total)}`,
      after: { number: b.number, kind: d.kind, supplierRef: d.supplierRef, billDate: d.billDate, category: d.category, orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, purchaseOrderId: po?.id ?? null, subtotal: t.subtotal, vatAmount: t.vat, selfAssessed: t.selfAssessed, roundOff: t.roundOff, total: t.total },
    });
    return b;
  });
  refresh({ billId: r.id, supplierId: d.supplierId, orderId: sale?.orderId, dealId: sale?.dealId });
  return { ...r, warning: await saleWarning(sale) };
}

const expenseSchema = z.object({
  paidOn: day,
  category: z.string().refine(isCategory, "Pick a category"),
  supplierId: id.nullable().optional(),
  paidTo: z.string().trim().max(120).default(""),
  description: z.string().trim().min(2, "Say what it was for").max(300),
  amount: z.number().positive("Enter the amount before VAT").max(1e10).transform(toFils),
  vatPct: z.number().min(0).max(100).default(0),
  /** VAT code; left out, what the rate means. */
  taxCode: z.enum(PURCHASE_TAX_CODES).optional(),
  method: z.enum(["cash", "bank"]),
  reference: z.string().trim().max(120).default(""),
  bankAccountId: id.nullable().optional(),
  orderId: id.nullable().optional(),
  invoiceId: id.nullable().optional(),
  /** Spent on a project (its deal). */
  projectDealId: id.nullable().optional(),
  notes: z.string().trim().max(1000).default(""),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

/** Money spent on the spot (rent, fuel, a visa fee...): the expense and its payment voucher are saved together. */
export async function createExpense(input: ExpenseInput) {
  const me = await assertFinance();
  const d = parseInput(expenseSchema, input);
  if (d.paidOn > dubaiToday()) throw new UserError("The date cannot be in the future.");
  if (!d.supplierId && !d.paidTo) throw new UserError("Say who was paid: pick a supplier or type a name.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const supplier = d.supplierId
    ? (await db.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId)))[0]
    : null;
  if (d.supplierId && !supplier) throw new UserError("That supplier no longer exists.");
  const sale = await saleLink(d.orderId, d.invoiceId, d.projectDealId);
  const lines = [{ description: d.description, qty: 1, unitCost: d.amount, taxCode: d.taxCode ?? purchaseTaxCode(d.vatPct) }];
  const t = billTax(lines);
  const year = Number(d.paidOn.slice(0, 4));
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
      await billOneOffs(tx, orgId, lines, { date: d.paidOn, category: d.category, sale, userId: me.id, expense: true }),
    );
    const seq = await nextSeq(tx, "voucher", schema.supplierPayments, schema.supplierPayments.year, schema.supplierPayments.seq, year);
    const number = yearNumber("ZPV", year, seq);
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const [voucher] = await tx
      .insert(schema.supplierPayments)
      .values({ sellerSnapshot: await sellerSnapshot(), year, seq, number, supplierId: supplier?.id ?? null, paidTo: supplier ? "" : d.paidTo, paidOn: d.paidOn, amount: t.total, method: d.method, bankAccountId, reference: d.reference, createdBy: me.id })
      .returning({ id: schema.supplierPayments.id });
    await tx.insert(schema.supplierPaymentAllocations).values({ paymentId: voucher.id, billId: b.id, amount: t.total, appliedOn: d.paidOn, createdBy: me.id });
    await postBillDoc(tx, orgId, b.id, me.id);
    await audit(tx, {
      userId: me.id,
      action: "expense.create",
      entity: "bill",
      entityId: b.id,
      summary: `${b.number} paid ${money(t.total)} to ${supplier?.name ?? d.paidTo} (${categoryLabel(d.category)}), voucher ${number}`,
      after: { number: b.number, voucher: number, paidOn: d.paidOn, category: d.category, method: d.method, subtotal: t.subtotal, vatAmount: t.vat, selfAssessed: t.selfAssessed, total: t.total },
    });
    return { ...b, voucher: number };
  });
  refresh({ billId: r.id, supplierId: supplier?.id, orderId: sale?.orderId, dealId: sale?.dealId });
  return r;
}

const paySchema = z.object({
  paidOn: day,
  amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils),
  method: z.enum(["cash", "bank"]),
  reference: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(500).default(""),
  bankAccountId: id.nullable().optional(),
});
export type SupplierPaymentInput = z.input<typeof paySchema>;

const voucherSchema = paySchema.extend({
  supplierId: id,
  /** What it pays. Whatever is left of the amount is an advance to the supplier. */
  allocations: z.array(z.object({ billId: id, amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils) })).max(200),
});
export type VoucherInput = z.input<typeof voucherSchema>;

/** Money set against a bill so far (inside the transaction that holds its lock). */
async function allocatedToBill(tx: Tx, billId: number): Promise<number> {
  const a = schema.supplierPaymentAllocations;
  const [sum] = await tx.select({ paid: sql<number>`coalesce(sum(${a.amount}), 0)::float` }).from(a).where(and(eq(a.billId, billId), isNull(a.voidedAt)));
  return sum.paid;
}

/**
 * Saves money paid to a supplier and gives the voucher its number (ZPV-year-0001). It can pay one bill, several or none:
 * what is left is an advance, kept until it is applied to a bill.
 */
async function saveVoucher(me: { id: number }, d: z.infer<typeof voucherSchema>) {
  const today = dubaiToday();
  if (d.paidOn > today) throw new UserError("The payment date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const amount = round2(d.amount);
  const wanted = d.allocations.map((x) => ({ billId: x.billId, amount: round2(x.amount) }));
  if (new Set(wanted.map((x) => x.billId)).size !== wanted.length) throw new UserError("The same bill is listed twice.");
  const setAgainst = fromMinor(sumMinor(wanted.map((x) => toMinor(x.amount))));
  if (toMinor(setAgainst) > toMinor(amount)) throw new UserError(`The bills add up to ${money(setAgainst)}, more than the ${money(amount)} paid.`);
  const year = Number(d.paidOn.slice(0, 4));
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [supplier] = await tx.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId));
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
      const problem = checkPaymentAmount(w.amount, billState(b, paid, today).balance);
      if (problem) throw new UserError((wanted.length === 1 ? problem : `${b.number}: ${problem}`).replace("still owed", "still to pay"));
      parts.push({ b, amount: w.amount, after: billState(b, paid + w.amount, today) });
    }
    await assertInLedgerPeriod(tx, orgId, d.paidOn);
    const seq = await nextSeq(tx, "voucher", schema.supplierPayments, schema.supplierPayments.year, schema.supplierPayments.seq, year);
    const number = yearNumber("ZPV", year, seq);
    const [p] = await tx
      .insert(schema.supplierPayments)
      .values({
        sellerSnapshot: await sellerSnapshot(),
        year,
        seq,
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
    const advance = fromMinor(toMinor(amount) - toMinor(setAgainst));
    await audit(tx, {
      userId: me.id,
      action: "supplier_payment.record",
      entity: "supplier_payment",
      entityId: p.id,
      summary: `${number}: ${money(amount)} to ${supplier.name} by ${d.method}${parts.length ? `, for ${parts.map((x) => x.b.number).join(", ")}` : ""}${advance > 0 ? `, advance ${money(advance)}` : ""}`,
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
  const me = await assertFinance();
  const d = parseInput(paySchema, input);
  const [b] = await db.select({ supplierId: schema.bills.supplierId, kind: schema.bills.kind }).from(schema.bills).where(eq(schema.bills.id, billId));
  if (!b) throw new UserError("That bill no longer exists.");
  if (!b.supplierId) throw new UserError("This has no supplier: it is an expense, already paid on the spot.");
  return saveVoucher(me, { ...d, supplierId: b.supplierId, allocations: [{ billId, amount: d.amount }] });
}

/** A new voucher: pick the supplier, tick the bills it pays and split the amount. What is left stays as an advance. */
export async function createVoucher(input: VoucherInput) {
  const me = await assertFinance();
  return saveVoucher(me, parseInput(voucherSchema, input));
}

const applySchema = z.object({ paymentId: id, billId: id, amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toFils), appliedOn: day });

/** Sets an advance (what is left of a voucher) against a bill of the same supplier, on the day it is applied. */
export async function applySupplierAdvance(input: z.input<typeof applySchema>) {
  const me = await assertFinance();
  const d = parseInput(applySchema, input);
  const today = dubaiToday();
  if (d.appliedOn > today) throw new UserError("The date cannot be in the future.");
  const amount = round2(d.amount);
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
    const left = fromMinor(toMinor(p.amount) - toMinor(used) - toMinor(refunded));
    if (toMinor(amount) > toMinor(left)) throw new UserError(`Only ${money(left)} of ${p.number} is left to apply.`);
    const problem = checkPaymentAmount(amount, billState(b, await allocatedToBill(tx, b.id), today).balance);
    if (problem) throw new UserError(problem.replace("still owed", "still to pay"));
    const [row] = await tx.insert(a).values({ paymentId: p.id, billId: b.id, amount, appliedOn: d.appliedOn, createdBy: me.id }).returning({ id: a.id });
    await postSupplierAllocationDoc(tx, orgId, row.id, me.id);
    await audit(tx, { userId: me.id, action: "supplier_payment.apply", entity: "supplier_payment", entityId: p.id, summary: `${money(amount)} of ${p.number} applied to ${b.number}`, after: { allocationId: row.id, billId: b.id, amount, appliedOn: d.appliedOn } });
    return { allocationId: row.id, billId: b.id, supplierId: b.supplierId };
  });
  refresh(r);
  return { allocationId: r.allocationId };
}

/** Takes a voucher's money off one bill: the bill is owed again and the supplier holds the money as an advance. */
export async function removeSupplierAllocation(allocationId: number, reason: string) {
  const me = await assertFinance();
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
    await audit(tx, { userId: me.id, action: "supplier_payment.unapply", entity: "supplier_payment", entityId: p.id, summary: `${money(row.amount)} of ${p.number} taken off ${b.number}: ${why}`, before: { allocationId, billId: b.id, amount: row.amount } });
    return { billId: b.id, supplierId: b.supplierId };
  });
  refresh(r);
}

/** A payment entered by mistake is voided (kept, crossed out) with a reason; every bill it paid is owed again. */
export async function voidSupplierPayment(paymentId: number, reason: string) {
  const me = await assertFinance();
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
      summary: `${p.number} (${money(p.amount)}) voided: ${why}`,
      before: { amount: p.amount, paidOn: p.paidOn, allocations: docs.filter((d) => !d.voidedAt).map((d) => ({ billId: d.billId, amount: d.amount })) },
      after: { voided: true, reason: why },
    });
    return { p, supplierId: p.supplierId, bills: docs.map((d) => d.billId), closed: await closeRequestsOnVoid(tx, ["supplier_payment"], paymentId, me.id) };
  });
  await notifyClosed(r.closed);
  await notifyVoided({ docType: "supplier_payment", docId: paymentId, number: r.p.number, amount: r.p.amount, why, me });
  refresh({ supplierId: r.supplierId });
  for (const billId of r.bills) refresh({ billId });
}

/**
 * Voids a bill or expense entered by mistake (kept, crossed out, out of every total). A bill with payments needs them
 * voided first; an expense takes its own payment with it.
 */
export async function voidBill(billId: number, reason: string) {
  const me = await assertFinance();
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
    // its stock items leave stock again first (refused when later movements depend on them, or its day is closed)
    const moved = await itemsOfMoves(tx, orgId, b.kind === "expense" ? "expense" : "bill", [b.id]);
    if (moved.length) await assertEditableDates(tx, orgId, [b.billDate]);
    await voidBillStock(tx, orgId, b, `${b.number} voided: ${why}`, me.id);
    await tx.update(schema.bills).set({ status: "void", voidedAt: new Date(), voidReason: why }).where(eq(schema.bills.id, billId));
    // the purchase order it received waits for its goods again
    await tx.update(schema.purchaseOrders).set({ status: "open", billId: null }).where(and(eq(schema.purchaseOrders.billId, billId), eq(schema.purchaseOrders.status, "received")));
    await reverseDocument(tx, orgId, b.kind === "expense" ? "expense" : "bill", billId, `${b.number} voided: ${why}`, me.id);
    await audit(tx, {
      userId: me.id,
      action: b.kind === "expense" ? "expense.void" : "bill.void",
      entity: "bill",
      entityId: billId,
      summary: `${b.number} (${money(b.total)}) voided: ${why}`,
      before: { status: b.status, total: b.total },
      after: { status: "void", reason: why },
    });
    if (b.dealId) {
      const [o] = b.orderId ? await tx.select({ companyId: schema.salesOrders.companyId }).from(schema.salesOrders).where(eq(schema.salesOrders.id, b.orderId)) : [];
      await tx.insert(schema.activities).values({ type: "system", body: `Supplier bill ${b.number} (${categoryLabel(b.category)}, ${money(b.subtotal)}) voided: ${why}`, dealId: b.dealId, companyId: o?.companyId ?? null, userId: me.id });
    }
    return { b, touched: { billId, supplierId: b.supplierId, orderId: b.orderId, dealId: b.dealId }, closed: await closeRequestsOnVoid(tx, ["bill", "expense"], billId, me.id) };
  });
  await notifyClosed(r.closed);
  await notifyVoided({ docType: r.b.kind === "expense" ? "expense" : "bill", docId: billId, number: r.b.number, amount: r.b.total, why, me });
  refresh(r.touched);
}

/* ---------- edits (lib/doc-edit.ts): same number, reversed as an edit and posted again ---------- */

const editSchema = z.object({
  reason: z.string().trim().min(3, "Say why it is changed").max(300),
  requestId: id.nullable().optional(),
});

const lineText = (l: { description: string; qty: number; unitCost: number; taxCode: string; category: string | null }) => `${l.description} · ${l.qty} × ${money(l.unitCost)} · ${l.taxCode}${l.category ? ` · ${categoryLabel(l.category)}` : ""}`;

/** What a bill or expense says, for its History. */
async function billSnapshot(tx: Tx, b: typeof schema.bills.$inferSelect) {
  const lines = await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id)).orderBy(asc(schema.billItems.position), asc(schema.billItems.id));
  const [s] = b.supplierId ? await tx.select({ name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, b.supplierId)) : [];
  return { supplier: s?.name ?? b.paidTo, supplierRef: b.supplierRef, billDate: b.billDate, termsDays: b.termsDays, dueDate: b.dueDate, category: categoryLabel(b.category), lines: lines.map(lineText), subtotal: b.subtotal, vatAmount: b.vatAmount, ...(b.roundOff ? { roundOff: b.roundOff } : {}), total: b.total, notes: b.notes };
}

/** A bill or expense: refused once it is void or has a debit note, or its days are closed. */
async function lockForEdit(tx: Tx, orgId: number, billId: number, days: string[]) {
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId)).for("update");
  if (!b) throw new UserError("That bill no longer exists.");
  if (b.status === "void") throw new UserError("This is voided: it cannot be edited.");
  if (b.kind === "opening") throw new UserError("An opening bill from Zoho is not edited: void it and enter it again.");
  if (b.creditedTotal > 0) throw new UserError("This bill has a debit note. Edits would no longer match it: issue another debit note instead.");
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  await assertEditableDates(tx, orgId, [b.billDate, ...days]);
  return { b, sourceType };
}

const billEditSchema = billSchema.omit({ kind: true }).extend(editSchema.shape);
export type BillEditInput = z.input<typeof billEditSchema>;

/**
 * Corrects a saved supplier bill: supplier, their number, dates, category, the sale it was for, lines and VAT.
 * What it posted (and any cost already moved to cost of goods sold) is reversed as an edit and posted again.
 */
export async function updateBill(billId: number, input: BillEditInput) {
  const me = await assertFinance();
  const d = parseInput(billEditSchema, input);
  checkFreeLines(d);
  if (d.billDate > dubaiToday()) throw new UserError("The bill date cannot be in the future.");
  if (!d.supplierRef) throw new UserError("Enter the supplier's invoice number, so the same bill is never entered twice.");
  const sale = await saleLink(d.orderId, d.invoiceId, d.projectDealId);
  const coded = d.lines.map((l) => ({ ...l, taxCode: l.taxCode ?? purchaseTaxCode(d.vatPct) }));
  const t = withRoundOff(billTax(coded, d.vatAmount), d.roundOff);
  checkTypedVat(coded, d.vatAmount);
  if (t.total <= 0) throw new UserError("The bill total must be above zero.");
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { b } = await lockForEdit(tx, orgId, billId, [d.billDate]);
    if (b.kind !== "bill") throw new UserError("This is an expense: edit it as an expense.");
    await assertSameVersion(tx, "bill", b.id, d.version);
    await consumeDraft(tx, me.id, d.draftId);
    const [supplier] = await tx.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId));
    if (!supplier) throw new UserError("That supplier no longer exists.");
    const a = schema.supplierPaymentAllocations;
    const allocs = await tx.select({ amount: a.amount, appliedOn: a.appliedOn }).from(a).where(and(eq(a.billId, b.id), isNull(a.voidedAt)));
    if (d.supplierId !== b.supplierId && allocs.length) throw new UserError("Payments are set against this bill: take them off before changing the supplier.");
    const paid = fromMinor(sumMinor(allocs.map((x) => toMinor(x.amount))));
    if (toMinor(t.total) < toMinor(paid)) throw new UserError(`${money(paid)} is already paid on this bill, more than the new total of ${money(t.total)}. Take a payment off the bill first.`);
    const early = allocs.find((x) => x.appliedOn < d.billDate);
    if (early) throw new UserError(`A payment on it is dated ${longDay(early.appliedOn)}, before the new bill date.`);
    const [dup] = await tx
      .select({ number: schema.bills.number })
      .from(schema.bills)
      .where(and(eq(schema.bills.supplierId, d.supplierId), eq(schema.bills.supplierRef, d.supplierRef), ne(schema.bills.status, "void"), ne(schema.bills.id, b.id)));
    if (dup) throw new UserError(`${supplier.name} invoice ${d.supplierRef} is already entered as ${dup.number}.`);

    const before = await billSnapshot(tx, b);
    const [updated] = await tx
      .update(schema.bills)
      .set({ supplierId: d.supplierId, supplierRef: d.supplierRef, billDate: d.billDate, termsDays: d.termsDays, dueDate: dueDateFor(d.billDate, d.termsDays), category: d.category, orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, dealId: sale?.dealId ?? null, vatPct: t.vatPct, subtotal: t.subtotal, vatAmount: t.vat, roundOff: t.roundOff, total: t.total, notes: d.notes })
      .where(eq(schema.bills.id, b.id))
      .returning();
    const old = (await tx.delete(schema.billItems).where(eq(schema.billItems.billId, b.id)).returning()).map((l) => ({ ...l, category: l.category ?? b.category }));
    const lines = await billOneOffs(tx, orgId, coded, { date: d.billDate, category: d.category, sale, userId: me.id, old: (await offProject(tx, b, sale)) ? [] : old });
    await tx.insert(schema.billItems).values(await billLineRows(tx, orgId, { id: b.id, category: d.category }, lines));

    const why = `bill ${b.number} edited: ${d.reason}`;
    await editBillStock(tx, orgId, b, why, me.id);
    await reverseDocument(tx, orgId, "bill", b.id, why, me.id, { edit: true });
    await postBillDoc(tx, orgId, b.id, me.id, { edited: true });
    await settleAfterEdit(tx, orgId, await itemsOfMoves(tx, orgId, "bill", [b.id]), me.id);
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "bill", docId: b.id, docNumber: b.number, reason: d.reason, before, after: await billSnapshot(tx, updated), requestId: d.requestId });
    return { b, done };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: "bill", docId: billId, docNumber: r.b.number, approved: true, actorId: me.id });
  refresh({ billId, supplierId: d.supplierId, orderId: sale?.orderId ?? r.b.orderId, dealId: sale?.dealId ?? r.b.dealId });
  if (r.b.supplierId && r.b.supplierId !== d.supplierId) refresh({ supplierId: r.b.supplierId });
  return { id: billId, number: r.b.number, warning: await saleWarning(sale) };
}

/** It was bought for a project and no longer is: its typed goods become stock like any other. */
const offProject = async (tx: Tx, b: { dealId: number | null }, sale: { dealId: number | null } | null) => b.dealId !== (sale?.dealId ?? null) && (await isProject(tx, b.dealId));

/**
 * A bill whose items are in general stock turns out to be for a project: they leave stock again. Not when they already
 * gave a sale its cost or were sold, counted or sent back since: then they stay, and only the booking changes.
 */
async function outOfStock(tx: Tx, orgId: number, b: typeof schema.bills.$inferSelect, reason: string, userId: number): Promise<boolean> {
  const M = schema.stockMoves;
  const moves = await movesOf(tx, orgId, b.kind === "expense" ? "expense" : "bill", b.id, ["purchase"]);
  if (!moves.length) return true;
  const [costed] = await tx.select({ id: M.id }).from(M).where(and(inArray(M.settledByMoveId, moves.map((m) => m.id)), notUndone)).limit(1);
  if (costed) return false;
  try {
    await tx.transaction((sp) => editBillStock(sp, orgId, b, reason, userId));
    return true;
  } catch (e) {
    if (e instanceof UserError) return false;
    throw e;
  }
}

/** Lines whose stock was undone come in again as new lines: a line comes into stock once (stock_moves_line_uq). */
async function freshLines(tx: Tx, orgId: number, b: typeof schema.bills.$inferSelect): Promise<void> {
  const M = schema.stockMoves;
  const L = schema.billItems;
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  if ((await movesOf(tx, orgId, sourceType, b.id, ["purchase"])).length) return;
  const undone = await tx.selectDistinct({ id: M.sourceLineId }).from(M).where(and(eq(M.organizationId, orgId), eq(M.sourceType, sourceType), eq(M.sourceId, b.id), eq(M.kind, "purchase")));
  for (const { id: old } of undone) {
    const [line] = old ? await tx.select().from(L).where(and(eq(L.id, old), eq(L.billId, b.id))) : [];
    if (!line) continue;
    const [copy] = await tx.insert(L).values({ ...line, id: undefined }).returning({ id: L.id });
    await tx.update(schema.debitNoteItems).set({ billItemId: copy.id }).where(eq(schema.debitNoteItems.billItemId, line.id));
    await tx.delete(L).where(eq(L.id, line.id));
  }
}

const moveSchema = z.object({ orderId: id.nullable().optional(), invoiceId: id.nullable().optional(), projectDealId: id.nullable().optional() }).extend(editSchema.shape);
export type MoveBillInput = z.input<typeof moveSchema>;

/** What a bill or expense was bought for, in words ("project ZPJ-2026-0001", "order SO-…", or "nothing"). */
async function saleLabel(tx: Tx, b: { orderId: number | null; invoiceId: number | null; dealId: number | null }) {
  if (b.orderId) return `order ${(await tx.select({ n: schema.salesOrders.number }).from(schema.salesOrders).where(eq(schema.salesOrders.id, b.orderId)))[0]?.n ?? b.orderId}`;
  if (b.invoiceId) return `invoice ${(await tx.select({ n: schema.invoices.number }).from(schema.invoices).where(eq(schema.invoices.id, b.invoiceId)))[0]?.n ?? b.invoiceId}`;
  if (b.dealId) {
    const [p] = await tx.select({ n: schema.projects.number, t: schema.deals.title }).from(schema.deals).leftJoin(schema.projects, eq(schema.projects.dealId, schema.deals.id)).where(eq(schema.deals.id, b.dealId));
    return p?.n ? `project ${p.n}` : `deal ${p?.t ?? b.dealId}`;
  }
  return "nothing in particular";
}

/**
 * Moves a saved bill or expense to another project, order or invoice (or off one), and nothing else. Unlike a
 * full edit this is allowed once it is paid or its items came into stock: amounts and payments stay as they are, only
 * what the costs are booked against changes. Moved to a project its items leave general stock, moved off one they come in.
 * Its entries are reversed as an edit and posted again with the new
 * project/order on them; the stock entry is re-tagged the same way so the cost sitting in stock does not count twice.
 */
export async function moveBillSale(billId: number, input: MoveBillInput) {
  const me = await assertFinance();
  const d = parseInput(moveSchema, input);
  const sale = await saleLink(d.orderId, d.invoiceId, d.projectDealId);
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId)).for("update");
    if (!b) throw new UserError("That bill no longer exists.");
    if (b.status === "void") throw new UserError("This is voided: it cannot be moved.");
    if (b.kind === "opening") throw new UserError("An opening bill from Zoho is not booked to a project or order.");
    const next = { orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, dealId: sale?.dealId ?? null };
    if (next.orderId === b.orderId && next.invoiceId === b.invoiceId && next.dealId === b.dealId) throw new UserError("It is already booked there.");
    await assertEditableDates(tx, orgId, [b.billDate]);
    const sourceType = b.kind === "expense" ? "expense" : "bill";
    const before = { ...(await billSnapshot(tx, b)), bookedTo: await saleLabel(tx, b) };

    const [updated] = await tx.update(schema.bills).set(next).where(eq(schema.bills.id, b.id)).returning();
    const why = `${b.number} moved: ${d.reason}`;
    const kept = next.dealId !== b.dealId && (await isProject(tx, next.dealId)) ? !(await outOfStock(tx, orgId, b, why, me.id)) : false;
    if (await offProject(tx, b, sale)) {
      const L = schema.billItems;
      await freshLines(tx, orgId, b);
      const lines = await tx.select().from(L).where(eq(L.billId, b.id));
      for (const l of await billOneOffs(tx, orgId, lines, { date: b.billDate, category: b.category, sale, userId: me.id, expense: b.kind === "expense" })) if (l.itemId && !lines.find((x) => x.id === l.id)?.itemId) await tx.update(L).set({ itemId: l.itemId }).where(eq(L.id, l.id));
    }
    await reverseDocument(tx, orgId, sourceType, b.id, why, me.id, { edit: true });
    // the items it brought into stock: same amounts, booked against the new project/order
    const stock = await liveEntry(tx, orgId, sourceType, b.id, "stock");
    if (stock && !stock.reversedBy) {
      const [e] = await tx.select().from(schema.journalEntries).where(eq(schema.journalEntries.id, stock.id));
      const lines = await tx.select().from(schema.journalLines).where(eq(schema.journalLines.entryId, stock.id)).orderBy(asc(schema.journalLines.lineNo));
      await reverseEntry(tx, { orgId, entryId: stock.id, reason: why, createdBy: me.id, edit: true });
      const posted = await postEntry(tx, {
        orgId,
        date: e.date,
        sourceType,
        sourceId: b.id,
        purpose: "stock",
        memo: e.memo,
        createdBy: me.id,
        lines: lines.map((l) => ({ account: l.accountId, debit: l.debit, credit: l.credit, description: l.description, partyType: l.partyType, partyId: l.partyId, orderId: next.orderId, dealId: next.dealId, projectId: l.projectId })),
      });
      const moves = await tx.select({ id: schema.stockMoves.id }).from(schema.stockMoves).where(eq(schema.stockMoves.entryId, stock.id));
      await linkEntry(tx, moves.map((m) => m.id), posted.id);
    }
    await postBillDoc(tx, orgId, b.id, me.id);
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: sourceType, docId: b.id, docNumber: b.number, reason: d.reason, before, after: { ...(await billSnapshot(tx, updated)), bookedTo: await saleLabel(tx, updated) }, requestId: d.requestId });
    return { b, done, kept };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: r.b.kind === "expense" ? "expense" : "bill", docId: billId, docNumber: r.b.number, approved: true, actorId: me.id });
  refresh({ billId, supplierId: r.b.supplierId, orderId: r.b.orderId, dealId: r.b.dealId });
  refresh({ orderId: sale?.orderId, dealId: sale?.dealId });
  revalidatePath("/projects", "layout");
  return { id: billId, number: r.b.number, warning: r.kept ? "Some of its items were already sold or counted, so they stayed in general stock. If the project used any, charge them with Stock used on the project." : null };
}

const expenseEditSchema = expenseSchema.extend(editSchema.shape);
export type ExpenseEditInput = z.input<typeof expenseEditSchema>;

/** Corrects an expense and its own payment together: date, who, what for, amount, VAT, cash or bank. */
export async function updateExpense(billId: number, input: ExpenseEditInput) {
  const me = await assertFinance();
  const d = parseInput(expenseEditSchema, input);
  if (d.paidOn > dubaiToday()) throw new UserError("The date cannot be in the future.");
  if (!d.supplierId && !d.paidTo) throw new UserError("Say who was paid: pick a supplier or type a name.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const sale = await saleLink(d.orderId, d.invoiceId, d.projectDealId);
  const lines = [{ description: d.description, qty: 1, unitCost: d.amount, taxCode: d.taxCode ?? purchaseTaxCode(d.vatPct) }];
  const t = billTax(lines);
  const orgId = await currentOrgId();

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { b } = await lockForEdit(tx, orgId, billId, [d.paidOn]);
    if (b.kind !== "expense") throw new UserError("This is a supplier bill: edit it as a bill.");
    const supplier = d.supplierId ? (await tx.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId)))[0] : null;
    if (d.supplierId && !supplier) throw new UserError("That supplier no longer exists.");
    const a = schema.supplierPaymentAllocations;
    const [alloc] = await tx.select().from(a).where(and(eq(a.billId, b.id), isNull(a.voidedAt)));
    const before = await billSnapshot(tx, b);
    const [voucherBefore] = alloc ? await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, alloc.paymentId)) : [];

    const [updated] = await tx
      .update(schema.bills)
      .set({ supplierId: supplier?.id ?? null, paidTo: supplier ? "" : d.paidTo, billDate: d.paidOn, dueDate: d.paidOn, category: d.category, orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, dealId: sale?.dealId ?? null, vatPct: t.vatPct, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, notes: d.notes })
      .where(eq(schema.bills.id, b.id))
      .returning();
    const old = (await tx.delete(schema.billItems).where(eq(schema.billItems.billId, b.id)).returning()).map((l) => ({ ...l, category: l.category ?? b.category }));
    // goods that came into stock with it stay the same item
    const same = lines.map((l) => ({ ...l, itemId: d.category === "cogs" && old.length === 1 ? old[0].itemId : null }));
    await tx.insert(schema.billItems).values(await billLineRows(tx, orgId, { id: b.id, category: d.category }, await billOneOffs(tx, orgId, same, { date: d.paidOn, category: d.category, sale, userId: me.id, expense: true, old: (await offProject(tx, b, sale)) ? [] : old })));
    // its own payment voucher follows (the expense's entry carries the payment)
    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    if (alloc) {
      await tx.update(schema.supplierPayments).set({ supplierId: supplier?.id ?? null, paidTo: supplier ? "" : d.paidTo, paidOn: d.paidOn, amount: t.total, method: d.method, bankAccountId, reference: d.reference }).where(eq(schema.supplierPayments.id, alloc.paymentId));
      await tx.update(a).set({ amount: t.total, appliedOn: d.paidOn }).where(eq(a.id, alloc.id));
    }

    const why = `expense ${b.number} edited: ${d.reason}`;
    await editBillStock(tx, orgId, b, why, me.id);
    await reverseDocument(tx, orgId, "expense", b.id, why, me.id, { edit: true });
    await postBillDoc(tx, orgId, b.id, me.id, { edited: true });
    await settleAfterEdit(tx, orgId, await itemsOfMoves(tx, orgId, "expense", [b.id]), me.id);
    const pay = (v: { method: string; reference: string } | undefined) => (v ? `${v.method === "cash" ? "Cash" : "Bank transfer"}${v.reference ? ` (${v.reference})` : ""}` : "");
    const done = await recordRevision(tx, {
      orgId,
      userId: me.id,
      docType: "expense",
      docId: b.id,
      docNumber: b.number,
      reason: d.reason,
      before: { ...before, method: pay(voucherBefore) },
      after: { ...(await billSnapshot(tx, updated)), method: pay(d) },
      requestId: d.requestId,
    });
    return { b, done };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: "expense", docId: billId, docNumber: r.b.number, approved: true, actorId: me.id });
  refresh({ billId, supplierId: d.supplierId ?? r.b.supplierId, orderId: sale?.orderId ?? r.b.orderId, dealId: sale?.dealId ?? r.b.dealId });
  return { id: billId, number: r.b.number };
}

const voucherEditSchema = paySchema.extend(editSchema.shape);
export type VoucherEditInput = z.input<typeof voucherEditSchema>;

/**
 * Corrects a saved payment to a supplier: date, amount, cash or bank, account, reference, note. What it paid
 * stays; the amount cannot go below that. An expense's own payment is edited with the expense.
 */
export async function updateSupplierPayment(paymentId: number, input: VoucherEditInput) {
  const me = await assertFinance();
  const d = parseInput(voucherEditSchema, input);
  if (d.paidOn > dubaiToday()) throw new UserError("The payment date cannot be in the future.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const amount = round2(d.amount);
  const orgId = await currentOrgId();
  const a = schema.supplierPaymentAllocations;

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [p] = await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, paymentId)).for("update");
    if (!p) throw new UserError("That payment no longer exists.");
    if (p.voidedAt) throw new UserError("This payment was voided: it cannot be edited.");
    await assertEditableDates(tx, orgId, [p.paidOn, d.paidOn]);
    const allocs = await tx
      .select({ id: a.id, amount: a.amount, appliedOn: a.appliedOn, voidedAt: a.voidedAt, billNumber: schema.bills.number, billDate: schema.bills.billDate, kind: schema.bills.kind, billId: schema.bills.id })
      .from(a)
      .innerJoin(schema.bills, eq(schema.bills.id, a.billId))
      .where(eq(a.paymentId, p.id));
    if (allocs.some((x) => x.kind === "expense")) throw new UserError("This is the payment of an expense: edit the expense itself.");
    if (allocs.some((x) => x.voidedAt)) throw new UserError("Part of this payment was taken off a bill, so it cannot be edited. Void it and enter it again.");
    const sameDay = allocs.filter((x) => x.appliedOn === p.paidOn);
    const tooLate = allocs.filter((x) => x.appliedOn !== p.paidOn).find((x) => x.appliedOn <= d.paidOn);
    if (tooLate) throw new UserError(`Part of it was applied to ${tooLate.billNumber} on ${longDay(tooLate.appliedOn)}: the payment must stay dated before that.`);
    const beforeBill = sameDay.find((x) => d.paidOn < x.billDate);
    if (beforeBill) throw new UserError(`The payment date cannot be before the date of bill ${beforeBill.billNumber}.`);
    const [{ refunded }] = await tx.select({ refunded: sql<number>`coalesce(sum(${schema.advanceRefunds.amount}), 0)::float` }).from(schema.advanceRefunds).where(and(eq(schema.advanceRefunds.supplierPaymentId, p.id), isNull(schema.advanceRefunds.voidedAt)));
    const used = fromMinor(sumMinor(allocs.map((x) => toMinor(x.amount))) + toMinor(refunded));
    if (toMinor(amount) < toMinor(used)) throw new UserError(`${money(used)} of this payment is already set against bills or refunded: the amount cannot be less.`);

    const bankAccountId = await pickPaymentAccount(tx, orgId, d.bankAccountId, d.method);
    const accountName = async (bid: number | null) => (bid ? ((await tx.select({ name: schema.bankAccounts.name }).from(schema.bankAccounts).where(eq(schema.bankAccounts.id, bid)))[0]?.name ?? "") : "");
    const snap = async (x: { paidOn: string; amount: number; method: string; bankAccountId: number | null; reference: string; notes: string }) => ({ paidOn: x.paidOn, amount: x.amount, method: x.method === "cash" ? "Cash" : "Bank transfer", bankAccount: await accountName(x.bankAccountId), reference: x.reference, notes: x.notes });
    const before = await snap(p);
    await tx.update(schema.supplierPayments).set({ paidOn: d.paidOn, amount, method: d.method, bankAccountId, reference: d.reference, notes: d.notes }).where(eq(schema.supplierPayments.id, p.id));
    if (sameDay.length && d.paidOn !== p.paidOn) await tx.update(a).set({ appliedOn: d.paidOn }).where(inArray(a.id, sameDay.map((x) => x.id)));

    await reverseDocument(tx, orgId, "supplier_payment", p.id, `payment ${p.number} edited: ${d.reason}`, me.id, { edit: true });
    await postSupplierPaymentDoc(tx, orgId, p.id, me.id);
    const done = await recordRevision(tx, { orgId, userId: me.id, docType: "supplier_payment", docId: p.id, docNumber: p.number, reason: d.reason, before, after: await snap({ ...d, amount, bankAccountId }), requestId: d.requestId });
    return { p, allocs, done };
  });
  if (r.done.request) await notifyDecided({ requestId: r.done.request.id, requestedBy: r.done.request.requestedBy, docType: "supplier_payment", docId: paymentId, docNumber: r.p.number, approved: true, actorId: me.id });
  refresh({ supplierId: r.p.supplierId });
  for (const x of r.allocs) refresh({ billId: x.billId });
  return { id: paymentId, number: r.p.number };
}

/** A supplier's unpaid bills and unused advances, for the new voucher form. */
export async function supplierOpenItems(supplierId: number) {
  await assertFinance();
  const [items, advances] = await Promise.all([openBills(supplierId), supplierAdvances(supplierId)]);
  return { items, advance: round2(advances.reduce((s, a) => s + a.left, 0)) };
}

/** A supplier added (`id` null) or changed from Accounts: the same record and form as Procurement (lib/supplier-save.ts). */
export async function saveSupplierFromAccounts(id: number | null, input: SupplierInput) {
  const me = await assertFinance();
  const saved = await saveSupplierRecord(me.id, id, input);
  refresh({ supplierId: saved });
  revalidatePath("/procurement/suppliers");
  revalidatePath(`/procurement/suppliers/${saved}`);
  return saved;
}

/** A supplier added from Accounts (when the bill comes from someone Procurement never had). */
export async function createSupplierFromAccounts(input: SupplierInput) {
  return saveSupplierFromAccounts(null, input);
}

/** The whole supplier, for the edit form. */
export async function supplierForEdit(id: number) {
  await assertFinance();
  return supplierRecord(id);
}

