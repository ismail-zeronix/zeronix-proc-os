import "server-only";
import { asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { assertFeature } from "@/lib/access/plan";
import { addressText } from "@/lib/contacts/address";
import { dubaiToday } from "@/lib/dates";
import { likeOf, type ListState } from "@/lib/list-params";
import { asUnit, baseQty, type ItemUnit } from "@/lib/item-units";
import { ownQty } from "@/lib/item-units-sql";
import { exact, roundQty } from "@/lib/money";
import type { PoStateKey, PurchaseOrderPaper } from "@/lib/purchase-orders";
import { BILLED, comingOrders, LEFT, LEFT_OWN } from "@/lib/purchase-orders-sql";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

export interface PurchaseOrderRow {
  id: number;
  number: string;
  supplierId: number;
  supplierName: string;
  supplierRef: string;
  orderDate: string;
  expectedOn: string | null;
  orderId: number | null;
  orderNumber: string | null;
  status: string;
  subtotal: number;
  vatAmount: number;
  total: number;
  /** Quantities on the supplier's bills, and still to come. */
  billed: number;
  left: number;
  /** What is still to come, before VAT; nothing once the order is closed or cancelled. */
  coming: number;
}

const rowsOf = (where: SQL) => sql`
  SELECT p.id, p.number, p.supplier_id AS "supplierId", s.name AS "supplierName", p.supplier_ref AS "supplierRef", p.order_date::text AS "orderDate", p.expected_on::text AS "expectedOn",
    p.order_id AS "orderId", o.number AS "orderNumber", p.status, p.subtotal::float AS subtotal, p.vat_amount::float AS "vatAmount", p.total::float AS total,
    l.billed::float AS billed, l."left"::float AS "left", CASE WHEN p.status = 'open' THEN l.coming ELSE 0 END::float AS coming
  FROM purchase_orders p
  JOIN contacts s ON s.id = p.supplier_id
  LEFT JOIN sales_orders o ON o.id = p.order_id
  JOIN LATERAL (SELECT coalesce(sum(y.billed), 0) AS billed, coalesce(sum(y."left"), 0) AS "left", coalesce(sum(y."left" * y.unit_cost), 0) AS coming
    FROM (SELECT ${BILLED} AS billed, ${LEFT} AS "left", i.unit_cost FROM purchase_order_items i WHERE i.purchase_order_id = p.id) y) l ON true
  WHERE ${where}`;

const SORTS: Record<string, string> = { date: '"orderDate"', number: "number", supplier: '"supplierName"', expected: '"expectedOn"', total: "total", coming: "coming" };
export const PO_SORT_KEYS = Object.keys(SORTS);
const VIEWS: Record<string, PoStateKey[]> = { open: ["waiting", "part", "late"], late: ["late"], done: ["billed", "closed"], cancelled: ["cancelled"] };

/** One page of purchase orders, with how many are in each state and what is still to come. */
export async function purchaseOrderPage(view: string, l: ListState): Promise<{ rows: PurchaseOrderRow[]; total: number; counts: Record<string, number>; coming: Record<string, number> }> {
  const today = dubaiToday();
  const found = l.q ? sql`(p.number ILIKE ${likeOf(l.q)} OR s.name ILIKE ${likeOf(l.q)} OR p.supplier_ref ILIKE ${likeOf(l.q)} OR o.number ILIKE ${likeOf(l.q)})` : sql`true`;
  const base = sql`
    SELECT b.*, CASE WHEN b.status = 'cancelled' THEN 'cancelled' WHEN b."left" <= 0 THEN 'billed' WHEN b.status = 'closed' THEN 'closed' WHEN b."expectedOn" < ${today} THEN 'late' WHEN b.billed > 0 THEN 'part' ELSE 'waiting' END AS state
    FROM (${rowsOf(found)}) b`;
  const states = VIEWS[view];
  const where = states ? sql`WHERE x.state IN (${sql.join(states.map((s) => sql`${s}`), sql`, `)})` : sql``;
  const order = sql.raw(`${SORTS[l.sort] ?? '"orderDate"'} ${l.dir === "asc" ? "ASC" : "DESC"} NULLS LAST, id DESC`);
  const [page, groups] = await Promise.all([
    db.execute<PurchaseOrderRow & Record<string, unknown>>(sql`SELECT * FROM (${base}) x ${where} ORDER BY ${order} LIMIT ${l.size} OFFSET ${l.offset}`),
    db.execute<{ state: PoStateKey; n: number; coming: number }>(sql`SELECT x.state, count(*)::int AS n, coalesce(sum(x.coming), 0)::float AS coming FROM (${base}) x GROUP BY 1`),
  ]);
  const add = (keys: PoStateKey[], f: (g: { n: number; coming: number }) => number) => groups.rows.filter((g) => keys.includes(g.state)).reduce((s, g) => s + Number(f(g)), 0);
  const all = groups.rows.reduce((s, g) => s + Number(g.n), 0);
  return {
    rows: page.rows,
    total: states ? add(states, (g) => g.n) : all,
    counts: { all, ...Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, add(v, (g) => g.n)])) },
    coming: { open: exact(add(VIEWS.open, (g) => g.coming)), late: exact(add(VIEWS.late, (g) => g.coming)) },
  };
}

