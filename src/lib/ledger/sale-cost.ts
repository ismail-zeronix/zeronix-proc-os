import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { exact } from "@/lib/money";

/**
 * What a sale cost, read from the books so it always agrees with the profit and loss: its stock items at average cost,
 * and the bills entered for it. A bill's stock items are not a cost yet (they are on the shelf), so they are not counted
 * twice. A document that is not in the books (from before they started) counts with its own amount.
 */

const costLines = (which: SQL) => sql`
  SELECT sum(l.debit - l.credit) FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id JOIN accounts a ON a.id = l.account_id
  WHERE a.type = 'expense' AND (${which})`;

/** SQL: what the bill or expense with alias \`b\` cost, before VAT we reclaim, less its debit notes. */
export const billCostSql = sql`coalesce((${costLines(sql`(e.source_type IN ('bill', 'expense') AND e.source_id = b.id) OR (e.source_type = 'debit_note' AND e.source_id IN (SELECT dn.id FROM debit_notes dn WHERE dn.bill_id = b.id))`)}),
  CASE WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.source_type IN ('bill', 'expense') AND e.source_id = b.id) THEN 0 ELSE b.subtotal - b.credited_net END)`;

/** SQL: what the stock items sold on an invoice cost, less what came back; null when none were sold from stock. */
export const stockCostSql = (invoiceId: SQL): SQL =>
  sql`(${costLines(sql`(e.source_type = 'invoice' AND e.source_id = ${invoiceId}) OR (e.source_type = 'credit_note' AND e.source_id IN (SELECT cn.id FROM credit_notes cn WHERE cn.invoice_id = ${invoiceId}))`)})`;

/** SQL: the bill with alias \`b\` was entered for the invoice with alias \`i\`, or for its order. */
export const boughtFor = sql`(b.invoice_id = i.id OR (i.order_id IS NOT NULL AND b.order_id = i.order_id)) AND b.status <> 'void'`;

/**
 * SQL: what the lines of bills entered for no one sale (one bill for several invoices) cost the invoice with alias \`i\`:
 * the bill lines bought for its lines. A bill entered for the sale counts whole through `boughtFor` instead.
 */
export const linkedCostSql = sql`coalesce((SELECT sum(bi.qty * bi.unit_cost) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id JOIN invoice_items ii ON ii.id = bi.invoice_item_id
  WHERE ii.invoice_id = i.id AND b.status <> 'void' AND b.invoice_id IS NULL AND b.order_id IS NULL), 0)`;

/** SQL: the invoice with alias \`i\` has a cost: items from stock, or a bill for goods or work bought in. */
export const hasCost = sql`(EXISTS (SELECT 1 FROM stock_moves m WHERE m.source_type = 'invoice' AND m.source_id = i.id AND m.kind = 'sale' AND NOT m.voided)
  OR EXISTS (SELECT 1 FROM bills b WHERE ${boughtFor} AND b.category IN ('cogs', 'services'))
  OR EXISTS (SELECT 1 FROM bill_items bi JOIN bills b ON b.id = bi.bill_id JOIN invoice_items ii ON ii.id = bi.invoice_item_id WHERE ii.invoice_id = i.id AND b.status <> 'void'))`;

/** The bills entered for no one sale whose lines were bought for these invoices' lines, with what those lines cost. */
export async function linkedBillCosts(where: { orderId: number } | { invoiceId: number }): Promise<Map<number, number>> {
  const r = await db.execute<{ id: number; cost: number }>(sql`SELECT b.id, sum(bi.qty * bi.unit_cost)::float AS cost FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
    JOIN invoice_items ii ON ii.id = bi.invoice_item_id JOIN invoices i ON i.id = ii.invoice_id
    WHERE b.status <> 'void' AND b.invoice_id IS NULL AND b.order_id IS NULL AND ${"orderId" in where ? sql`i.order_id = ${where.orderId}` : sql`i.id = ${where.invoiceId}`}
    GROUP BY b.id`);
  return new Map(r.rows.map((x) => [x.id, exact(Number(x.cost))]));
}

/** The cost of each of these bills, by id. */
export async function billCosts(ids: readonly number[]): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  const r = await db.execute<{ id: number; cost: number }>(sql`SELECT b.id, (${billCostSql})::float AS cost FROM bills b WHERE b.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  return new Map(r.rows.map((x) => [x.id, exact(Number(x.cost))]));
}

/** What the stock items sold on these invoices cost; null when none were sold from stock. */
export async function stockCost(where: { orderId: number } | { invoiceId: number }): Promise<number | null> {
  const r = await db.execute<{ cost: number | null }>(sql`SELECT sum(${stockCostSql(sql`i.id`)})::float AS cost FROM invoices i WHERE ${"orderId" in where ? sql`i.order_id = ${where.orderId}` : sql`i.id = ${where.invoiceId}`}`);
  const c = r.rows[0]?.cost;
  return c == null ? null : exact(Number(c));
}
