import "server-only";
import { and, asc, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { OrderOption } from "@/components/purchases-ui";
import { db, schema } from "@/db";
import type { Access } from "@/lib/auth/session";
import { dealVisible, financeViewerOf, invoiceVisible, orderVisible, type Viewer } from "@/lib/auth/visibility";
import { directInvoiceOptions, orderOptions, projectOptions } from "@/lib/purchases-data";

/**
 * Purchase orders to suppliers (ZPO): the list, one order, and who may see and change them. The accounts team sees all of
 * them. A salesperson sees the ones they made and those bought for a sale they can see, and changes their own.
 */

export type PoStatus = "open" | "received" | "cancelled";
export const PO_STATUS_LABEL: Record<PoStatus, string> = { open: "Open", received: "Received", cancelled: "Cancelled" };

/** SQL condition: a purchase order this person may see. */
export function poVisible(v: Viewer, P = schema.purchaseOrders): SQL {
  if (v.seesAll) return sql`TRUE`;
  return sql`(${P.createdBy} = ${v.id}
    OR (${P.orderId} IS NOT NULL AND EXISTS (SELECT 1 FROM sales_orders po_o WHERE po_o.id = ${P.orderId} AND ${orderVisible(v, { dealId: sql`po_o.deal_id`, quoteId: sql`po_o.quote_id` })}))
    OR (${P.invoiceId} IS NOT NULL AND EXISTS (SELECT 1 FROM invoices po_i WHERE po_i.id = ${P.invoiceId} AND ${invoiceVisible(v, { dealId: sql`po_i.deal_id`, orderId: sql`po_i.order_id`, quoteId: sql`po_i.quote_id` })}))
    OR (${P.orderId} IS NULL AND ${P.invoiceId} IS NULL AND ${P.dealId} IS NOT NULL AND ${dealVisible(v, P.dealId)}))`;
}

/** Who may change or cancel it while it is open: the accounts team, and whoever made it. */
export const canChangePo = (access: Access, po: { createdBy: number | null; status: string }) => po.status === "open" && (access.finance || po.createdBy === access.user.id);

const B = alias(schema.bills, "po_bill");

/** Every purchase order the person may see, newest first, with its supplier, sale and bill. */
export async function poRows(access: Access, where?: SQL) {
  const P = schema.purchaseOrders;
  return db
    .select({
      id: P.id,
      number: P.number,
      status: P.status,
      poDate: P.poDate,
      expectedOn: P.expectedOn,
      total: P.total,
      supplierId: P.supplierId,
      supplier: schema.suppliers.name,
      orderId: P.orderId,
      orderNumber: schema.salesOrders.number,
      customer: schema.companies.name,
      billId: P.billId,
      billNumber: B.number,
      createdBy: P.createdBy,
      author: schema.users.name,
    })
    .from(P)
    .innerJoin(schema.suppliers, eq(schema.suppliers.id, P.supplierId))
    .leftJoin(schema.salesOrders, eq(schema.salesOrders.id, P.orderId))
    .leftJoin(schema.companies, eq(schema.companies.id, schema.salesOrders.companyId))
    .leftJoin(B, eq(B.id, P.billId))
    .leftJoin(schema.users, eq(schema.users.id, P.createdBy))
    .where(and(poVisible(financeViewerOf(access)), where))
    .orderBy(desc(P.poDate), desc(P.id));
}
export type PoRow = Awaited<ReturnType<typeof poRows>>[number];

/** One purchase order with its lines, supplier, sale and bill, or null when it is not there or not theirs to see. */
export async function getPo(access: Access, id: number) {
  const P = schema.purchaseOrders;
  const [po] = await db.select().from(P).where(and(eq(P.id, id), poVisible(financeViewerOf(access))));
  if (!po) return null;
  const S = schema.suppliers;
  const [[supplier], items, [order], [invoice], [project], [bill], [author]] = await Promise.all([
    db.select({ id: S.id, name: S.name, address: S.address, trn: S.trn, phone: S.phone, email: S.email, termsDays: S.termsDays }).from(S).where(eq(S.id, po.supplierId)),
    db.select().from(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, id)).orderBy(asc(schema.purchaseOrderItems.position), asc(schema.purchaseOrderItems.id)),
    po.orderId
      ? db.select({ id: schema.salesOrders.id, number: schema.salesOrders.number, companyName: schema.companies.name }).from(schema.salesOrders).innerJoin(schema.companies, eq(schema.companies.id, schema.salesOrders.companyId)).where(eq(schema.salesOrders.id, po.orderId))
      : [],
    po.invoiceId ? db.select({ id: schema.invoices.id, number: schema.invoices.number, companyName: schema.invoices.customerName }).from(schema.invoices).where(eq(schema.invoices.id, po.invoiceId)) : [],
    !po.orderId && !po.invoiceId && po.dealId
      ? db
          .select({ id: schema.deals.id, number: schema.projects.number, title: schema.deals.title, companyName: schema.companies.name })
          .from(schema.deals)
          .innerJoin(schema.companies, eq(schema.companies.id, schema.deals.companyId))
          .leftJoin(schema.projects, eq(schema.projects.dealId, schema.deals.id))
          .where(eq(schema.deals.id, po.dealId))
      : [],
    po.billId ? db.select({ id: schema.bills.id, number: schema.bills.number, status: schema.bills.status }).from(schema.bills).where(eq(schema.bills.id, po.billId)) : [],
    po.createdBy ? db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, po.createdBy)) : [],
  ]);
  return {
    ...po,
    supplier: supplier ?? null,
    items,
    order: order ?? null,
    invoice: invoice ?? null,
    project: project ? { id: project.id, number: project.number ?? "", companyName: `${project.title} · ${project.companyName}` } : null,
    bill: bill ?? null,
    author: author?.name ?? null,
  };
}
export type PoDetail = NonNullable<Awaited<ReturnType<typeof getPo>>>;

