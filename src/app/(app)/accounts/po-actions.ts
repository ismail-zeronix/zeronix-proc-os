"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertAnyApp, loadAccess } from "@/lib/auth/session";
import { canSeeDeal, canSeeInvoice, canSeeOrder, financeViewerOf } from "@/lib/auth/visibility";
import { assertSameVersion, consumeDraft, editorFields } from "@/lib/doc-drafts";
import { recordRevision } from "@/lib/doc-edit";
import type { Snapshot } from "@/lib/doc-edit-rules";
import { nextSeq } from "@/lib/doc-numbers";
import { termsLabel, yearNumber } from "@/lib/invoicing";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { billTax } from "@/lib/purchases";
import { canChangePo } from "@/lib/purchase-orders";
import { longDay, money } from "@/lib/quotation";
import { PURCHASE_TAX_CODES } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { dayString, toFils, toQty2 } from "@/lib/validation";

/**
 * Purchase orders to suppliers (lib/purchase-orders.ts). Anyone with Sales or Accounts makes one; its maker and the
 * accounts team change or cancel it while it is open. It posts nothing and moves no stock: Convert to bill does
 * (createBill with `purchaseOrderId`).
 */

const day = dayString("Pick a valid date");
const id = z.number().int().positive();

const lineSchema = z.object({
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty2),
  unitCost: z.number().min(0, "Cost cannot be below zero").max(1e10).transform(toFils),
  taxCode: z.enum(PURCHASE_TAX_CODES).default("SR"),
  itemId: id.nullable().optional(),
  /** The sales order line these goods are for. */
  orderLineId: id.nullable().optional(),
});

const poSchema = z.object({
  supplierId: id,
  poDate: day,
  expectedOn: day.nullable().optional(),
  termsDays: z.number().int().min(0).max(365),
  orderId: id.nullable().optional(),
  invoiceId: id.nullable().optional(),
  projectDealId: id.nullable().optional(),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(200),
  deliveryAddress: z.string().trim().max(500).default(""),
  supplierNote: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(2000).default(""),
  ...editorFields,
});
export type PoInput = z.input<typeof poSchema>;
const poEditSchema = poSchema.extend({ reason: z.string().trim().max(300).default("") });
export type PoEditInput = z.input<typeof poEditSchema>;

type Me = { id: number; name: string };

/** Who is saving, and whether they are the accounts team. */
async function saver(): Promise<{ me: Me; finance: boolean; access: NonNullable<Awaited<ReturnType<typeof loadAccess>>> }> {
  const me = await assertAnyApp("sales", "accounts");
  const access = (await loadAccess())!;
  return { me, finance: access.finance, access };
}

function refresh(po: { id?: number; orderId?: number | null; dealId?: number | null }) {
  for (const base of ["/accounts", "/sales"]) {
    revalidatePath(`${base}/purchase-orders`);
    if (po.id) revalidatePath(`${base}/purchase-orders/${po.id}`);
    if (po.orderId) revalidatePath(`${base}/orders/${po.orderId}`);
  }
  if (po.dealId) revalidatePath(`/crm/deals/${po.dealId}`);
}

/** The sale it is bought for, checked: it exists, is not cancelled, and the person may see it. */
async function saleOf(access: NonNullable<Awaited<ReturnType<typeof loadAccess>>>, d: { orderId?: number | null; invoiceId?: number | null; projectDealId?: number | null }) {
  const picked = [d.orderId, d.invoiceId, d.projectDealId].filter(Boolean).length;
  if (picked > 1) throw new UserError("Pick one sale or project.");
  const v = financeViewerOf(access);
  if (d.orderId) {
    const [o] = await db.select({ id: schema.salesOrders.id, number: schema.salesOrders.number, status: schema.salesOrders.status, dealId: schema.salesOrders.dealId, companyId: schema.salesOrders.companyId }).from(schema.salesOrders).where(eq(schema.salesOrders.id, d.orderId));
    if (!o || !(await canSeeOrder(v, o.id))) throw new UserError("That sales order no longer exists.");
    if (o.status === "cancelled") throw new UserError(`Sales order ${o.number} is cancelled.`);
    return { orderId: o.id, invoiceId: null, dealId: o.dealId, companyId: o.companyId, label: `order ${o.number}` };
  }
  if (d.invoiceId) {
    const [i] = await db.select({ id: schema.invoices.id, number: schema.invoices.number, status: schema.invoices.status, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId, companyId: schema.invoices.companyId }).from(schema.invoices).where(eq(schema.invoices.id, d.invoiceId));
    if (!i || !(await canSeeInvoice(v, i.id))) throw new UserError("That invoice no longer exists.");
    if (i.status === "cancelled") throw new UserError(`Invoice ${i.number} was cancelled.`);
    // an invoice made from an order keeps its costs on the order
    return { orderId: i.orderId, invoiceId: i.orderId ? null : i.id, dealId: i.dealId, companyId: i.companyId, label: `invoice ${i.number}` };
  }
  if (d.projectDealId) {
    const [p] = await db.select({ id: schema.deals.id, kind: schema.deals.kind, title: schema.deals.title, companyId: schema.deals.companyId }).from(schema.deals).where(eq(schema.deals.id, d.projectDealId));
    if (!p || p.kind !== "project" || !(await canSeeDeal(v, p.id))) throw new UserError("That project no longer exists.");
    return { orderId: null, invoiceId: null, dealId: p.id, companyId: p.companyId, label: `project ${p.title}` };
  }
  return null;
}

