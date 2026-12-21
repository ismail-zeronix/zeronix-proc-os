"use server";

import { and, asc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan, assertSees } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { saleLink } from "@/lib/bill-input";
import { registeredOn } from "@/lib/book";
import { addressText } from "@/lib/contacts/address";
import { getContact } from "@/lib/contacts/data";
import { dubaiToday } from "@/lib/dates";
import { sameNumberYear, takeNumber } from "@/lib/doc-numbers";
import { spendDraft } from "@/lib/drafts";
import { baseQty, lineUnit } from "@/lib/item-units";
import { assertUnits, lineItems } from "@/lib/items-check";
import { money, roundMoney } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { billTax } from "@/lib/purchases";
import { BILLED, BILLED_OWN, LEFT } from "@/lib/purchase-orders-sql";
import { longDay } from "@/lib/quotation";
import { NO_VAT, purchaseCodes } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { assertBillLinks } from "@/lib/inventory/bill-links";
import { dayString, toAmount, toQty, unitFields } from "@/lib/validation";

const P = schema.purchaseOrders;
const I = schema.purchaseOrderItems;
const idOf = z.number().int().positive();

/** What the paper takes over from the supplier once they are picked. */
export async function supplierForOrder(supplierId: number) {
  await assertSees("purchaseOrders.make", "purchaseOrders.edit");
  const c = await getContact(parseInput(idOf, supplierId));
  if (!c) throw new UserError("That supplier no longer exists.");
  return { address: addressText(c), trn: c.taxNumber, phone: c.phone, nameAr: c.nameAr, paperLang: c.paperLang };
}

const orderSchema = z.object({
  supplierId: idOf,
  supplierRef: z.string().trim().max(60).default(""),
  orderDate: dayString("Pick the date of the order"),
  expectedOn: dayString("Pick a valid day for the goods").nullable(),
  termsDays: z.number().int().min(0).max(365),
  deliverTo: z.string().trim().max(400).default(""),
  orderId: idOf.nullable(),
  lines: z
    .array(
      z.object({
        id: idOf.nullable().optional(),
        description: z.string().trim().min(1, "Describe each line").max(500),
        qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty),
        ...unitFields,
        unitCost: z.number().min(0, "A price cannot be below zero").max(1e10).transform(toAmount),
        taxCode: z.string().trim().max(4).optional(),
        itemId: idOf.nullable().optional(),
        /** The sale line it is ordered for (sold before it was bought); the bill made from it carries the link on. */
        invoiceItemId: idOf.nullable().optional(),
      }),
    )
    .min(1, "Add at least one line")
    .max(200),
  notes: z.string().trim().max(2000).default(""),
});
export type PurchaseOrderInput = z.input<typeof orderSchema>;

/** The order, locked until the change is saved. `seen`: when the form that changes it was opened. */
async function lockOrder(tx: Tx, id: number, seen?: string) {
  const [p] = await tx.select().from(P).where(eq(P.id, id)).for("update");
  if (!p) throw new UserError("That purchase order no longer exists.");
  if (seen && p.updatedAt.toISOString() !== seen) throw new UserError("Somebody changed this order while you had it open. Open it again to see it as it is now.");
  return p;
}

const billsOf = (tx: Tx, id: number) => tx.select({ number: schema.bills.number }).from(schema.bills).where(and(eq(schema.bills.purchaseOrderId, id), ne(schema.bills.status, "void"))).orderBy(asc(schema.bills.id));

/**
 * Makes a purchase order, or changes one that is still open. Nothing is booked and no stock moves: the supplier's bill
 * does that. What is billed already stays: its supplier, its item, and at least that quantity.
 */
