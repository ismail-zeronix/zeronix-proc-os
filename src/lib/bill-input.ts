import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertFeature } from "@/lib/access/plan";
import { registeredOn, type Book } from "@/lib/book";
import { SPOT_METHODS } from "@/lib/invoicing";
import { purchaseTaxCode } from "@/lib/ledger/rules";
import { exact, money, roundMoney } from "@/lib/money";
import { billTax, costsWithVat, isCategory } from "@/lib/purchases";
import { NO_VAT, purchaseCodes } from "@/lib/tax/doc-tax";
import { UserError } from "@/lib/user-error";
import { dayString, toAmount, toQty, unitFields } from "@/lib/validation";

/** What the bill and expense forms send, and what it comes to: the same for a new document and for a correction. */

const day = dayString("Pick a valid date");
const id = z.number().int().positive();

const lineSchema = z.object({
  /** The line it already is, when a saved bill is corrected. */
  id: id.nullable().optional(),
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty),
  ...unitFields,
  unitCost: z.number().min(0, "Cost cannot be below zero").max(1e10).transform(toAmount),
  /** VAT code of the line; left out, what the bill's rate means. */
  taxCode: z.string().trim().max(4).optional(),
  /** The item it was picked from (Items), if any. */
  itemId: id.nullable().optional(),
  /** Serial numbers received on this line (items with serials). */
  serials: z.array(z.string().trim().min(1).max(80)).max(1000).default([]),
  /** The line of the purchase order it delivers. */
  poItemId: id.nullable().optional(),
  /** The sale line (invoice line) it was bought for: a line sold before it was bought. */
  invoiceItemId: id.nullable().optional(),
});

export const billSchema = z.object({
  kind: z.enum(["bill", "opening"]).default("bill"),
  supplierId: id,
  supplierRef: z.string().trim().max(60).default(""),
  billDate: day,
  termsDays: z.number().int().min(0).max(365),
  category: z.string().refine(isCategory, "Pick a category"),
  orderId: id.nullable().optional(),
  /** Bought for a direct invoice (one with no order). */
  invoiceId: id.nullable().optional(),
  /** The purchase order it is made from. */
  purchaseOrderId: id.nullable().optional(),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(200),
  vatPct: z.number().min(0).max(100).default(5),
  /** Only when the supplier's invoice shows a different VAT amount (rounding). */
  vatAmount: z.number().min(0).max(1e10).nullable().optional(),
  /** Not registered for VAT: the costs are before VAT, so the supplier's VAT is added to them (it cannot be claimed back). */
  addVat: z.boolean().default(false),
  notes: z.string().trim().max(1000).default(""),
});
export type BillInput = z.input<typeof billSchema>;

/**
 * The lines with their VAT codes, the totals and the notes, by the rules of the bill's own day. `saved`: unit costs by
 * line id of the bill being corrected; a cost nobody touched keeps the decimals it was saved with.
 */
export function priceBill(d: z.infer<typeof billSchema>, book: Book, saved?: ReadonlyMap<number, number>) {
  const dp = book.decimals;
  // costs in the company's decimals, as the supplier's invoice prints them
  const typed = d.lines.map((l) => {
    const unitCost = roundMoney(l.unitCost, dp);
    const was = l.id ? saved?.get(l.id) : undefined;
    return { ...l, unitCost: was !== undefined && roundMoney(was, dp) === unitCost ? was : unitCost };
  });
  const vatAmount = d.vatAmount == null ? null : roundMoney(d.vatAmount, dp);
  // an opening balance was reported in the old system's VAT returns already
  const registered = registeredOn(book, d.billDate);
  const adds = !registered && d.addVat && d.kind === "bill";
  const costs = adds ? costsWithVat(typed, book, vatAmount) : typed;
  const lines = costs.map((l) => ({ ...l, taxCode: d.kind === "opening" || !registered ? NO_VAT : (l.taxCode ?? purchaseTaxCode(d.vatPct)) }));
  for (const l of lines) if (!purchaseCodes(book).includes(l.taxCode)) throw new UserError(`${l.taxCode} is not a VAT code for purchases here.`);
  const t = billTax(lines, book, d.kind === "opening" || !registered ? null : vatAmount);
  if (t.total <= 0) throw new UserError("The bill total must be above zero.");
  const notes = adds
    ? [d.notes, `The supplier's VAT of ${money(exact(t.subtotal - billTax(typed.map((l) => ({ ...l, taxCode: NO_VAT })), book).subtotal), book)} is part of the cost: we are not registered for VAT.`].filter(Boolean).join("\n")
    : d.notes;
  return { registered, lines, t, notes };
}

export const expenseSchema = z.object({
  paidOn: day,
  category: z.string().refine(isCategory, "Pick a category"),
  supplierId: id.nullable().optional(),
  paidTo: z.string().trim().max(120).default(""),
  description: z.string().trim().min(2, "Say what it was for").max(300),
  amount: z.number().positive("Enter the amount").max(1e10).transform(toAmount),
  vatPct: z.number().min(0).max(100).default(0),
  /** VAT code; left out, what the rate means. */
  taxCode: z.string().trim().max(4).optional(),
  method: z.enum(SPOT_METHODS),
  reference: z.string().trim().max(120).default(""),
  bankAccountId: id.nullable().optional(),
  orderId: id.nullable().optional(),
  invoiceId: id.nullable().optional(),
  notes: z.string().trim().max(1000).default(""),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

/** An expense's one line and its totals. Not registered: the amount is what was paid, and any VAT in it is part of the cost. */
export function priceExpense(d: z.infer<typeof expenseSchema>, book: Book) {
  if (!d.supplierId && !d.paidTo) throw new UserError("Say who was paid: pick a supplier or type a name.");
  if (d.method === "bank" && !d.reference) throw new UserError("Add the bank reference (transfer number) so the payment can be found on the statement.");
  const taxCode = registeredOn(book, d.paidOn) ? (d.taxCode ?? purchaseTaxCode(d.vatPct)) : NO_VAT;
  if (!purchaseCodes(book).includes(taxCode)) throw new UserError(`${taxCode} is not a VAT code for purchases here.`);
  const lines = [{ description: d.description, qty: 1, unitCost: roundMoney(d.amount, book.decimals), taxCode }];
  return { lines, t: billTax(lines, book) };
}

/** The sale a cost was bought for: a customer order, or a direct invoice with no order. */
export async function saleLink(orderId: number | null | undefined, invoiceId: number | null | undefined) {
  if (orderId && invoiceId) throw new UserError("Pick the order or the invoice, not both.");
  if (orderId) {
    await assertFeature("orders");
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
