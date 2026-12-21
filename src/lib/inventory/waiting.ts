import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { invoiceVisible, type Viewer } from "@/lib/auth/visibility";
import { exact } from "@/lib/money";

/**
 * Sold, not bought yet: the one place that says which sale lines still wait for a supplier bill. Every screen, badge
 * and check reads it, so they always agree.
 *
 * Two kinds, as the market leaders do it:
 * - "buy": a line bought for its sale (invoice_items.supply, set by the database): it waits until bill lines linked to
 *   it (bill_items.invoice_item_id) cover its quantity. Business Central's special order, NetSuite's drop ship.
 * - "short": a stock item sold beyond what was on the shelf: the units wait for the next bill of that item, oldest sale
 *   first (stock_moves.uncosted_qty, settled by lib/inventory/engine.ts addStock). Xero's backorder, QuickBooks.
 *
 * A cancelled invoice and an invoice credited in full wait for nothing. Quantities are in the item's own unit (or the
 * line's, for a line typed by hand).
 */

export interface WaitingLine {
  invoiceItemId: number;
  invoiceId: number;
  invoiceNumber: string;
  issueDate: string;
  companyId: number | null;
  customer: string;
  itemId: number | null;
  sku: string | null;
  description: string;
  unit: string;
  /** How many are still not covered by a bill. */
  qty: number;
  /** The sale's value of those units, before VAT. */
  amount: number;
  kind: "buy" | "short";
}

const LIVE = sql`i.kind = 'sale' AND i.status <> 'cancelled' AND i.credited_total < i.total`;

/** SQL: every waiting line, one row each (no visibility applied). */
const WAITING = sql`
  SELECT ii.id AS invoice_item_id, i.id AS invoice_id, i.number AS invoice_number, i.issue_date::text, i.company_id, i.customer_name AS customer,
    ii.item_id, it.sku, ii.description, coalesce(nullif(it.unit, ''), nullif(ii.unit, ''), '') AS unit,
    (ii.qty * ii.unit_per - coalesce((SELECT sum(bi.qty * bi.unit_per) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id WHERE bi.invoice_item_id = ii.id AND b.status <> 'void'), 0))::float AS qty,
    (ii.unit_price / nullif(ii.unit_per, 0))::float AS unit_price, 'buy' AS kind
  FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id LEFT JOIN items it ON it.id = ii.item_id
  WHERE ii.supply = 'buy' AND ${LIVE}
  UNION ALL
  SELECT ii.id, i.id, i.number, i.issue_date::text, i.company_id, i.customer_name,
    ii.item_id, it.sku, ii.description, it.unit,
    sum(m.uncosted_qty)::float, (ii.unit_price / nullif(ii.unit_per, 0))::float, 'short'
  FROM stock_moves m JOIN invoice_items ii ON ii.id = m.source_line_id JOIN invoices i ON i.id = ii.invoice_id JOIN items it ON it.id = ii.item_id
  WHERE m.source_type = 'invoice' AND m.kind = 'sale' AND NOT m.voided AND m.uncosted_qty > 0 AND ii.supply = 'stock' AND ${LIVE}
  GROUP BY ii.id, i.id, it.sku, it.unit`;

const visible = (v: Viewer): SQL => (v.seesAll ? sql`TRUE` : invoiceVisible(v, sql`w.invoice_id`));

/** The lines still waiting for a bill that this person may see, oldest sale first. */
export async function waitingLines(v: Viewer, opts: { invoiceId?: number; itemId?: number; limit?: number } = {}): Promise<WaitingLine[]> {
  const r = await db.execute<{ invoice_item_id: number; invoice_id: number; invoice_number: string; issue_date: string; company_id: number | null; customer: string; item_id: number | null; sku: string | null; description: string; unit: string; qty: number; unit_price: number; kind: "buy" | "short" }>(sql`
    SELECT * FROM (${WAITING}) w
    WHERE w.qty > 0.0005 AND ${visible(v)} ${opts.invoiceId ? sql`AND w.invoice_id = ${opts.invoiceId}` : sql``} ${opts.itemId ? sql`AND w.item_id = ${opts.itemId}` : sql``}
    ORDER BY w.issue_date, w.invoice_id, w.invoice_item_id
    LIMIT ${opts.limit ?? 500}`);
  return r.rows.map((x) => ({
    invoiceItemId: x.invoice_item_id,
    invoiceId: x.invoice_id,
    invoiceNumber: x.invoice_number,
    issueDate: x.issue_date,
    companyId: x.company_id,
    customer: x.customer,
    itemId: x.item_id,
    sku: x.sku,
    description: x.description,
    unit: x.unit,
    qty: Number(x.qty),
    amount: exact(Number(x.qty) * Number(x.unit_price ?? 0)),
    kind: x.kind,
  }));
}

/** SQL: the waiting lines this person may see (sold up to `upTo`), as rows with `name` (the customer) and `pos` (the day sold). */
export const waitingRows = (v: Viewer, upTo?: string): SQL =>
  sql`SELECT w.customer AS name, w.issue_date AS pos FROM (${WAITING}) w WHERE w.qty > 0.0005 AND ${visible(v)} ${upTo ? sql`AND w.issue_date <= ${upTo}` : sql``}`;

/** How many sale lines wait for a bill, and their sale value before VAT: for the badges and the home. `upTo`: sold by that day. */
export async function waitingCount(v: Viewer, upTo?: string): Promise<{ lines: number; amount: number }> {
  const r = await db.execute<{ lines: number; amount: number }>(sql`
    SELECT count(*)::int AS lines, coalesce(sum(w.qty * w.unit_price), 0)::float AS amount
    FROM (${WAITING}) w WHERE w.qty > 0.0005 AND ${visible(v)} ${upTo ? sql`AND w.issue_date <= ${upTo}` : sql``}`);
  return { lines: Number(r.rows[0]?.lines ?? 0), amount: exact(Number(r.rows[0]?.amount ?? 0)) };
}

/** How many waiting lines are on invoices this person made: their own loose ends (lib/loose-ends.ts). */
export async function waitingByMaker(userId: number): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM (${WAITING}) w JOIN invoices i ON i.id = w.invoice_id WHERE w.qty > 0.0005 AND i.created_by = ${userId}`);
  return Number(r.rows[0]?.n ?? 0);
}
