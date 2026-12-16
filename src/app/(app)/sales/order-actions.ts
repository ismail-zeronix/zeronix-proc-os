"use server";

import { and, eq, ne } from "drizzle-orm";
import { dayString } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertAnyApp } from "@/lib/auth/session";
import { assertDealOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { nextSeq } from "@/lib/doc-numbers";
import { yearNumber } from "@/lib/invoicing";
import { quoteDecided } from "@/lib/notifications/events";
import { checkQuote, convertSchema, orderFromQuote, saveOrderSchema, saveQuoteSchema, writeOrder, writeQuote } from "@/lib/sales-docs";
import { audit } from "@/lib/audit";
import { stageLabel } from "@/lib/sales";
import { workHours } from "@/lib/attendance-data";
import { nextStepAt } from "@/lib/next-step";
import { parseInput, UserError } from "@/lib/user-error";

const day = dayString("Pick a valid date");

function refresh(dealId: number | null, orderId?: number) {
  revalidatePath("/crm", "layout");
  revalidatePath("/sales", "layout");
  revalidatePath("/accounts", "layout");
  if (dealId) revalidatePath(`/crm/deals/${dealId}`);
  if (orderId) revalidatePath(`/sales/orders/${orderId}`);
  revalidatePath("/");
}

export type ConvertInput = z.input<typeof convertSchema>;

/**
 * Turns a quote into a sales order (one order per quote). The quote becomes Accepted and the deal Won if they were not
 * already. Lines and totals are copied, so the order never changes when the quote or the deal lines change later.
 */
export async function convertQuoteToOrder(quoteId: number, input: ConvertInput) {
  const me = await assertAnyApp("sales", "accounts");
  await assertDealOf("quotes", quoteId, true);
  const d = parseInput(convertSchema, input);
  const result = await db.transaction((tx) => orderFromQuote(tx, me, quoteId, d));
  if (result.accepted) await quoteDecided(quoteId, "accepted", me.id);
  refresh(result.dealId, result.id);
  revalidatePath(`/sales/quotes/${quoteId}`);
  return { id: result.id, number: result.number };
}

const directOrderSchema = z.object({ quote: saveQuoteSchema, order: convertSchema });

/** A sales order typed directly: its quote is made and confirmed in one step, because every order comes from a quote. */
export async function createOrder(input: z.input<typeof directOrderSchema>) {
  const me = await assertAnyApp("sales", "accounts");
  const d = parseInput(directOrderSchema, input);
  await checkQuote(null, d.quote);
  const result = await db.transaction(async (tx) => {
    const q = await writeQuote(tx, me, null, d.quote);
    return { quoteId: q.id, ...(await orderFromQuote(tx, me, q.id, d.order)) };
  });
  await quoteDecided(result.quoteId, "accepted", me.id);
  refresh(result.dealId, result.id);
  return { id: result.id, number: result.number };
}

/** Changes a confirmed order: anyone who may work on it (lib/sales-docs.ts writeOrder keeps its quote and invoice as they are). */
export async function saveOrder(orderId: number, input: z.input<typeof saveOrderSchema>) {
  const me = await assertAnyApp("sales", "accounts");
  await assertDealOf("sales_orders", orderId, true);
  const d = parseInput(saveOrderSchema, input);
  const r = await db.transaction((tx) => writeOrder(tx, me, orderId, d));
  refresh(r.dealId, orderId);
  return { id: r.id, number: r.number };
}

const deliverSchema = z.object({
  deliveredOn: day,
  receivedBy: z.string().trim().max(120).default(""),
  deliveryAddress: z.string().trim().max(500).optional(),
});

/**
 * Records the delivery and gives the delivery note its number (ZDN-year-0001). The whole order goes in one delivery. The
 * delivery note is optional: it can be made before the invoice (the order becomes Delivered) or after it (the order stays
 * Invoiced). It never moves stock; the invoice does.
 */
export async function markDelivered(orderId: number, input: z.input<typeof deliverSchema>) {
  const me = await assertAnyApp("sales", "accounts");
  await assertDealOf("sales_orders", orderId, true);
  const d = parseInput(deliverSchema, input);
  if (d.deliveredOn > dubaiToday()) throw new UserError("The delivery date cannot be in the future.");
  const year = Number(d.deliveredOn.slice(0, 4));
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
    // the delivery note needs somewhere it went: the order's delivery address, or the customer's address / emirate
    const [c] = await tx.select({ address: schema.companies.address, emirate: schema.companies.emirate }).from(schema.companies).where(eq(schema.companies.id, o.companyId));
    if (!(d.deliveryAddress ?? o.deliveryAddress).trim() && !c?.address.trim() && !c?.emirate.trim()) throw new UserError("Add the delivery address before marking it delivered.");
    const seq = await nextSeq(tx, "delivery", schema.salesOrders, schema.salesOrders.dnYear, schema.salesOrders.dnSeq, year);
    const dnNumber = yearNumber("ZDN", year, seq);
    await tx
      .update(schema.salesOrders)
      .set({
        // an invoiced order stays invoiced: the note only records that the goods went out
        ...(o.status === "open" ? { status: "delivered" as const } : {}),
        dnYear: year,
        dnSeq: seq,
        dnNumber,
        deliveredOn: d.deliveredOn,
        receivedBy: d.receivedBy,
        ...(d.deliveryAddress !== undefined ? { deliveryAddress: d.deliveryAddress } : {}),
      })
      .where(eq(schema.salesOrders.id, orderId));
    await tx.insert(schema.activities).values({
      type: "system",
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
  const me = await assertAnyApp("sales", "accounts");
  await assertDealOf("sales_orders", orderId, true);
  const why = parseInput(z.string().trim().min(3, "Say why the order is cancelled").max(300), reason);
  const dealId = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, orderId)).for("update");
    if (!o) throw new UserError("That order no longer exists.");
    if (o.status === "invoiced") throw new UserError("This order has an invoice. Cancel the invoice (credit note) in Accounts first.");
    if (o.status === "cancelled") return o.dealId;
    await tx.update(schema.salesOrders).set({ status: "cancelled", cancelReason: why, cancelledAt: new Date() }).where(eq(schema.salesOrders.id, orderId));
    // the quote is open again (Sent), so it can be changed, re-ordered or replaced: the deal never gets stuck
    await tx.update(schema.quotes).set({ status: "sent", decidedAt: null }).where(and(eq(schema.quotes.id, o.quoteId), eq(schema.quotes.status, "accepted")));
    const [deal] = o.dealId ? await tx.select({ stage: schema.deals.stage }).from(schema.deals).where(eq(schema.deals.id, o.dealId)) : [];
    if (o.dealId && deal?.stage === "won") {
      await tx.update(schema.deals).set({ stage: "negotiation", stageChangedAt: new Date(), closedAt: null, followUpAt: nextStepAt("tomorrow", await workHours()), nextStep: "Get decision" }).where(eq(schema.deals.id, o.dealId));
      await tx.insert(schema.activities).values({
        type: "stage",
        body: `Moved from ${stageLabel("won")} to ${stageLabel("negotiation")} (order ${o.number} cancelled).`,
        dealId: o.dealId,
        companyId: o.companyId,
        userId: me.id,
      });
    }
    await tx.insert(schema.activities).values({
      type: "system",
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
