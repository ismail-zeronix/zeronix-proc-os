import "server-only";
import { type SQL, sql } from "drizzle-orm";
import { db } from "@/db";
import { billsByCategory } from "@/lib/bill-costs";
import { round2 } from "@/lib/quotation";
import { isOpenCost, saleResult, type SaleFacts, type SaleResult } from "@/lib/sale-cost-rules";

/**
 * Reads what each sale cost (rules in lib/sale-cost-rules.ts). Goods come from the ledger: stock items as their invoice
 * took them out of stock, typed goods as their linked bill was charged. A linked bill with no ledger entry (the ledger
 * off, or dated before it started) counts as it stands.
 */

export interface SaleCost extends SaleFacts, SaleResult {
  id: number;
  number: string;
  date: string;
  customer: string;
  companyId: number;
  orderId: number | null;
  orderNumber: string | null;
  /** Why the books cannot match this sale with its bill, in words; null when nothing looks wrong. */
  mismatch: string | null;
}

type Raw = Omit<SaleFacts, "project"> & {
  id: number;
  number: string;
  date: string;
  customer: string;
  companyId: number;
  orderId: number | null;
  orderNumber: string | null;
  project: boolean;
  billTyped: boolean;
  billItems: boolean;
};

/** A linked goods bill typed by hand for an item sale, or the other way round: neither side ever meets the other. */
function mismatchOf(r: Raw): string | null {
  if (r.project) return null;
  if (r.uncostedUnits > 0 && r.typedNet <= 0 && r.billTyped) return "The linked bill is typed by hand, but this invoice sells items: their cost is still missing and would be counted twice once the items are bought. Pick the items on the bill's lines.";
  if (r.typedNet > 0 && r.typedCost <= 0 && r.billItems) return "The linked bill brought items into stock, but this invoice sells lines typed by hand: the goods still show as stock. Pick the items on the invoice's lines.";
  return null;
}

