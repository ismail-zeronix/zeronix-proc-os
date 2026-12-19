import "server-only";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { pickedContact } from "@/lib/contacts/data";
import { asUnit, unitChoices } from "@/lib/item-units";
import { unitsSeen } from "@/lib/items-data";
import { roundMoney } from "@/lib/money";
import { companyBook } from "@/lib/org";
import { getPurchaseOrder } from "@/lib/purchase-orders-data";

/**
 * What the bill form starts with for a purchase order: its supplier and terms, and the lines with what is still to come.
 * No lines when nothing is, or the order is not open. Null when there is no such order for this person.
 */
export async function billFromOrder(access: Access, id: number) {
  const p = can(access, "purchaseOrders.see") ? await getPurchaseOrder(id) : null;
  if (!p) return null;
  const lines = p.status === "open" ? p.lines.filter((l) => l.left > 0) : [];
  const ids = [...new Set(lines.flatMap((l) => (l.itemId ? [l.itemId] : [])))];
  const items = ids.length ? await db.select({ id: schema.items.id, sku: schema.items.sku, serials: schema.items.trackSerials, unit: schema.items.unit, units: schema.items.units, salePrice: schema.items.salePrice, purchasePrice: schema.items.purchasePrice }).from(schema.items).where(inArray(schema.items.id, ids)) : [];
  const of = new Map(items.map((i) => [i.id, i]));
  const dp = (await companyBook()).decimals;
  return {
    po: { id: p.id, number: p.number },
    supplier: await pickedContact(p.supplierId),
    orderId: p.orderId,
    termsDays: p.termsDays,
    lines: lines.map((l) => {
      const it = l.itemId ? of.get(l.itemId) : undefined;
      // a part of a carton came before: the rest is said in pieces
      const now = asUnit(l.leftOwn, l, it?.unit ?? "");
      const unitCost = now.unitPer === l.unitPer ? l.unitCost : roundMoney((l.unitCost * now.unitPer) / l.unitPer, dp);
      return { poItemId: l.id, toCome: now.qty, unit: now.unit, unitPer: now.unitPer, units: it ? unitsSeen(unitChoices(it), access) : undefined, description: l.description, unitCost, taxCode: l.taxCode, itemId: l.itemId, itemSku: it?.sku ?? null, trackSerials: access.features.has("serials") && !!it?.serials };
    }),
  };
}
export type BillFromOrder = NonNullable<Awaited<ReturnType<typeof billFromOrder>>>;