export async function savePurchaseOrder(id: number | null, input: PurchaseOrderInput, from: { draftId?: number | null; seen?: string } = {}) {
  const me = await assertCan(id ? "purchaseOrders.edit" : "purchaseOrders.make");
  const d = parseInput(orderSchema, input);
  if (d.orderDate > dubaiToday()) throw new UserError("The order date cannot be in the future.");
  if (d.expectedOn && d.expectedOn < d.orderDate) throw new UserError("The goods cannot be expected before the day of the order.");
  const book = await companyBook();
  const orgId = await currentOrgId();
  const registered = registeredOn(book, d.orderDate);
  const codes = purchaseCodes(book);
  const lines = d.lines.map((l) => ({ ...l, unitCost: roundMoney(l.unitCost, book.decimals), taxCode: registered ? (l.taxCode ?? "SR") : NO_VAT, itemId: l.itemId ?? null, ...lineUnit(l) }));
  for (const l of lines) if (!codes.includes(l.taxCode)) throw new UserError(`${l.taxCode} is not a VAT code for purchases here.`);
  const t = billTax(lines, book);
  if (t.total <= 0) throw new UserError("Enter the price you agreed on at least one line.");

  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const was = id ? await lockOrder(tx, id, from.seen) : null;
    const [supplier] = await tx.select({ name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, d.supplierId));
    if (!supplier) throw new UserError("That supplier no longer exists.");
    // a sale it already belonged to is not checked again: that order may be closed by now
    const orderId = was && was.orderId === d.orderId ? was.orderId : ((await saleLink(d.orderId, null))?.orderId ?? null);
    await lineItems(tx, lines.map((l) => l.itemId), orgId);
    await assertBillLinks(tx, lines, null, { qty: false });
    await assertUnits(tx, lines, was ? await tx.select({ itemId: I.itemId, unit: I.unit, unitPer: I.unitPer }).from(I).where(eq(I.purchaseOrderId, was.id)) : []);
    const header = {
      supplierId: d.supplierId,
      supplierRef: d.supplierRef,
      orderDate: d.orderDate,
      expectedOn: d.expectedOn,
      termsDays: d.termsDays,
      deliverTo: d.deliverTo,
      orderId,
      vatPct: t.vatPct,
      subtotal: t.subtotal,
      vatAmount: t.vat,
      total: t.total,
      notes: d.notes,
      updatedAt: new Date(),
    };
    // a line saved without the link (an older form) keeps the one it had
    const row = (l: (typeof lines)[number], position: number) => ({ position, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, unitCost: l.unitCost, taxCode: l.taxCode, itemId: l.itemId, ...(l.invoiceItemId !== undefined ? { invoiceItemId: l.invoiceItemId } : {}) });

    if (!was) {
      await spendDraft(tx, me.id, "po", from.draftId);
      const number = await takeNumber(tx, "purchase_order", d.orderDate);
      const [p] = await tx.insert(P).values({ ...header, number, createdBy: me.id }).returning({ id: P.id });
      await tx.insert(I).values(lines.map((l, i) => ({ ...row(l, i), purchaseOrderId: p.id })));
      await audit(tx, { userId: me.id, action: "purchase_order.create", entity: "purchase_order", entityId: p.id, summary: `${number} to ${supplier.name}: ${money(t.total, book)}`, after: { number, supplierId: d.supplierId, orderDate: d.orderDate, expectedOn: d.expectedOn, orderId, subtotal: t.subtotal, vatAmount: t.vat, total: t.total } });
      return { id: p.id, number };
    }

    if (was.status !== "open") throw new UserError(`${was.number} is ${was.status}, so it cannot change.${was.status === "closed" ? " Open it again first." : ""}`);
    const bills = await billsOf(tx, was.id);
    if (bills.length && d.supplierId !== was.supplierId) throw new UserError(`${bills.map((b) => b.number).join(", ")} of this supplier ${bills.length === 1 ? "is" : "are"} made from it, so the supplier stays.`);
    if (!(await sameNumberYear(tx, "purchase_order", was.orderDate, d.orderDate))) throw new UserError(`Number ${was.number} belongs to the financial year of ${longDay(was.orderDate)}. Cancel it and make another for the other year.`);
    const old = (await tx.execute<{ id: number; description: string; itemId: number | null; unit: string; billed: number; billedOwn: number }>(sql`SELECT i.id, i.description, i.item_id AS "itemId", i.unit, round(${BILLED}, 3)::float AS billed, ${BILLED_OWN}::float AS "billedOwn" FROM purchase_order_items i WHERE i.purchase_order_id = ${was.id}`)).rows;
    const ids = lines.flatMap((l) => (l.id ? [l.id] : []));
    if (ids.some((i) => !old.some((o) => o.id === i)) || new Set(ids).size !== ids.length) throw new UserError("A line of this order is gone. Open it again.");
    for (const o of old.filter((x) => Number(x.billed) > 0)) {
      const l = lines.find((x) => x.id === o.id);
      if (!l) throw new UserError(`“${o.description}” is on a bill already, so its line stays.`);
      if (baseQty(l) < Number(o.billedOwn)) throw new UserError(`${o.billed}${o.unit ? ` ${o.unit}` : ""} of “${o.description}” are on a bill already: the order cannot be for less.`);
      if (l.itemId !== o.itemId) throw new UserError(`“${o.description}” is on a bill already, so it stays the same item.`);
    }
    await tx.update(P).set(header).where(eq(P.id, was.id));
    await tx.delete(I).where(and(eq(I.purchaseOrderId, was.id), ids.length ? notInArray(I.id, ids) : undefined));
    for (const [i, l] of lines.entries()) {
      if (l.id) await tx.update(I).set(row(l, i)).where(eq(I.id, l.id));
      else await tx.insert(I).values({ ...row(l, i), purchaseOrderId: was.id });
    }
    await audit(tx, {
      userId: me.id,
      action: "purchase_order.edit",
      entity: "purchase_order",
      entityId: was.id,
      summary: `${was.number} to ${supplier.name} changed: ${money(was.total, book)} to ${money(t.total, book)}`,
      before: { supplierId: was.supplierId, orderDate: was.orderDate, expectedOn: was.expectedOn, total: was.total },
      after: { supplierId: d.supplierId, orderDate: d.orderDate, expectedOn: d.expectedOn, total: t.total },
    });
    return { id: was.id, number: was.number };
  });
  revalidatePath("/", "layout");
  return r;
}