const list = async (where: SQL): Promise<PurchaseOrderRow[]> => (await db.execute<PurchaseOrderRow & Record<string, unknown>>(sql`${rowsOf(where)} ORDER BY p.order_date DESC, p.id DESC`)).rows;
export const purchaseOrdersById = (ids: number[]) => list(sql`p.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
export const purchaseOrdersOf = (of: { supplierId: number } | { orderId: number }) => list("supplierId" in of ? sql`p.supplier_id = ${of.supplierId}` : sql`p.order_id = ${of.orderId}`);

/** One order with its lines (what came, what is still to come), the bills made from it, the supplier and who made it. */
export const getPurchaseOrder = cache(async (id: number) => {
  const P = schema.purchaseOrders;
  const [p] = await db.select().from(P).where(eq(P.id, id));
  if (!p) return null;
  const I = schema.purchaseOrderItems;
  const [items, billed, bills, [supplier], order, author] = await Promise.all([
    db.select().from(I).where(eq(I.purchaseOrderId, id)).orderBy(asc(I.position), asc(I.id)),
    db.execute<{ id: number; billed: number; left: number; leftOwn: number }>(sql`SELECT i.id, ${BILLED}::float AS billed, ${LEFT}::float AS "left", ${LEFT_OWN}::float AS "leftOwn" FROM purchase_order_items i WHERE i.purchase_order_id = ${id}`),
    db.select({ id: schema.bills.id, number: schema.bills.number, supplierRef: schema.bills.supplierRef, billDate: schema.bills.billDate, total: schema.bills.total, status: schema.bills.status }).from(schema.bills).where(eq(schema.bills.purchaseOrderId, id)).orderBy(desc(schema.bills.billDate), desc(schema.bills.id)),
    db.select().from(schema.contacts).where(eq(schema.contacts.id, p.supplierId)),
    p.orderId
      ? db
          .select({ id: schema.salesOrders.id, number: schema.salesOrders.number, companyName: schema.contacts.name })
          .from(schema.salesOrders)
          .innerJoin(schema.contacts, eq(schema.contacts.id, schema.salesOrders.companyId))
          .where(eq(schema.salesOrders.id, p.orderId))
          .then((r) => r[0] ?? null)
      : null,
    p.createdBy ? db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, p.createdBy)).then((r) => r[0]?.name ?? "") : "",
  ]);
  const of = new Map(billed.rows.map((b) => [Number(b.id), b]));
  const lines = items.map((i) => {
    const x = of.get(i.id);
    // `leftOwn`: in the item's own unit, for a bill that brings a part of a carton
    return { ...i, billed: roundQty(Number(x?.billed ?? 0)), left: roundQty(Number(x?.left ?? i.qty)), leftOwn: roundQty(Number(x?.leftOwn ?? i.qty)) };
  });
  const sum = (f: (l: (typeof lines)[number]) => number) => roundQty(lines.reduce((s, l) => s + f(l), 0));
  return { ...p, lines, bills, supplier, order, author, billed: sum((l) => l.billed), left: sum((l) => l.left) };
});
export type PurchaseOrder = NonNullable<Awaited<ReturnType<typeof getPurchaseOrder>>>;

/** A saved order as the paper takes it. */
export const paperOfOrder = (p: PurchaseOrder): PurchaseOrderPaper => ({
  ...p,
  supplier: { name: p.supplier.name, nameAr: p.supplier.nameAr, address: addressText(p.supplier), phone: p.supplier.phone, trn: p.supplier.taxNumber },
  cancelled: p.status === "cancelled",
  preparedBy: p.author,
});

/** The open orders an item is still to come on, the soonest first. */
export async function comingOfItem(itemId: number): Promise<{ id: number; number: string; supplierName: string; expectedOn: string | null; left: number }[]> {
  const r = await db.execute<{ id: number; number: string; supplierName: string; expectedOn: string | null; left: number }>(sql`
    SELECT p.id, p.number, s.name AS "supplierName", p.expected_on::text AS "expectedOn", sum(${LEFT_OWN})::float AS "left"
    FROM purchase_order_items i JOIN purchase_orders p ON p.id = i.purchase_order_id JOIN contacts s ON s.id = p.supplier_id
    WHERE i.item_id = ${itemId} AND p.id IN (${comingOrders})
    GROUP BY p.id, p.number, s.name, p.expected_on HAVING sum(${LEFT}) > 0 ORDER BY p.expected_on NULLS LAST, p.id`);
  return r.rows;
}

/**
 * The goods of a customer order as lines for a supplier: what is not on another purchase order for it yet, at the item's
 * purchase price, or at the cost it was quoted with.
 */
export async function linesToOrder(orderId: number) {
  const r = await db.execute<{ description: string; qty: number; unit: string; unitPer: number; own: string | null; units: ItemUnit[] | null; price: number | null; quoted: number | null; taxCode: string; itemId: number | null; itemSku: string | null }>(sql`
    SELECT l.description, l.qty::float AS qty, l.unit, l.unit_per::float AS "unitPer", it.unit AS own, it.units, it.purchase_price::float AS price, (SELECT q.cost_aed FROM quote_items q WHERE q.quote_id = o.quote_id AND (q.item_id = l.item_id OR q.description = l.description) ORDER BY q.position LIMIT 1)::float AS quoted,
      coalesce(it.tax_code, 'SR') AS "taxCode", l.item_id AS "itemId", it.sku AS "itemSku"
    FROM sales_order_items l JOIN sales_orders o ON o.id = l.order_id LEFT JOIN items it ON it.id = l.item_id
    WHERE l.order_id = ${orderId} AND coalesce(it.kind, 'goods') = 'goods' ORDER BY l.position, l.id`);
  const on = await db.execute<{ itemId: number | null; description: string; qty: number }>(sql`
    SELECT i.item_id AS "itemId", i.description, ${ownQty("i")}::float AS qty FROM purchase_order_items i JOIN purchase_orders p ON p.id = i.purchase_order_id WHERE p.order_id = ${orderId} AND p.status <> 'cancelled'`);
  const ordered = on.rows.map((x) => ({ ...x }));
  return r.rows.flatMap((l) => {
    let qty = baseQty(l);
    for (const x of ordered) {
      if (l.itemId ? x.itemId !== l.itemId : x.description !== l.description) continue;
      const take = Math.min(qty, x.qty);
      qty = roundQty(qty - take);
      x.qty = roundQty(x.qty - take);
    }
    if (!(qty > 0)) return [];
    const now = asUnit(qty, l, l.own ?? "");
    const listed = l.units?.find((u) => u.name === now.unit && u.per === now.unitPer)?.purchasePrice ?? (l.price == null ? null : exact(l.price * now.unitPer));
    // quoted with a cost: per unit of the sale
    const unitCost = listed ?? (l.quoted == null ? null : exact((l.quoted * now.unitPer) / l.unitPer));
    return [{ description: l.description, ...now, unitCost, taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemSku }];
  });
}

/**
 * Checks a bill made from a purchase order, with the order locked until the bill is saved. A line may bring more than was
 * ordered, but not again what is billed in full already: that is the same delivery entered twice.
 */
export async function assertBillsOrder(tx: Tx, purchaseOrderId: number, supplierId: number, lines: readonly { description: string; poItemId?: number | null }[]): Promise<{ number: string; lines: { itemId: number | null; unit: string; unitPer: number }[] }> {
  await assertFeature("po");
  const P = schema.purchaseOrders;
  const [p] = await tx.select({ number: P.number, status: P.status, supplierId: P.supplierId }).from(P).where(eq(P.id, purchaseOrderId)).for("update");
  if (!p) throw new UserError("That purchase order no longer exists.");
  if (p.status !== "open") throw new UserError(`${p.number} is ${p.status}. ${p.status === "closed" ? "Open it again first, or enter the bill without it." : "Enter the bill without it."}`);
  if (p.supplierId !== supplierId) throw new UserError(`${p.number} is to another supplier.`);
  const ids = lines.flatMap((l) => (l.poItemId ? [l.poItemId] : []));
  if (!ids.length) throw new UserError(`No line of this bill comes from ${p.number}. Enter it without the order.`);
  const left = await tx.execute<{ id: number; left: number }>(sql`SELECT i.id, ${LEFT}::float AS "left" FROM purchase_order_items i WHERE i.purchase_order_id = ${purchaseOrderId} AND ${inArray(sql`i.id`, ids)}`);
  for (const l of lines) {
    if (!l.poItemId) continue;
    const line = left.rows.find((x) => Number(x.id) === l.poItemId);
    if (!line) throw new UserError(`${p.number} was changed meanwhile. Open it and make the bill again.`);
    if (Number(line.left) <= 0) throw new UserError(`“${l.description}” of ${p.number} is billed in full already. Check the bills of that order first.`);
  }
  const I = schema.purchaseOrderItems;
  return { number: p.number, lines: await tx.select({ itemId: I.itemId, unit: I.unit, unitPer: I.unitPer }).from(I).where(eq(I.purchaseOrderId, purchaseOrderId)) };
}
