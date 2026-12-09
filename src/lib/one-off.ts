import "server-only";
import { and, asc, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { schema } from "@/db";
import { stockMovesOn, stockSettings } from "@/lib/inventory/engine";
import { goodsName as norm, isDeliveryFee } from "@/lib/goods-name";
import { inStockOf, isProject } from "@/lib/ledger/period";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * Products typed by hand. From the stock start each one becomes a one-off item behind the scenes, so it takes its cost
 * the same way as an item from the list: sold first and bought later, bought in parts, or one bill for many sales.
 * One-off items stay out of the Items list until someone presses "Keep in Items".
 *
 * Not used for projects (their goods stay on the project), nor for documents saved before this existed: those keep
 * taking their cost from the bill linked to them.
 */

const I = schema.items;

export async function createOneOff(tx: Tx, orgId: number, name: string, userId: number | null): Promise<number> {
  // the SKU carries the item's own id, so it needs no number series
  const { rows } = await tx.execute<{ id: number }>(sql`SELECT nextval(pg_get_serial_sequence('items', 'id'))::int AS id`);
  const id = Number(rows[0].id);
  await tx.insert(I).values({ id, organizationId: orgId, sku: `ONE-${id}`, name: name.replace(/\s+/g, " ").trim().slice(0, 200), kind: "goods", trackStock: true, oneOff: true, createdBy: userId });
  return id;
}

/** One-off items in stock, newest first, without those bought for an order that is still open (other than `orderId`). */
async function freeOneOffs(tx: Tx, orgId: number, orderId: number | null = null) {
  return tx
    .select({ id: I.id, name: I.name })
    .from(I)
    .where(
      and(
        eq(I.organizationId, orgId),
        eq(I.oneOff, true),
        eq(I.isActive, true),
        gt(I.onHand, 0),
        sql`NOT EXISTS (SELECT 1 FROM sales_order_items soi JOIN sales_orders so ON so.id = soi.order_id WHERE soi.item_id = items.id AND so.status IN ('open', 'delivered') AND so.id <> ${orderId ?? 0})`,
      ),
    )
    .orderBy(sql`${I.id} DESC`);
}

/* ---------- invoices ---------- */

interface SoldLine {
  description: string;
  qty: number;
  unitPrice: number;
  lineKind: "product" | "service";
  itemId?: number | null;
  noCost?: boolean;
}

/** A product typed by hand that needs a cost. A line at price 0 is only text. */
const typedProduct = (l: SoldLine) => !l.itemId && l.lineKind === "product" && l.qty > 0 && l.unitPrice > 0 && !l.noCost;

/**
 * The lines of an invoice about to be saved, each typed product with its one-off item: the one in stock under the same
 * name, or a new one that waits for a supplier bill. `old`: the lines it had, when it is edited.
 */
export async function invoiceOneOffs<L extends SoldLine>(tx: Tx, orgId: number, lines: readonly L[], o: { date: string; dealId: number | null; orderId?: number | null; invoiceId: number; userId: number | null; old?: readonly SoldLine[] }): Promise<L[]> {
  if (!lines.some(typedProduct)) return [...lines];
  if (!stockMovesOn(await stockSettings(tx, orgId), o.date) || (await isProject(tx, o.dealId))) return [...lines];
  // saved with typed products before they became items: its linked bill is its cost
  if (o.old?.some(typedProduct)) return [...lines];
  const free = await freeOneOffs(tx, orgId, o.orderId);
  // goods typed on a bill linked to this sale before they became items: they go to cost with the invoice
  const b = schema.bills;
  const linked = await tx.select({ id: b.id, kind: b.kind }).from(b).where(and(or(o.orderId ? eq(b.orderId, o.orderId) : undefined, eq(b.invoiceId, o.invoiceId)), ne(b.status, "void"), inArray(b.kind, ["bill", "expense"])));
  let waitingInBills = 0;
  for (const x of linked) waitingInBills += await inStockOf(tx, orgId, x.kind === "expense" ? "expense" : "bill", x.id);
  const out: L[] = [];
  for (const l of lines) {
    if (!typedProduct(l)) {
      out.push(l);
      continue;
    }
    const same = free.filter((f) => norm(f.name) === norm(l.description));
    if (same.length === 1) out.push({ ...l, itemId: same[0].id });
    else if (waitingInBills > 0) out.push(l);
    else out.push({ ...l, itemId: await createOneOff(tx, orgId, l.description, o.userId) });
  }
  return out;
}

/* ---------- bills and expenses ---------- */

interface BoughtLine {
  description: string;
  qty: number;
  itemId?: number | null;
  category?: string | null;
  /** The line of an open sales order these goods are for. */
  orderLineId?: number | null;
}

interface Waiting {
  itemId: number | null;
  orderLineId: number | null;
  name: string;
  qty: number;
}

/** The sold lines of an invoice (or an order's invoice) that still wait for a cost; `typed`: it also has typed products of the old kind. */
async function waitingOfInvoices(tx: Tx, orgId: number, invoiceIds: readonly number[]): Promise<{ waiting: Waiting[]; typed: boolean }> {
  const M = schema.stockMoves;
  const L = schema.invoiceItems;
  const waiting = await tx
    .select({ itemId: M.itemId, name: L.description, qty: M.uncostedQty })
    .from(M)
    .innerJoin(L, eq(L.id, M.sourceLineId))
    .where(and(eq(M.organizationId, orgId), eq(M.sourceType, "invoice"), inArray(M.sourceId, [...invoiceIds]), eq(M.kind, "sale"), gt(M.uncostedQty, 0)))
    .orderBy(asc(M.id));
  const lines = await tx.select().from(L).where(inArray(L.invoiceId, [...invoiceIds]));
  return { waiting: waiting.map((w) => ({ ...w, orderLineId: null })), typed: lines.some(typedProduct) };
}

/** The lines of an order not invoiced yet whose goods are not in stock. */
async function waitingOfOrder(tx: Tx, orderId: number): Promise<Waiting[]> {
  const L = schema.salesOrderItems;
  const rows = await tx.select({ id: L.id, name: L.description, qty: L.qty, unitPrice: L.unitPrice, itemId: L.itemId, lineKind: L.lineKind, kind: I.kind, onHand: I.onHand }).from(L).leftJoin(I, eq(I.id, L.itemId)).where(eq(L.orderId, orderId)).orderBy(asc(L.position), asc(L.id));
  return rows.filter((r) => r.unitPrice > 0 && r.kind !== "service" && (r.itemId || r.lineKind === "product") && !isDeliveryFee(r.name) && (r.itemId == null || (r.onHand ?? 0) < r.qty)).map((r) => ({ itemId: r.itemId, orderLineId: r.id, name: r.name, qty: r.qty }));
}

/** The item of an order line; a typed one gets its one-off item now, so the order's invoice sells these very goods. */
async function itemOfOrderLine(tx: Tx, orgId: number, orderLineId: number, userId: number | null): Promise<number> {
  const L = schema.salesOrderItems;
  const [l] = await tx.select({ itemId: L.itemId, description: L.description, status: schema.salesOrders.status }).from(L).innerJoin(schema.salesOrders, eq(schema.salesOrders.id, L.orderId)).where(eq(L.id, orderLineId)).for("update", { of: L });
  if (!l || !["open", "delivered"].includes(l.status)) throw new UserError("That sales order changed meanwhile. Pick the sold line again.");
  if (l.itemId) return l.itemId;
  const itemId = await createOneOff(tx, orgId, l.description, userId);
  await tx.update(L).set({ itemId }).where(eq(L.id, orderLineId));
  return itemId;
}

/**
 * The lines of a bill or expense about to be saved, each goods line typed by hand with its one-off item. Linked to a sale
 * that waits for its goods, the line must be one of them (picked, or the same name): guessing could give a laptop the cost
 * of a cable. Linked to a sale that has all its costs, it stays an extra cost of that sale. `old`: the lines before an edit.
 */
export async function billOneOffs<L extends BoughtLine>(tx: Tx, orgId: number, lines: readonly L[], o: { date: string; category: string; sale: { orderId: number | null; invoiceId: number | null; dealId: number | null } | null; userId: number | null; expense?: boolean; old?: readonly BoughtLine[] }): Promise<L[]> {
  const typedGoods = (l: BoughtLine) => !l.itemId && (l.category ?? o.category) === "cogs" && l.qty > 0;
  if (!lines.some(typedGoods)) return [...lines];
  if (!stockMovesOn(await stockSettings(tx, orgId), o.date) || (await isProject(tx, o.sale?.dealId))) return [...lines];
  const kept = new Set((o.old ?? []).filter(typedGoods).map((l) => norm(l.description)));

  // what the linked sale waits for, less what this bill's other lines already bring
  let waiting: Waiting[] = [];
  let oldSale = false;
  const linked = !!(o.sale?.orderId || o.sale?.invoiceId);
  if (linked) {
    const inv = schema.invoices;
    const invoices = await tx.select({ id: inv.id }).from(inv).where(and(o.sale!.invoiceId ? eq(inv.id, o.sale!.invoiceId) : eq(inv.orderId, o.sale!.orderId as number), eq(inv.status, "issued"), eq(inv.kind, "sale")));
    if (invoices.length) ({ waiting, typed: oldSale } = await waitingOfInvoices(tx, orgId, invoices.map((i) => i.id)));
    else if (o.sale!.orderId) waiting = await waitingOfOrder(tx, o.sale!.orderId);
    const picked = new Set(lines.map((l) => l.orderLineId).filter(Boolean));
    const brought = new Map<number, number>();
    for (const l of lines) if (l.itemId) brought.set(l.itemId, (brought.get(l.itemId) ?? 0) + l.qty);
    waiting = waiting.filter((w) => {
      if (w.orderLineId && picked.has(w.orderLineId)) return false;
      const have = w.itemId ? (brought.get(w.itemId) ?? 0) : 0;
      if (have > 0) brought.set(w.itemId as number, have - w.qty);
      return have < w.qty;
    });
  }

  const out: L[] = [];
  for (const l of lines) {
    if (!typedGoods(l)) {
      out.push(l);
      continue;
    }
    const name = norm(l.description);
    if (l.orderLineId) {
      out.push({ ...l, itemId: await itemOfOrderLine(tx, orgId, l.orderLineId, o.userId) });
      continue;
    }
    if (kept.has(name)) {
      out.push(l);
      continue;
    }
    if (linked) {
      const i = waiting.findIndex((w) => norm(w.name) === name);
      if (i >= 0) {
        const [w] = waiting.splice(i, 1);
        out.push({ ...l, itemId: w.itemId ?? (await itemOfOrderLine(tx, orgId, w.orderLineId as number, o.userId)) });
      } else if (oldSale || !waiting.length) out.push(l);
      else if (o.expense) throw new UserError("This sale is waiting for the bill of its goods. Enter the purchase as a supplier bill and pick the sold line it covers (Purchases › Sold without a cost), or choose another category if it is a delivery or other cost.");
      else throw new UserError(`"${l.description.slice(0, 60)}" matches no sold line. Pick it under "Waiting for a bill", or set the line to an other cost such as Fuel and transport.`);
      continue;
    }
    // bought for no sale in particular: goods a sale waits for under the same name, the same goods in stock, or new ones
    const { rows } = await tx.execute<{ id: number; name: string }>(sql`
      SELECT DISTINCT it.id, it.name FROM stock_moves m JOIN items it ON it.id = m.item_id JOIN invoices i ON i.id = m.source_id
      WHERE m.organization_id = ${orgId} AND m.source_type = 'invoice' AND m.kind = 'sale' AND m.uncosted_qty > 0 AND it.one_off AND i.status <> 'cancelled'`);
    const sold = rows.filter((r) => norm(r.name) === name);
    if (sold.length > 1) throw new UserError(`${sold.length} sales are waiting for "${l.description.slice(0, 60)}". Pick which one under "Waiting for a bill".`);
    const itemId = sold[0]?.id ?? (await freeOneOffs(tx, orgId)).find((f) => norm(f.name) === name)?.id ?? (await createOneOff(tx, orgId, l.description, o.userId));
    out.push({ ...l, itemId: Number(itemId) });
  }
  return out;
}
