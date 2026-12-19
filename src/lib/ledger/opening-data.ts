import "server-only";
import { sql } from "drizzle-orm";
import { exact } from "@/lib/money";
import type { Tx } from "@/lib/tx";
import { openingEntry } from "./documents";

export { openingEntry };
import type { PartyBalance } from "./opening";

/**
 * What each customer owed and what we owed each supplier on the evening before the cut-over, from the portal's own
 * documents: invoices (portal and Zoho opening ones) less credit notes and payments dated before the cut-over; bills
 * (and opening bills) less payments. Expenses are paid on the spot, so they owe nothing.
 */
export async function partyBalancesAt(tx: Tx, cutover: string): Promise<{ customers: PartyBalance[]; suppliers: PartyBalance[] }> {
  const customers = await tx.execute<{ id: number; name: string; amount: number }>(sql`
    SELECT c.id, c.name, round((coalesce(i.total, 0) - coalesce(cn.total, 0) - coalesce(p.total, 0))::numeric, 3)::float AS amount
    FROM contacts c
    LEFT JOIN (SELECT company_id, sum(total) total FROM invoices
               WHERE issue_date < ${cutover} AND NOT (kind = 'opening' AND status = 'cancelled') GROUP BY company_id) i ON i.company_id = c.id
    LEFT JOIN (SELECT inv.company_id, sum(cn.total) total FROM credit_notes cn JOIN invoices inv ON inv.id = cn.invoice_id
               WHERE cn.issue_date < ${cutover} GROUP BY inv.company_id) cn ON cn.company_id = c.id
    LEFT JOIN (SELECT inv.company_id, sum(a.amount) total FROM payment_allocations a JOIN invoices inv ON inv.id = a.invoice_id
               WHERE a.applied_on < ${cutover} AND a.voided_at IS NULL GROUP BY inv.company_id) p ON p.company_id = c.id
    WHERE i.total IS NOT NULL
    ORDER BY c.name`);
  const suppliers = await tx.execute<{ id: number; name: string; amount: number }>(sql`
    SELECT s.id, s.name, round((coalesce(b.total, 0) - coalesce(p.total, 0))::numeric, 3)::float AS amount
    FROM contacts s
    JOIN (SELECT supplier_id, sum(total) total FROM bills
          WHERE bill_date < ${cutover} AND status <> 'void' AND kind IN ('bill', 'opening') GROUP BY supplier_id) b ON b.supplier_id = s.id
    LEFT JOIN (SELECT bb.supplier_id, sum(a.amount) total FROM supplier_payment_allocations a JOIN bills bb ON bb.id = a.bill_id
               WHERE a.applied_on < ${cutover} AND a.voided_at IS NULL AND bb.kind IN ('bill', 'opening') GROUP BY bb.supplier_id) p ON p.supplier_id = s.id
    ORDER BY s.name`);
  return {
    customers: customers.rows.filter((r) => Math.abs(r.amount) >= 0.0005),
    suppliers: suppliers.rows.filter((r) => Math.abs(r.amount) >= 0.0005),
  };
}

/**
 * Money paid in advance and not used yet on the evening before the cut-over: receipts and payments dated before it, less
 * what was set against a paper or paid back by then.
 */
export async function advancesAt(tx: Tx, cutover: string): Promise<{ customers: PartyBalance[]; suppliers: PartyBalance[] }> {
  const left = async (side: "customer" | "supplier") => {
    const [pay, who, alloc, back] = side === "customer" ? [sql`payments`, sql`company_id`, sql`payment_allocations`, sql`payment_id`] : [sql`supplier_payments`, sql`supplier_id`, sql`supplier_payment_allocations`, sql`supplier_payment_id`];
    const r = await tx.execute<{ id: number; name: string; amount: number }>(sql`
      SELECT c.id, c.name, sum(p.amount
          - coalesce((SELECT sum(a.amount) FROM ${alloc} a WHERE a.payment_id = p.id AND a.voided_at IS NULL AND a.applied_on < ${cutover}), 0)
          - coalesce((SELECT sum(r.amount) FROM advance_refunds r WHERE r.${back} = p.id AND r.voided_at IS NULL AND r.refunded_on < ${cutover}), 0))::float AS amount
      FROM ${pay} p JOIN contacts c ON c.id = p.${who}
      WHERE p.voided_at IS NULL AND p.paid_on < ${cutover} GROUP BY c.id, c.name ORDER BY c.name`);
    return r.rows.filter((x) => Math.abs(x.amount) >= 0.0005).map((x) => ({ ...x, amount: exact(x.amount) }));
  };
  return { customers: await left("customer"), suppliers: await left("supplier") };
}
