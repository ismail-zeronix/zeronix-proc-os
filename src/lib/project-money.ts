import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { round2 } from "@/lib/quotation";

/**
 * Accounts › Projects: the same projects as the Projects app (a deal of kind "project" with its ZPJ row), seen from the
 * money side. Sales and costs are read from the documents booked to the project's deal; profit from the ledger lines
 * that carry the deal (income less expenses and cost of sales), so it matches the books.
 */

export interface ProjectMoney {
  dealId: number;
  number: string;
  title: string;
  companyId: number;
  companyName: string;
  stage: string;
  status: string;
  /** What was agreed: its orders, else its accepted quote, else the deal value. Before VAT. */
  contract: number;
  /** Invoiced before VAT, less credit notes. */
  invoiced: number;
  /** Paid against its invoices. */
  received: number;
  /** Supplier bills booked to it (before VAT, less debit notes). */
  bills: number;
  expenses: number;
  /** From the ledger: income less costs on lines carrying this deal. */
  profit: number;
}

type Raw = Record<keyof ProjectMoney, string | number>;

export async function projectMoney(dealId?: number): Promise<ProjectMoney[]> {
  const rows = await db.execute<Raw>(sql`
    SELECT d.id AS "dealId", p.number, d.title, d.company_id AS "companyId", c.name AS "companyName", d.stage, p.status,
      coalesce(
        (SELECT sum(o.subtotal) FROM sales_orders o WHERE o.deal_id = d.id AND o.status <> 'cancelled'),
        (SELECT q.subtotal FROM quotes q WHERE q.deal_id = d.id AND q.status = 'accepted' ORDER BY q.decided_at DESC NULLS LAST LIMIT 1),
        d.value_aed, 0)::float AS contract,
      coalesce((SELECT sum(i.subtotal - i.credited_net) FROM invoices i WHERE i.deal_id = d.id AND i.kind = 'sale' AND i.status <> 'cancelled'), 0)::float AS invoiced,
      coalesce((SELECT sum(a.amount) FROM payment_allocations a JOIN invoices i ON i.id = a.invoice_id WHERE i.deal_id = d.id AND a.voided_at IS NULL), 0)::float AS received,
      coalesce((SELECT sum(b.subtotal - b.credited_net) FROM bills b WHERE b.deal_id = d.id AND b.kind = 'bill' AND b.status <> 'void'), 0)::float AS bills,
      coalesce((SELECT sum(b.subtotal - b.credited_net) FROM bills b WHERE b.deal_id = d.id AND b.kind = 'expense' AND b.status <> 'void'), 0)::float AS expenses,
      coalesce((SELECT sum(l.credit - l.debit) FROM journal_lines l JOIN accounts ac ON ac.id = l.account_id WHERE l.deal_id = d.id AND ac.type IN ('income', 'expense')), 0)::float AS profit
    FROM projects p
    JOIN deals d ON d.id = p.deal_id
    JOIN companies c ON c.id = d.company_id
    WHERE d.kind = 'project' ${dealId ? sql`AND d.id = ${dealId}` : sql``}
    ORDER BY (d.stage = 'lost'), p.id DESC
  `);
  return rows.rows.map((r) => ({
    dealId: Number(r.dealId),
    number: String(r.number),
    title: String(r.title),
    companyId: Number(r.companyId),
    companyName: String(r.companyName),
    stage: String(r.stage),
    status: String(r.status),
    contract: round2(Number(r.contract)),
    invoiced: round2(Number(r.invoiced)),
    received: round2(Number(r.received)),
    bills: round2(Number(r.bills)),
    expenses: round2(Number(r.expenses)),
    profit: round2(Number(r.profit)),
  }));
}

/** A project's documents for its Accounts page tabs. */
export async function projectDocs(dealId: number) {
  const [invoices, costs] = await Promise.all([
    db.execute<{ id: number; number: string; issueDate: string; subtotal: number; total: number; status: string; paid: number }>(sql`
      SELECT i.id, i.number, i.issue_date::text AS "issueDate", (i.subtotal - i.credited_net)::float AS subtotal, (i.total - i.credited_total)::float AS total, i.status,
        coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0)::float AS paid
      FROM invoices i WHERE i.deal_id = ${dealId} AND i.kind = 'sale' ORDER BY i.issue_date DESC, i.id DESC`),
    db.execute<{ id: number; number: string; kind: string; billDate: string; payee: string; category: string; subtotal: number; status: string; description: string }>(sql`
      SELECT b.id, b.number, b.kind, b.bill_date::text AS "billDate", coalesce(s.name, b.paid_to) AS payee, b.category, (b.subtotal - b.credited_net)::float AS subtotal, b.status,
        coalesce((SELECT bi.description FROM bill_items bi WHERE bi.bill_id = b.id ORDER BY bi.position LIMIT 1), '') AS description
      FROM bills b LEFT JOIN suppliers s ON s.id = b.supplier_id
      WHERE b.deal_id = ${dealId} AND b.kind IN ('bill', 'expense') ORDER BY b.bill_date DESC, b.id DESC`),
  ]);
  const num = <T extends { id: number }>(r: T) => ({ ...r, id: Number(r.id) });
  return { invoices: invoices.rows.map(num), bills: costs.rows.filter((b) => b.kind === "bill").map(num), expenses: costs.rows.filter((b) => b.kind === "expense").map(num) };
}