const why = z.string().trim().min(3, "Say why, in a few words").max(300);

/** The supplier will not send the rest: the order stops waiting, and what came stays as it was billed. */
export async function closePurchaseOrder(id: number, reason: string) {
  const me = await assertCan("purchaseOrders.edit");
  const endReason = parseInput(why, reason);
  await end(id, "closed", endReason, me.id);
}

/** An order nothing came of. With a bill it is closed instead. */
export async function cancelPurchaseOrder(id: number, reason: string) {
  const me = await assertCan("purchaseOrders.cancel");
  const endReason = parseInput(why, reason);
  await end(id, "cancelled", endReason, me.id);
}

async function end(id: number, status: "closed" | "cancelled", endReason: string, userId: number) {
  const orgId = await currentOrgId();
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const p = await lockOrder(tx, parseInput(idOf, id));
    if (p.status !== "open") throw new UserError(`${p.number} is ${p.status} already.`);
    const bills = await billsOf(tx, p.id);
    if (status === "cancelled" && bills.length) throw new UserError(`${bills.map((b) => b.number).join(", ")} ${bills.length === 1 ? "is" : "are"} made from ${p.number}. Close it instead: what came stays, the rest is no longer expected.`);
    if (status === "closed") {
      const [l] = (await tx.execute<{ left: number }>(sql`SELECT coalesce(sum(${LEFT}), 0)::float AS "left" FROM purchase_order_items i WHERE i.purchase_order_id = ${p.id}`)).rows;
      if (Number(l.left) <= 0) throw new UserError(`Everything on ${p.number} came already: there is nothing to close.`);
    }
    await tx.update(P).set({ status, endReason, endedAt: new Date(), updatedAt: new Date() }).where(eq(P.id, p.id));
    await audit(tx, { userId, action: `purchase_order.${status === "closed" ? "close" : "cancel"}`, entity: "purchase_order", entityId: p.id, summary: `${p.number} ${status}: ${endReason}`, before: { status: p.status }, after: { status } });
  });
  revalidatePath("/", "layout");
}

/** Opens a closed order again: the rest is coming after all. */
export async function reopenPurchaseOrder(id: number) {
  const me = await assertCan("purchaseOrders.edit");
  const orgId = await currentOrgId();
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const p = await lockOrder(tx, parseInput(idOf, id));
    if (p.status !== "closed") throw new UserError(p.status === "open" ? `${p.number} is open.` : `${p.number} was cancelled. Make a new order.`);
    await tx.update(P).set({ status: "open", endReason: "", endedAt: null, updatedAt: new Date() }).where(inArray(P.id, [p.id]));
    await audit(tx, { userId: me.id, action: "purchase_order.reopen", entity: "purchase_order", entityId: p.id, summary: `${p.number} opened again`, before: { status: p.status }, after: { status: "open" } });
  });
  revalidatePath("/", "layout");
}