/** Order lines that belong to the order it is for; any other link is dropped. */
async function linesFor(tx: Tx, orderId: number | null, lines: z.output<typeof lineSchema>[]) {
  const asked = lines.map((l) => l.orderLineId).filter((x): x is number => !!x);
  const ok = new Set(orderId && asked.length ? (await tx.select({ id: schema.salesOrderItems.id }).from(schema.salesOrderItems).where(and(eq(schema.salesOrderItems.orderId, orderId), inArray(schema.salesOrderItems.id, asked)))).map((r) => r.id) : []);
  return lines.map((l) => ({ ...l, orderLineId: l.orderLineId && ok.has(l.orderLineId) ? l.orderLineId : null }));
}

async function checks(d: z.output<typeof poSchema>) {
  if (d.expectedOn && d.expectedOn < d.poDate) throw new UserError("Delivery is expected before the order date.");
  const [s] = await db.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, d.supplierId));
  if (!s) throw new UserError("That supplier no longer exists.");
  const t = billTax(d.lines);
  if (!(t.total > 0)) throw new UserError("Add the cost of the goods: the order total must be above zero.");
  return { supplier: s, t };
}

async function writeLines(tx: Tx, poId: number, lines: Awaited<ReturnType<typeof linesFor>>) {
  await tx.insert(schema.purchaseOrderItems).values(lines.map((l, position) => ({ poId, position, description: l.description, qty: l.qty, unitCost: l.unitCost, taxCode: l.taxCode, itemId: l.itemId ?? null, orderLineId: l.orderLineId })));
}

async function poSnapshot(tx: Tx, poId: number): Promise<Snapshot> {
  const P = schema.purchaseOrders;
  const I = schema.purchaseOrderItems;
  const [r] = await tx.select({ supplier: schema.suppliers.name, poDate: P.poDate, expectedOn: P.expectedOn, termsDays: P.termsDays, deliveryAddress: P.deliveryAddress, supplierNote: P.supplierNote, notes: P.notes, subtotal: P.subtotal, vatAmount: P.vatAmount, total: P.total }).from(P).innerJoin(schema.suppliers, eq(schema.suppliers.id, P.supplierId)).where(eq(P.id, poId));
  const lines = await tx.select({ description: I.description, qty: I.qty, unitCost: I.unitCost, taxCode: I.taxCode }).from(I).where(eq(I.poId, poId)).orderBy(asc(I.position), asc(I.id));
  return { ...r, expectedOn: r.expectedOn ? longDay(r.expectedOn) : "", termsDays: termsLabel(r.termsDays), lines: lines.map((l) => `${l.description} · ${l.qty} × ${money(l.unitCost)} · ${l.taxCode}`) };
}

