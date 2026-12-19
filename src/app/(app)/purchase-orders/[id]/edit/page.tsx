import { inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { PurchaseOrderForm } from "@/components/documents/purchase-order-form";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { addressText } from "@/lib/contacts/address";
import { unitsOfItems } from "@/lib/items-data";
import { getPurchaseOrder } from "@/lib/purchase-orders-data";
import { orderOptions } from "@/lib/purchases-data";
import { quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Edit a purchase order" };

/** An open order in the form it was made with. One that is closed or cancelled goes back to its own page. */
export default async function EditPurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]/edit">) {
  const access = await requirePage("purchaseOrders.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const p = await getPurchaseOrder(id);
  if (!p) notFound();
  if (p.status !== "open") redirect(`/purchase-orders/${id}`);
  const ids = [...new Set(p.lines.flatMap((l) => (l.itemId ? [l.itemId] : [])))];
  const [orders, brand, items, units] = await Promise.all([access.features.has("orders") ? orderOptions() : [], quoteBrand(), ids.length ? db.select({ id: schema.items.id, sku: schema.items.sku }).from(schema.items).where(inArray(schema.items.id, ids)) : [], unitsOfItems(ids, access)]);
  const sku = new Map(items.map((i) => [i.id, i.sku]));
  const s = p.supplier;
  return (
    <PurchaseOrderForm
      // the order it was made for stays on the list, also when that one is no longer open
      orders={p.order && !orders.some((o) => o.id === p.order!.id) ? [p.order, ...orders] : orders}
      brand={brand}
      by={p.author}
      initial={{
        supplier: { id: s.id, name: s.name },
        to: { address: addressText(s), trn: s.taxNumber, phone: s.phone, nameAr: s.nameAr, paperLang: s.paperLang },
        orderId: p.orderId,
        lines: p.lines.map((l) => ({ id: l.id, billed: l.billed || undefined, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, units: units.get(l.itemId ?? 0), unitCost: l.unitCost, taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null })),
        edit: { id: p.id, number: p.number, seen: p.updatedAt.toISOString(), supplierRef: p.supplierRef, orderDate: p.orderDate, expectedOn: p.expectedOn, termsDays: p.termsDays, deliverTo: p.deliverTo, notes: p.notes },
      }}
    />
  );
}