/** The sale a purchase order is for, as the editor names it ("o12", "i34", "p56"). */
export const poSale = (po: { orderId: number | null; invoiceId: number | null; dealId: number | null }) => (po.orderId ? `o${po.orderId}` : po.invoiceId ? `i${po.invoiceId}` : po.dealId ? `p${po.dealId}` : "");

/** The sales a purchase order can be bought for: all of them for the accounts team, only those they see for others. */
export async function poSaleOptions(access: Access): Promise<{ orders: OrderOption[]; invoices: OrderOption[]; projects: OrderOption[] }> {
  if (access.finance || access.seesAll) {
    const [orders, invoices, projects] = await Promise.all([orderOptions(), directInvoiceOptions(), projectOptions()]);
    return { orders, invoices, projects };
  }
  const v = financeViewerOf(access);
  const O = schema.salesOrders;
  const [orders, projects] = await Promise.all([
    db
      .select({ id: O.id, number: O.number, companyName: schema.companies.name })
      .from(O)
      .innerJoin(schema.companies, eq(schema.companies.id, O.companyId))
      .where(and(ne(O.status, "cancelled"), orderVisible(v, { dealId: O.dealId, quoteId: O.quoteId })))
      .orderBy(desc(O.createdAt))
      .limit(300),
    db
      .select({ id: schema.deals.id, number: schema.projects.number, title: schema.deals.title, companyName: schema.companies.name })
      .from(schema.projects)
      .innerJoin(schema.deals, eq(schema.deals.id, schema.projects.dealId))
      .innerJoin(schema.companies, eq(schema.companies.id, schema.deals.companyId))
      .where(and(eq(schema.deals.kind, "project"), ne(schema.deals.stage, "lost"), dealVisible(v, schema.deals.id)))
      .orderBy(desc(schema.projects.id))
      .limit(300),
  ]);
  return { orders, invoices: [], projects: projects.map((r) => ({ id: r.id, number: r.number, companyName: `${r.title} · ${r.companyName}` })) };
}

/** Sales order lines already asked for on an open purchase order (other than `except`): no need to order them again. */
export async function orderedLineIds(except = 0): Promise<Set<number>> {
  const I = schema.purchaseOrderItems;
  const P = schema.purchaseOrders;
  const rows = await db
    .select({ id: I.orderLineId })
    .from(I)
    .innerJoin(P, eq(P.id, I.poId))
    .where(and(eq(P.status, "open"), ne(P.id, except), sql`${I.orderLineId} IS NOT NULL`));
  return new Set(rows.map((r) => r.id!));
}

/** The purchase orders bought for one sales order (its page). */
export async function posOfOrder(access: Access, orderId: number) {
  return poRows(access, eq(schema.purchaseOrders.orderId, orderId));
}

/** The purchase order a bill received, if any (the bill's page). */
export async function poOfBill(billId: number) {
  const P = schema.purchaseOrders;
  const [r] = await db.select({ id: P.id, number: P.number }).from(P).where(eq(P.billId, billId));
  return r ?? null;
}

