"use server";

import { hasAddress } from "@/lib/contacts/address";
import { termsOf } from "@/lib/contacts/country";
import { and, asc, eq, ne } from "drizzle-orm";
import { dayString } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { assertDealOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { termsLabel } from "@/lib/invoicing";
import { quoteDecided } from "@/lib/notifications/events";

import { acceptQuote } from "@/lib/quote-accept";
import { audit } from "@/lib/audit";
import { stageLabel } from "@/lib/sales";
import { parseInput, UserError } from "@/lib/user-error";
import { registeredOn } from "@/lib/book";
import { exact, money, roundMoney } from "@/lib/money";
import { rateOnDay } from "@/lib/tax/doc-tax";
import { companyBook } from "@/lib/org";

const day = dayString("Pick a valid date");

function refresh(dealId: number | null, orderId?: number) {
  revalidatePath("/", "layout");
  if (dealId) revalidatePath(`/crm/deals/${dealId}`);
  if (orderId) revalidatePath(`/orders/${orderId}`);
  revalidatePath("/");
}

const convertSchema = z.object({
  customerRef: z.string().trim().max(80).default(""),
  customerRefDate: day.nullable().optional(),
  termsDays: z.number().int().min(0).max(365),
  deliveryAddress: z.string().trim().max(500).default(""),
  notes: z.string().trim().max(2000).default(""),
});
export type ConvertInput = z.input<typeof convertSchema>;

/**
 * Turns a quote into a sales order (one order per quote). The quote becomes Accepted and the deal Won if they were not
 * already. Lines and totals are copied, so the order never changes when the quote or the deal lines change later.
 */
export async function convertQuoteToOrder(quoteId: number, input: ConvertInput) {
  const me = await assertCan("orders.make");
  await assertDealOf("quotes", quoteId);
  const d = parseInput(convertSchema, input);
  const today = dubaiToday();

  const result = await db.transaction(async (tx) => {
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).for("update");
    if (!q) throw new UserError("That quote no longer exists.");
    if (q.status === "rejected") throw new UserError("This quote was rejected. Set it back to Sent first if the customer changed their mind.");
    const [existing] = await tx.select({ id: schema.salesOrders.id, number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, quoteId), ne(schema.salesOrders.status, "cancelled")));
    if (existing) throw new UserError(`This quote is already order ${existing.number}.`);
    const [invoiced] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "cancelled")));
    if (invoiced) throw new UserError(`This quote is already invoice ${invoiced.number}.`);
    // an instant quote has no deal: the customer and contact come from the quote
    const [deal] = q.dealId ? await tx.select().from(schema.deals).where(eq(schema.deals.id, q.dealId)) : [];
    const [company] = await tx.select({ name: schema.contacts.name, taxNumber: schema.contacts.taxNumber, country: schema.contacts.country }).from(schema.contacts).where(eq(schema.contacts.id, q.companyId));
    if (!company) throw new UserError("This quote has no customer.");
    const badTrn = company.taxNumber ? termsOf(company.country).taxIdProblem(company.taxNumber) : null;
    if (badTrn) throw new UserError(`${badTrn} Fix ${company.name}'s billing details on the customer's page before making the order.`);
    const items = await tx.select().from(schema.quoteItems).where(eq(schema.quoteItems.quoteId, quoteId)).orderBy(asc(schema.quoteItems.position), asc(schema.quoteItems.id));
    if (!items.length) throw new UserError("This quote has no lines.");

    // the quote's own amounts, unless the company registered for VAT since: then today decides
    const book = await companyBook();
    const vatPct = rateOnDay(book, { vatPct: q.vatPct, day: dubaiToday(q.createdAt) }, today);
    const vatAmount = vatPct === q.vatPct ? q.vatAmount : roundMoney((q.subtotal * vatPct) / 100, book.decimals);
    const total = exact(q.subtotal + vatAmount);
    const number = await takeNumber(tx, "order", today);
    const [order] = await tx
      .insert(schema.salesOrders)
      .values({
        number,
        quoteId,
        dealId: q.dealId,
        companyId: q.companyId,
        personId: q.personId ?? deal?.personId ?? null,
        customerRef: d.customerRef,
        customerRefDate: d.customerRefDate ?? null,
        termsDays: d.termsDays,
        vatPct,
        subtotal: q.subtotal,
        vatAmount,
        total,
        costTotal: q.costTotal,
        soldWithCost: q.soldWithCost,
        uncostedLines: q.uncostedLines,
        deliveryAddress: d.deliveryAddress,
        notes: d.notes,
        createdBy: me.id,
      })
      .returning({ id: schema.salesOrders.id });
    await tx.insert(schema.salesOrderItems).values(items.map((i, position) => ({ orderId: order.id, position, description: i.description, qty: i.qty, unit: i.unit, unitPer: i.unitPer, unitPrice: i.unitPrice, itemId: i.itemId })));

    // the same acceptance rule as the quote page (lib/quote-accept.ts): other open quotes rejected, deal Won
    const accepted = await acceptQuote(tx, { quoteId, userId: me.id, via: `order ${number}` });
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Order ${number} made from quote ${q.number}: ${money(total, book)}${registeredOn(book, today) ? " with VAT" : ""}, ${termsLabel(d.termsDays).toLowerCase()}${d.customerRef ? `, customer PO ${d.customerRef}` : ""}.`,
      dealId: q.dealId,
      companyId: q.companyId,
      userId: me.id,
    });
    await audit(tx, { userId: me.id, action: "order.create", entity: "sales_order", entityId: order.id, summary: `${number} made from ${q.number}: ${money(total, book)}`, after: { quoteId, total, termsDays: d.termsDays, customerRef: d.customerRef } });
    return { id: order.id, number, dealId: q.dealId, accepted: accepted.changed };
  });
  if (result.accepted) await quoteDecided(quoteId, "accepted", me.id);
  refresh(result.dealId, result.id);
  revalidatePath(`/quotes/${quoteId}`);
  return { id: result.id, number: result.number };
}

const editSchema = convertSchema.partial();

/** PO number, terms, address and notes can change until the order is invoiced. */
export async function updateOrder(orderId: number, input: z.input<typeof editSchema>) {
  await assertCan("orders.edit");
  await assertDealOf("sales_orders", orderId);
  const d = parseInput(editSchema, input);
  const [o] = await db.select({ status: schema.salesOrders.status, dealId: schema.salesOrders.dealId }).from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId));
  if (!o) throw new UserError("That order no longer exists.");
  if (o.status === "invoiced" || o.status === "cancelled") throw new UserError("This order is closed and cannot be changed.");
  await db.update(schema.salesOrders).set(d).where(eq(schema.salesOrders.id, orderId));
  refresh(o.dealId, orderId);
}

const deliverSchema = z.object({
  deliveredOn: day,
  receivedBy: z.string().trim().max(120).default(""),
  deliveryAddress: z.string().trim().max(500).optional(),
});

/**
 * Records the delivery and gives the delivery note its number. The whole order goes in one delivery. The
 * delivery note is optional: it can be made before the invoice (the order becomes Delivered) or after it (the order stays
 * Invoiced). It never moves stock; the invoice does.
 */
export async function markDelivered(orderId: number, input: z.input<typeof deliverSchema>) {
  const me = await assertCan("deliveries.make");
  await assertDealOf("sales_orders", orderId);
  const d = parseInput(deliverSchema, input);
  if (d.deliveredOn > dubaiToday()) throw new UserError("The delivery date cannot be in the future.");
  const result = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId)).for("update");
    if (!o) throw new UserError("That order no longer exists.");
    if (o.status === "cancelled") throw new UserError("This order was cancelled.");
    if (o.dnNumber) throw new UserError(`This order was already delivered (${o.dnNumber}).`);
    if (o.status === "invoiced") {
      // the invoice took the invoice date as the date of supply, so the goods cannot have gone out before it
      const [inv] = await tx
        .select({ number: schema.invoices.number, issueDate: schema.invoices.issueDate })
        .from(schema.invoices)
        .where(and(eq(schema.invoices.orderId, orderId), ne(schema.invoices.status, "cancelled")))
        .limit(1);
      if (inv && d.deliveredOn < inv.issueDate) throw new UserError(`The delivery date cannot be before invoice ${inv.number} (${inv.issueDate}).`);
    }
    // the delivery note needs somewhere it went: the order's delivery address, or the customer's own
    const [c] = await tx.select().from(schema.contacts).where(eq(schema.contacts.id, o.companyId));
    if (!(d.deliveryAddress ?? o.deliveryAddress).trim() && !(c && hasAddress(c))) throw new UserError("Add the delivery address before marking it delivered.");
    const dnNumber = await takeNumber(tx, "delivery", d.deliveredOn);
    await tx
      .update(schema.salesOrders)
      .set({
        // an invoiced order stays invoiced: the note only records that the goods went out
        ...(o.status === "open" ? { status: "delivered" as const } : {}),
        dnNumber,
        deliveredOn: d.deliveredOn,
        receivedBy: d.receivedBy,
        ...(d.deliveryAddress !== undefined ? { deliveryAddress: d.deliveryAddress } : {}),
      })
      .where(eq(schema.salesOrders.id, orderId));
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Order ${o.number} delivered on ${d.deliveredOn}${d.receivedBy ? `, received by ${d.receivedBy}` : ""} (delivery note ${dnNumber}).`,
      dealId: o.dealId,
      companyId: o.companyId,
      userId: me.id,
    });
    return { dealId: o.dealId, dnNumber };
  });
  refresh(result.dealId, orderId);
  return { dnNumber: result.dnNumber };
}