/** A new purchase order. */
export async function createPurchaseOrder(input: PoInput) {
  const { me, access } = await saver();
  const d = parseInput(poSchema, input);
  const { supplier, t } = await checks(d);
  const sale = await saleOf(access, d);
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await consumeDraft(tx, me.id, d.draftId);
    const year = Number(d.poDate.slice(0, 4));
    const P = schema.purchaseOrders;
    const seq = await nextSeq(tx, "po", P, P.year, P.seq, year);
    const number = yearNumber("ZPO", year, seq);
    const [po] = await tx
      .insert(P)
      .values({
        year,
        seq,
        number,
        supplierId: d.supplierId,
        poDate: d.poDate,
        expectedOn: d.expectedOn ?? null,
        termsDays: d.termsDays,
        orderId: sale?.orderId ?? null,
        invoiceId: sale?.invoiceId ?? null,
        dealId: sale?.dealId ?? null,
        subtotal: t.subtotal,
        vatAmount: t.vat,
        total: t.total,
        deliveryAddress: d.deliveryAddress,
        supplierNote: d.supplierNote,
        notes: d.notes,
        createdBy: me.id,
      })
      .returning({ id: P.id });
    await writeLines(tx, po.id, await linesFor(tx, sale?.orderId ?? null, d.lines));
    if (sale?.dealId) await tx.insert(schema.activities).values({ type: "system", body: `Purchase order ${number} to ${supplier.name} for ${sale.label}: ${money(t.subtotal)} before VAT.`, dealId: sale.dealId, companyId: sale.companyId, userId: me.id });
    await audit(tx, { userId: me.id, action: "purchase_order.create", entity: "purchase_order", entityId: po.id, summary: `${number} to ${supplier.name}: ${money(t.total)}`, after: { number, supplierId: d.supplierId, poDate: d.poDate, orderId: sale?.orderId ?? null, subtotal: t.subtotal, vatAmount: t.vat, total: t.total } });
    return { id: po.id, number };
  });
  refresh({ id: r.id, orderId: sale?.orderId, dealId: sale?.dealId });
  return r;
}

/** Changes an open purchase order: its maker or the accounts team. It keeps its number; History keeps what it said. */
export async function updatePurchaseOrder(poId: number, input: PoEditInput) {
  const { me, access } = await saver();
  const d = parseInput(poEditSchema, input);
  const { t } = await checks(d);
  const sale = await saleOf(access, d);
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const P = schema.purchaseOrders;
    const [po] = await tx.select().from(P).where(eq(P.id, poId)).for("update");
    if (!po) throw new UserError("That purchase order no longer exists.");
    if (po.status !== "open") throw new UserError(`${po.number} is ${po.status}: it can no longer be changed.`);
    if (!canChangePo(access, po)) throw new UserError("Only whoever made this purchase order, or the accounts team, can change it.");
    await assertSameVersion(tx, "po", poId, d.version);
    await consumeDraft(tx, me.id, d.draftId);
    const before = await poSnapshot(tx, poId);
    await tx
      .update(P)
      .set({ supplierId: d.supplierId, poDate: d.poDate, expectedOn: d.expectedOn ?? null, termsDays: d.termsDays, orderId: sale?.orderId ?? null, invoiceId: sale?.invoiceId ?? null, dealId: sale?.dealId ?? null, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, deliveryAddress: d.deliveryAddress, supplierNote: d.supplierNote, notes: d.notes })
      .where(eq(P.id, poId));
    await tx.delete(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, poId));
    await writeLines(tx, poId, await linesFor(tx, sale?.orderId ?? null, d.lines));
    await recordRevision(tx, { orgId, userId: me.id, docType: "purchase_order", docId: poId, docNumber: po.number, reason: d.reason || "No reason given", before, after: await poSnapshot(tx, poId) });
    return { id: poId, number: po.number, orderIds: [po.orderId, sale?.orderId], dealId: sale?.dealId ?? po.dealId };
  });
  for (const orderId of new Set(r.orderIds)) refresh({ id: r.id, orderId, dealId: r.dealId });
  return { id: r.id, number: r.number };
}

/** Cancels an open purchase order (the supplier will not deliver, or it was a mistake). Its maker or the accounts team. */
export async function cancelPurchaseOrder(poId: number, reason: string) {
  const { me, access } = await saver();
  const why = parseInput(z.string().trim().min(3, "Say why it is cancelled").max(300), reason);
  const orgId = await currentOrgId();
  const po = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const P = schema.purchaseOrders;
    const [po] = await tx.select().from(P).where(eq(P.id, poId)).for("update");
    if (!po) throw new UserError("That purchase order no longer exists.");
    if (po.status !== "open") throw new UserError(`${po.number} is ${po.status}: only an open purchase order can be cancelled.`);
    if (!canChangePo(access, po)) throw new UserError("Only whoever made this purchase order, or the accounts team, can cancel it.");
    await tx.update(P).set({ status: "cancelled", cancelReason: why, cancelledAt: new Date() }).where(eq(P.id, poId));
    if (po.dealId) await tx.insert(schema.activities).values({ type: "system", body: `Purchase order ${po.number} cancelled: ${why}`, dealId: po.dealId, userId: me.id });
    await audit(tx, { userId: me.id, action: "purchase_order.cancel", entity: "purchase_order", entityId: po.id, summary: `${po.number} (${money(po.total)}) cancelled: ${why}`, before: { status: po.status }, after: { status: "cancelled", reason: why } });
    return po;
  });
  refresh(po);
}
