import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/lib/tx";
import { roundQty } from "@/lib/money";
import { UserError } from "@/lib/user-error";

/**
 * A bill line bought for a sale line (bill_items.invoice_item_id): the sale line must be one that waits for a bill
 * ("bought for this sale"), on a live invoice, for the same item, and the bills may not cover more than was sold.
 * Returns the one invoice all links point to, so the bill's own "bought for" follows its lines; null when they point to
 * several invoices or none.
 */
export async function assertBillLinks(
  tx: Tx,
  lines: readonly { invoiceItemId?: number | null; itemId?: number | null; qty: number; unitPer?: number | null; description: string }[],
  billId: number | null = null,
  /** A purchase order may order more than was sold: only what the line is, not how many, is checked. */
  opts: { qty?: boolean } = {},
): Promise<{ invoiceId: number; orderId: number | null } | null> {
  const linked = lines.filter((l) => l.invoiceItemId);
  if (!linked.length) return null;
  const ids = [...new Set(linked.map((l) => l.invoiceItemId as number))];
  const r = await tx.execute<{ id: number; invoice_id: number; order_id: number | null; number: string; item_id: number | null; supply: string; live: boolean; sold: number; billed: number; description: string }>(sql`
    SELECT ii.id, i.id AS invoice_id, i.order_id, i.number, ii.item_id, ii.supply, ii.description,
      (i.kind = 'sale' AND i.status <> 'cancelled') AS live,
      (ii.qty * ii.unit_per)::float AS sold,
      coalesce((SELECT sum(bi.qty * bi.unit_per) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
        WHERE bi.invoice_item_id = ii.id AND b.status <> 'void' AND b.id IS DISTINCT FROM ${billId}), 0)::float AS billed
    FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
    WHERE ii.id IN (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  const rows = new Map(r.rows.map((x) => [x.id, x]));
  const taken = new Map<number, number>();
  for (const l of linked) {
    const s = rows.get(l.invoiceItemId as number);
    if (!s) throw new UserError(`"${l.description}": the sale line it was bought for no longer exists.`);
    if (!s.live) throw new UserError(`"${l.description}": invoice ${s.number} was cancelled, so nothing is bought for it any more.`);
    if (s.supply !== "buy") throw new UserError(`"${l.description}": that line of ${s.number} comes from stock; the bill of the item fills it without a link.`);
    if (s.item_id && l.itemId !== s.item_id) throw new UserError(`"${l.description}": invoice ${s.number} sold another item on that line. Pick the same item, or take the link off.`);
    if (opts.qty === false) continue;
    const qty = roundQty((taken.get(s.id) ?? 0) + l.qty * (l.unitPer ?? 1));
    taken.set(s.id, qty);
    const left = roundQty(Number(s.sold) - Number(s.billed));
    if (qty > left + 0.0005) throw new UserError(`"${l.description}": invoice ${s.number} sold ${roundQty(Number(s.sold))}, and bills already cover ${roundQty(Number(s.billed))}. This bill can cover ${Math.max(left, 0)} more.`);
  }
  const invoices = new Set(r.rows.map((x) => x.invoice_id));
  if (invoices.size !== 1) return null;
  const one = r.rows[0];
  return { invoiceId: one.invoice_id, orderId: one.order_id };
}

/** A bill line made from a purchase order line carries on that line's sale link (an order made for what was sold). */
export async function withPoLinks<L extends { poItemId?: number | null; invoiceItemId?: number | null }>(tx: Tx, lines: L[]): Promise<L[]> {
  const ids = lines.flatMap((l) => (l.poItemId && !l.invoiceItemId ? [l.poItemId] : []));
  if (!ids.length) return lines;
  const r = await tx.execute<{ id: number; invoice_item_id: number | null }>(sql`SELECT p.id, p.invoice_item_id FROM purchase_order_items p JOIN invoice_items ii ON ii.id = p.invoice_item_id AND ii.supply = 'buy' WHERE p.id IN (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  const by = new Map(r.rows.map((x) => [x.id, x.invoice_item_id]));
  return lines.map((l) => (l.poItemId && !l.invoiceItemId && by.get(l.poItemId) ? { ...l, invoiceItemId: by.get(l.poItemId) } : l));
}

/** The one invoice a bill's linked lines were bought for, when there is just one: the bill's "bought for" follows its lines. */
export async function linesInvoice(lines: readonly { invoiceItemId?: number | null }[]): Promise<number | null> {
  const ids = [...new Set(lines.flatMap((l) => (l.invoiceItemId ? [l.invoiceItemId] : [])))];
  if (!ids.length) return null;
  const r = await db.execute<{ invoice_id: number }>(sql`SELECT DISTINCT invoice_id FROM invoice_items WHERE id IN (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  return r.rows.length === 1 ? r.rows[0].invoice_id : null;
}

/** An invoice correction keeps what bills were bought for: a line a bill covers stays, for the same item, and not below what is billed. */
export async function assertBilledLinesKept(tx: Tx, invoiceId: number, next: readonly { id: number | null; itemId: number | null; qty: number; unitPer?: number | null; description: string }[]) {
  const r = await tx.execute<{ id: number; item_id: number | null; description: string; billed: number; bills: string }>(sql`
    SELECT ii.id, ii.item_id, ii.description, sum(bi.qty * bi.unit_per)::float AS billed, string_agg(DISTINCT b.number, ', ') AS bills
    FROM invoice_items ii JOIN bill_items bi ON bi.invoice_item_id = ii.id JOIN bills b ON b.id = bi.bill_id AND b.status <> 'void'
    WHERE ii.invoice_id = ${invoiceId} GROUP BY ii.id`);
  for (const o of r.rows) {
    const l = next.find((x) => x.id === o.id);
    if (!l) throw new UserError(`"${o.description}" was bought for this invoice on ${o.bills}, so the line stays. Correct the bill first.`);
    if (o.item_id && l.itemId !== o.item_id) throw new UserError(`"${o.description}" was bought for this invoice on ${o.bills}, so its item stays. Correct the bill first.`);
    if (roundQty(l.qty * (l.unitPer ?? 1)) + 0.0005 < Number(o.billed)) throw new UserError(`"${o.description}": ${o.bills} already cover ${roundQty(Number(o.billed))}, so the line cannot go below that. Correct the bill first.`);
  }
}
