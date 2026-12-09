import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isDeliveryFee } from "@/lib/goods-name";

/**
 * Goods that are sold (invoice) or promised (open sales order) and have no supplier bill yet. The bill form offers them to
 * tick, and Purchases › Sold without a cost lists them per sale.
 */
export type WaitingLine = {
  key: string;
  /** The sale as the bill form names it: "o12" an order, "i34" a direct invoice, "p56" a project. */
  sale: string;
  /** Empty while the order is not invoiced. */
  invoiceId: number | null;
  invoiceLineId: number | null;
  orderLineId: number | null;
  number: string;
  date: string;
  customer: string;
  description: string;
  /** How many still need a bill. */
  qty: number;
  itemId: number | null;
  /** The item's SKU; empty for a product typed by hand. */
  sku: string | null;
  trackSerials: boolean;
  /** Our expected cost per unit, from the quote. */
  estCost: number | null;
  /** Typed on an invoice from before typed products took a cost by themselves: only a bill linked to the sale gives it one. */
  linkOnly: boolean;
};

/** Newest sale first. Sales dated before the books start are left out: their costs are not in these books. */
export async function waitingLines(orgId: number): Promise<WaitingLine[]> {
  const { rows } = await db.execute<WaitingLine>(sql`
    WITH books AS (SELECT coalesce((SELECT cutover_date FROM accounting_settings WHERE organization_id = ${orgId}), '1900-01-01'::date) AS cutover),
    inv AS (
      SELECT i.id, i.number, i.issue_date, i.customer_name, i.order_id, i.deal_id, coalesce(d.kind = 'project', false) AS project
      FROM invoices i CROSS JOIN books LEFT JOIN deals d ON d.id = i.deal_id
      WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date >= books.cutover AND i.subtotal > i.credited_net
    )
    SELECT 's' || m.id AS key, CASE WHEN i.project THEN 'p' || i.deal_id WHEN i.order_id IS NOT NULL THEN 'o' || i.order_id ELSE 'i' || i.id END AS sale,
      i.id AS "invoiceId", l.id AS "invoiceLineId", NULL::int AS "orderLineId", i.number, i.issue_date::text AS date, i.customer_name AS customer,
      l.description, m.uncosted_qty::float AS qty, it.id AS "itemId", CASE WHEN it.one_off THEN NULL ELSE it.sku END AS sku, it.track_serials AS "trackSerials",
      l.est_cost::float AS "estCost", false AS "linkOnly"
    FROM stock_moves m JOIN inv i ON i.id = m.source_id JOIN invoice_items l ON l.id = m.source_line_id JOIN items it ON it.id = m.item_id
    WHERE m.source_type = 'invoice' AND m.kind = 'sale' AND m.uncosted_qty > 0
    UNION ALL
    SELECT 't' || l.id, CASE WHEN i.order_id IS NOT NULL THEN 'o' || i.order_id ELSE 'i' || i.id END,
      i.id, l.id, NULL, i.number, i.issue_date::text, i.customer_name, l.description, l.qty::float, it.id, it.sku, false, l.est_cost::float, true
    FROM inv i JOIN invoice_items l ON l.invoice_id = i.id LEFT JOIN items it ON it.id = l.item_id
    WHERE NOT i.project AND l.line_kind = 'product' AND NOT l.no_cost AND l.unit_price > 0
      AND NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.source_type = 'invoice' AND m.source_id = i.id AND m.source_line_id = l.id AND m.kind = 'sale')
      AND NOT EXISTS (SELECT 1 FROM bills b JOIN bill_items bi ON bi.bill_id = b.id WHERE b.status <> 'void' AND b.kind IN ('bill', 'expense') AND coalesce(bi.category, b.category) = 'cogs'
        AND (b.invoice_id = i.id OR b.order_id = i.order_id))
    UNION ALL
    SELECT 'o' || l.id, 'o' || o.id, NULL, NULL, l.id, o.number, (o.created_at AT TIME ZONE 'Asia/Dubai')::date::text, c.name, l.description,
      (l.qty - greatest(coalesce(it.on_hand, 0), 0))::float, it.id, CASE WHEN it.one_off THEN NULL ELSE it.sku END, coalesce(it.track_serials, false), l.est_cost::float, false
    FROM sales_orders o CROSS JOIN books JOIN sales_order_items l ON l.order_id = o.id JOIN companies c ON c.id = o.company_id
      LEFT JOIN deals d ON d.id = o.deal_id LEFT JOIN items it ON it.id = l.item_id
    WHERE o.status IN ('open', 'delivered') AND d.kind IS DISTINCT FROM 'project' AND l.unit_price > 0 AND (l.item_id IS NOT NULL OR l.line_kind = 'product') AND l.qty > greatest(coalesce(it.on_hand, 0), 0)
      AND it.kind IS DISTINCT FROM 'service' AND it.track_stock IS DISTINCT FROM false AND (o.created_at AT TIME ZONE 'Asia/Dubai')::date >= books.cutover
      -- typed goods already billed the old way
      AND NOT (l.item_id IS NULL AND EXISTS (SELECT 1 FROM bills b JOIN bill_items bi ON bi.bill_id = b.id WHERE b.order_id = o.id AND b.status <> 'void' AND b.kind IN ('bill', 'expense') AND coalesce(bi.category, b.category) = 'cogs' AND bi.item_id IS NULL))
    ORDER BY date DESC, number DESC, key`);
  return rows.filter((r) => r.invoiceId || !isDeliveryFee(r.description));
}

/** How many invoices wait for a supplier bill (the sidebar number). */
export async function waitingInvoices(orgId: number): Promise<number> {
  return new Set((await waitingLines(orgId)).filter((l) => l.invoiceId && !l.sale.startsWith("p")).map((l) => l.invoiceId)).size;
}
