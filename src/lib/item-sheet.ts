import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { can, seesCosts, type Access } from "@/lib/auth/session";
import { invoiceVisible, viewerOf } from "@/lib/auth/visibility";
import { waitingLines, type WaitingLine } from "@/lib/inventory/waiting";

/** Where a stock move came from, as a page to open. */
const SOURCE: Record<string, { label: string; href?: (id: number) => string }> = {
  bill: { label: "Bill", href: (id) => `/bills/${id}` },
  invoice: { label: "Invoice", href: (id) => `/invoices/${id}` },
  credit_note: { label: "Credit note", href: (id) => `/credit-notes/${id}` },
  debit_note: { label: "Debit note", href: (id) => `/debit-notes/${id}` },
  stock_adjustment: { label: "Adjustment", href: (id) => `/adjustments/${id}` },
  opening: { label: "Opening stock" },
};

export interface ItemSheet {
  id: number;
  sku: string;
  name: string;
  partNumber: string;
  aliases: string[];
  unit: string;
  trackStock: boolean;
  onHand: number;
  /** Null when this person does not see costs. */
  stockValue: number | null;
  avgCost: number | null;
  waiting: WaitingLine[];
  /** Invoices it was sold on (that this person may see): how many, and the latest. */
  sold: { count: number; qty: number; last: { id: number; number: string; date: string; customer: string; qty: number }[] };
  /** Bills it came on, latest first; null when this person does not see bills. */
  bought: { id: number; number: string; date: string; supplier: string; qty: number; unitCost: number | null }[] | null;
  /** The last stock moves; null when this person does not see stock. */
  moves: { id: number; date: string; kind: string; qty: number; after: number; source: string; href?: string }[] | null;
}

/** Everything about one item on one sheet beside the list: stock, what waits for a bill, where it was sold and bought. */
export async function itemSheet(access: Access, itemId: number): Promise<ItemSheet | null> {
  const v = viewerOf(access);
  const costs = seesCosts(access);
  const r = await db.execute<{ id: number; sku: string; name: string; part_number: string; aliases: string[]; unit: string; track_stock: boolean; on_hand: number; stock_value: number; avg_cost: number }>(
    sql`SELECT id, sku, name, part_number, aliases, unit, track_stock, on_hand::float, stock_value::float, avg_cost::float FROM items WHERE id = ${itemId}`,
  );
  const it = r.rows[0];
  if (!it) return null;
  const seen = invoiceVisible(v, sql`i.id`);
  const [waiting, count, last, bought, moves] = await Promise.all([
    can(access, "bills.see") || can(access, "invoices.see") ? waitingLines(v, { itemId, limit: 50 }) : Promise.resolve([]),
    db.execute<{ n: number; qty: number }>(sql`SELECT count(DISTINCT i.id)::int AS n, coalesce(sum(ii.qty * ii.unit_per), 0)::float AS qty FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.item_id = ${itemId} AND i.kind = 'sale' AND i.status <> 'cancelled' AND ${seen}`),
    db.execute<{ id: number; number: string; date: string; customer: string; qty: number }>(sql`
      SELECT i.id, i.number, i.issue_date::text AS date, i.customer_name AS customer, sum(ii.qty * ii.unit_per)::float AS qty
      FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE ii.item_id = ${itemId} AND i.kind = 'sale' AND i.status <> 'cancelled' AND ${seen}
      GROUP BY i.id ORDER BY i.issue_date DESC, i.id DESC LIMIT 20`),
    can(access, "bills.see")
      ? db.execute<{ id: number; number: string; date: string; supplier: string; qty: number; unit_cost: number }>(sql`
          SELECT b.id, b.number, b.bill_date::text AS date, coalesce(c.name, b.paid_to) AS supplier, sum(bi.qty * bi.unit_per)::float AS qty, (sum(bi.qty * bi.unit_cost) / nullif(sum(bi.qty * bi.unit_per), 0))::float AS unit_cost
          FROM bill_items bi JOIN bills b ON b.id = bi.bill_id LEFT JOIN contacts c ON c.id = b.supplier_id
          WHERE bi.item_id = ${itemId} AND b.status <> 'void'
          GROUP BY b.id, c.name ORDER BY b.bill_date DESC, b.id DESC LIMIT 20`)
      : null,
    can(access, "stock.see") && it.track_stock
      ? db.execute<{ id: number; date: string; kind: string; qty: number; after: number; source_type: string; source_id: number }>(sql`
          SELECT id, date::text, kind, qty::float, qty_after::float AS after, source_type, source_id FROM stock_moves
          WHERE item_id = ${itemId} AND NOT voided ORDER BY date DESC, id DESC LIMIT 15`)
      : null,
  ]);
  return {
    id: it.id,
    sku: it.sku,
    name: it.name,
    partNumber: it.part_number,
    aliases: it.aliases,
    unit: it.unit,
    trackStock: it.track_stock,
    onHand: Number(it.on_hand),
    stockValue: costs ? Number(it.stock_value) : null,
    avgCost: costs ? Number(it.avg_cost) : null,
    waiting,
    sold: { count: Number(count.rows[0]?.n ?? 0), qty: Number(count.rows[0]?.qty ?? 0), last: last.rows.map((x) => ({ ...x, qty: Number(x.qty) })) },
    bought: bought ? bought.rows.map((x) => ({ id: x.id, number: x.number, date: x.date, supplier: x.supplier, qty: Number(x.qty), unitCost: costs && x.unit_cost != null ? Number(x.unit_cost) : null })) : null,
    moves: moves ? moves.rows.map((m) => ({ id: m.id, date: m.date, kind: m.kind, qty: Number(m.qty), after: Number(m.after), source: SOURCE[m.source_type]?.label ?? m.source_type, href: SOURCE[m.source_type]?.href?.(m.source_id) })) : null,
  };
}