/** Cancels an order that has no invoice. The deal goes back to Negotiation, so the team decides what happens next. */
export async function cancelOrder(orderId: number, reason: string) {
  const me = await assertCan("orders.cancel");
  await assertDealOf("sales_orders", orderId);
  const why = parseInput(z.string().trim().min(3, "Say why the order is cancelled").max(300), reason);
  const dealId = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId)).for("update");
    if (!o) throw new UserError("That order no longer exists.");
    if (o.status === "invoiced") throw new UserError("This order has an invoice. Cancel the invoice (credit note) first.");
    if (o.status === "cancelled") return o.dealId;
    await tx.update(schema.salesOrders).set({ status: "cancelled", cancelReason: why, cancelledAt: new Date() }).where(eq(schema.salesOrders.id, orderId));
    // the quote is open again (Sent), so it can be changed, re-ordered or replaced: the deal never gets stuck
    await tx.update(schema.quotes).set({ status: "sent", decidedAt: null }).where(and(eq(schema.quotes.id, o.quoteId), eq(schema.quotes.status, "accepted")));
    const [deal] = o.dealId ? await tx.select({ stage: schema.deals.stage }).from(schema.deals).where(eq(schema.deals.id, o.dealId)) : [];
    if (o.dealId && deal?.stage === "won") {
      await tx.update(schema.deals).set({ stage: "negotiation", stageChangedAt: new Date(), closedAt: null }).where(eq(schema.deals.id, o.dealId));
      await tx.insert(schema.activities).values({
        type: "stage",
        body: `Moved from ${stageLabel("won")} to ${stageLabel("negotiation")} (order ${o.number} cancelled).`,
        dealId: o.dealId,
        companyId: o.companyId,
        userId: me.id,
      });
    }
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Order ${o.number} cancelled: ${why}. Its quote is open again.`,
      dealId: o.dealId,
      companyId: o.companyId,
      userId: me.id,
    });
    await audit(tx, { userId: me.id, action: "order.cancel", entity: "sales_order", entityId: o.id, summary: `${o.number} cancelled: ${why}`, before: { status: o.status }, after: { status: "cancelled", reason: why } });
    return o.dealId;
  });
  refresh(dealId, orderId);
}