async function read(where: SQL): Promise<SaleCost[]> {
  const { rows } = await db.execute<Raw>(sql`
    WITH inv AS (
      SELECT i.*, coalesce(d.kind = 'project', false) AS is_project
      FROM invoices i LEFT JOIN deals d ON d.id = i.deal_id
      WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND ${where}
    ),
    split AS (SELECT * FROM ${billsByCategory} c),
    linked AS (
      SELECT i.id AS inv_id, b.id, b.category, CASE b.kind WHEN 'expense' THEN 'expense' ELSE 'bill' END AS source,
        coalesce((SELECT sum(c.net) FROM split c WHERE c.bill_id = b.id AND c.category = 'cogs'), 0) AS goods,
        coalesce((SELECT sum(c.net) FROM split c WHERE c.bill_id = b.id AND c.category <> 'cogs'), 0) AS other
      FROM inv i JOIN bills b ON b.status <> 'void' AND b.kind IN ('bill', 'expense') AND (b.invoice_id = i.id OR (i.order_id IS NOT NULL AND b.order_id = i.order_id))
    ),
    -- what an entry did to cost of goods (bought-in services and other costs are "direct"); a reversal counts with the entry it undoes
    moved AS (
      SELECT o.source_type, o.source_id, o.purpose, sum(l.debit - l.credit) AS cost
      FROM journal_entries o
      JOIN journal_entries e ON e.id = o.id OR e.reversal_of_id = o.id
      JOIN journal_lines l ON l.entry_id = e.id
      JOIN accounts a ON a.id = l.account_id AND a.subtype = 'cogs' AND a.system_key IS DISTINCT FROM 'project_costs'
      WHERE o.reversal_of_id IS NULL AND (
        (o.source_type = 'invoice' AND o.source_id IN (SELECT id FROM inv))
        OR (o.source_type = 'credit_note' AND o.source_id IN (SELECT c.id FROM credit_notes c JOIN inv ON inv.id = c.invoice_id))
        OR (o.source_type IN ('bill', 'expense') AND o.source_id IN (SELECT id FROM linked))
        OR (o.source_type = 'debit_note' AND o.source_id IN (SELECT n.id FROM debit_notes n JOIN linked ON linked.id = n.bill_id)))
      GROUP BY 1, 2, 3
    )
    SELECT i.id, i.number, i.issue_date::text AS date, i.customer_name AS customer, i.company_id AS "companyId", i.order_id AS "orderId", o.number AS "orderNumber",
      i.is_project AS project, i.subtotal::float AS subtotal, (i.subtotal - i.credited_net)::float AS sale,
      coalesce(g.goods, 0)::float AS "goodsNet", coalesce(g.typed, 0)::float AS "typedNet",
      coalesce((SELECT sum(m.uncosted_qty) FROM stock_moves m WHERE m.source_type = 'invoice' AND m.source_id = i.id AND m.kind = 'sale'), 0)::float AS "uncostedUnits",
      (coalesce((SELECT sum(cost) FROM moved WHERE source_type = 'invoice' AND source_id = i.id), 0)
        + coalesce((SELECT sum(cost) FROM moved JOIN credit_notes c ON c.id = moved.source_id WHERE moved.source_type = 'credit_note' AND moved.purpose = 'stock' AND c.invoice_id = i.id), 0))::float AS "stockCost",
      (coalesce((SELECT sum(moved.cost) FROM linked k JOIN moved ON moved.source_type = k.source AND moved.source_id = k.id WHERE k.inv_id = i.id), 0)
        + coalesce((SELECT sum(moved.cost) FROM linked k JOIN debit_notes n ON n.bill_id = k.id JOIN moved ON moved.source_type = 'debit_note' AND moved.source_id = n.id WHERE k.inv_id = i.id), 0)
        + coalesce((SELECT sum(cost) FROM moved JOIN credit_notes c ON c.id = moved.source_id WHERE moved.source_type = 'credit_note' AND moved.purpose <> 'stock' AND c.invoice_id = i.id), 0)
        + coalesce((SELECT sum(k.goods) FROM linked k WHERE k.inv_id = i.id AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.source_type = k.source AND e.source_id = k.id)), 0))::float AS "typedCost",
      coalesce((SELECT sum(k.other) FROM linked k WHERE k.inv_id = i.id), 0)::float AS direct,
      -- the cost saved on the invoice's own lines; sales from before lines kept it use the order's or quote's total
      coalesce(g.est, o.cost_total, q.cost_total)::float AS estimate, CASE WHEN g.est IS NOT NULL THEN g.est_covers ELSE coalesce(o.sold_with_cost, q.sold_with_cost) END::float AS "estimateCovers",
      CASE WHEN g.est IS NOT NULL THEN i.subtotal ELSE coalesce(o.subtotal, q.subtotal) END::float AS "quoteSubtotal", CASE WHEN g.est IS NOT NULL THEN g.est_missing ELSE coalesce(o.uncosted_lines, q.uncosted_lines, 0) END::int AS "uncostedLines",
      EXISTS (SELECT 1 FROM linked k JOIN bill_items bi ON bi.bill_id = k.id WHERE k.inv_id = i.id AND coalesce(bi.category, k.category) = 'cogs' AND bi.item_id IS NULL) AS "billTyped",
      EXISTS (SELECT 1 FROM linked k JOIN stock_moves m ON m.source_type = k.source AND m.source_id = k.id AND m.kind = 'purchase' WHERE k.inv_id = i.id AND NOT EXISTS (SELECT 1 FROM stock_moves v WHERE v.return_of_move_id = m.id AND v.kind = 'void')) AS "billItems"
    FROM inv i
    LEFT JOIN sales_orders o ON o.id = i.order_id
    LEFT JOIN quotes q ON q.id = i.quote_id
    LEFT JOIN LATERAL (
      SELECT sum(x.qty * x.unit_price) FILTER (WHERE x.line_kind = 'product' AND NOT x.no_cost) AS goods,
        sum(x.qty * x.est_cost) AS est, sum(x.qty * x.unit_price) FILTER (WHERE x.est_cost IS NOT NULL) AS est_covers,
        count(*) FILTER (WHERE x.est_cost IS NULL AND x.unit_price > 0 AND NOT x.no_cost) AS est_missing,
        sum(x.qty * x.unit_price) FILTER (WHERE x.line_kind = 'product' AND NOT x.no_cost AND NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.source_type = 'invoice' AND m.source_id = i.id AND m.kind = 'sale' AND m.source_line_id = x.id)) AS typed
      FROM invoice_items x WHERE x.invoice_id = i.id
    ) g ON true
    ORDER BY i.issue_date, i.id`);
  return rows.map((r) => {
    const f = { ...r, stockCost: round2(r.stockCost), typedCost: round2(r.typedCost), goodsNet: round2(r.goodsNet), typedNet: round2(r.typedNet) };
    return { ...f, ...saleResult(f), mismatch: mismatchOf(f) };
  });
}

/** Every live sale invoiced in a period. */
export const saleCosts = (from: string, to: string) => read(sql`i.issue_date BETWEEN ${from} AND ${to}`);

/** One invoice; null when it is cancelled or an opening balance. */
export const saleCostOf = async (invoiceId: number): Promise<SaleCost | null> => (await read(sql`i.id = ${invoiceId}`))[0] ?? null;

/** Sales in a period whose goods have no final cost yet, biggest first, and what those goods were sold for. */
export async function openCosts(from: string, to: string): Promise<{ list: SaleCost[]; goods: number }> {
  const list = (await saleCosts(from, to)).filter((s) => isOpenCost(s.state)).sort((a, b) => b.openGoods - a.openGoods);
  return { list, goods: round2(list.reduce((n, s) => n + s.openGoods, 0)) };
}
