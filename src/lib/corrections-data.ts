import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { PaymentEdit } from "@/components/corrections-ui";
import { db, schema } from "@/db";
import type { getInvoice } from "@/lib/accounts-data";
import type { Book } from "@/lib/book";
import { versionOf } from "@/lib/corrections";
import type { Access } from "@/lib/auth/session";
import { lineStockOf } from "@/lib/inventory/data";
import { unitsOfItems } from "@/lib/items-data";
import { billTax } from "@/lib/purchases";
import { directInvoiceOptions, orderOptions, type getBill } from "@/lib/purchases-data";

/** What the forms that correct a saved document start with. */

type Saved<F extends (...a: never[]) => Promise<unknown>> = NonNullable<Awaited<ReturnType<F>>>;

/** The day the books are locked up to, when a document of this day is inside; null while it can change. */
export async function lockedUntil(orgId: number, day: string): Promise<string | null> {
  const [s] = await db.select({ lock: schema.accountingSettings.lockDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return s?.lock && day <= s.lock ? s.lock : null;
}

async function skus(ids: readonly (number | null)[]): Promise<Map<number, string>> {
  const want = [...new Set(ids.filter((i): i is number => !!i))];
  if (!want.length) return new Map();
  return new Map((await db.select({ id: schema.items.id, sku: schema.items.sku }).from(schema.items).where(inArray(schema.items.id, want))).map((r) => [r.id, r.sku]));
}

export async function invoiceToEdit(inv: Saved<typeof getInvoice>, orgId: number, access: Access) {
  const withStock = access.features.has("stock");
  const ids = inv.items.map((l) => l.itemId);
  const M = schema.stockMoves;
  const [version, lock, sku, stock, sold, units] = await Promise.all([
    versionOf("invoice", inv.id),
    lockedUntil(orgId, inv.issueDate),
    skus(ids),
    withStock ? lineStockOf(orgId, ids) : new Map<number, never>(),
    db.select({ itemId: M.itemId, qty: sql<number>`(-sum(${M.qty}))::float` }).from(M).where(and(eq(M.sourceType, "invoice"), eq(M.sourceId, inv.id), eq(M.kind, "sale"), eq(M.voided, false))).groupBy(M.itemId),
    unitsOfItems(ids, access),
  ]);
  // what it took itself comes back first, so it is there to sell again
  const back = new Map(sold.map((s) => [s.itemId, s.qty]));
  return {
    edit: {
      id: inv.id,
      number: inv.number,
      version,
      issueDate: inv.issueDate,
      customerRef: inv.customerRef,
      customerLocked: !!inv.orderId || !!inv.quoteId || !!inv.dealId || inv.payments.some((p) => !p.voidedAt),
      lockedUntil: lock,
    },
    lines: inv.items.map((l) => {
      const s = l.itemId ? stock.get(l.itemId) : undefined;
      return { id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, units: units.get(l.itemId ?? 0), unitPrice: l.unitPrice, lineKind: l.lineKind, taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null, stock: s ? { ...(s as { trackStock: boolean; trackSerials: boolean; onHand: number; unit: string }), onHand: (s as { onHand: number }).onHand + (back.get(l.itemId!) ?? 0) } : null, serials: l.serials };
    }),
  };
}

export async function billToEdit(b: Saved<typeof getBill>, orgId: number, access: Access, book: Book) {
  const withStock = access.features.has("stock");
  const ids = b.items.map((l) => l.itemId);
  const [version, lock, sku, stock, units] = await Promise.all([versionOf("bill", b.id), lockedUntil(orgId, b.billDate), skus(ids), withStock ? lineStockOf(orgId, ids) : null, unitsOfItems(ids, access)]);
  const usual = billTax(b.items, book).vat;
  return {
    id: b.id,
    number: b.number,
    version,
    supplierRef: b.supplierRef,
    billDate: b.billDate,
    termsDays: b.termsDays,
    category: b.category,
    orderId: b.orderId,
    invoiceId: b.invoiceId,
    notes: b.notes,
    vatTyped: usual === b.vatAmount ? null : b.vatAmount,
    lines: b.items.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, units: units.get(l.itemId ?? 0), unitCost: l.unitCost, taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null, trackSerials: !!(l.itemId && stock?.get(l.itemId)?.trackSerials), serials: l.serials })),
    supplierLocked: !!b.purchaseOrderId || b.payments.some((p) => !p.voidedAt),
    lockedUntil: lock,
  };
}

/** The sales a saved bill or expense can be for. The one it was entered for stays on the list, also when the list only offers open ones. */
export async function salesFor(b: Saved<typeof getBill>, withOrders: boolean) {
  const [orders, invoices] = await Promise.all([withOrders ? orderOptions() : [], directInvoiceOptions()]);
  return {
    orders: b.order && !orders.some((o) => o.id === b.order!.id) ? [b.order, ...orders] : orders,
    invoices: b.invoice && !invoices.some((i) => i.id === b.invoice!.id) ? [{ id: b.invoice.id, number: b.invoice.number, companyName: b.invoice.customerName }, ...invoices] : invoices,
  };
}

/** These payments as their correction window starts with them, by id. */
export async function paymentsToEdit(party: "customer" | "supplier", ids: readonly number[]): Promise<Map<number, PaymentEdit>> {
  if (!ids.length) return new Map();
  const P = party === "customer" ? schema.payments : schema.supplierPayments;
  const V = schema.documentVersions;
  const rows = await db
    .select({ id: P.id, number: P.number, paidOn: P.paidOn, amount: P.amount, method: P.method, reference: P.reference, notes: P.notes, bankAccountId: P.bankAccountId, version: sql<number>`(SELECT count(*)::int FROM ${V} v WHERE v.doc_type = ${party === "customer" ? "payment" : "supplier_payment"} AND v.doc_id = ${P.id})` })
    .from(P)
    // a cheque is not corrected: void it and enter it again
    .where(and(inArray(P.id, [...new Set(ids)]), ne(P.method, "cheque")));
  return new Map(rows.map((r) => [r.id, r]));
}
