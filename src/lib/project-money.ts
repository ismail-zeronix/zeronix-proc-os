import "server-only";
import { sql } from "drizzle-orm";
import type { Billing } from "@/components/doc-editor/state";
import { db } from "@/db";
import { billsByCategory } from "@/lib/bill-costs";
import { currentOrgId } from "@/lib/org";
import { round2 } from "@/lib/quotation";
import { quoteLines } from "@/lib/quotes-data";

/**
 * Accounts › Projects: the same projects as the Projects app (a deal of kind "project" with its ZPJ row), seen from the
 * money side. Sales, costs and profit are the ledger lines that carry the project's deal, so the project page, the
 * "Profit per project" report and the books always agree.
 */

/** What the books say about a project: sales less what it cost, in three groups. */
export interface ProjectBooks {
  sales: number;
  /** Goods bought for it (charged with its first invoice) and office stock used on it. */
  materials: number;
  /** Subcontractors and other bought-in services. */
  services: number;
  /** Transport, permits and everything else. */
  other: number;
  profit: number;
  /** Goods bought for it that are not a cost yet: no invoice so far. */
  waiting: number;
}

const NO_BOOKS: ProjectBooks = { sales: 0, materials: 0, services: 0, other: 0, profit: 0, waiting: 0 };

/** Per project deal, for a period or (left out) all time. Before the ledger is on, the documents themselves are added up. */
export async function projectBooks(o: { dealId?: number; from?: string; to?: string } = {}): Promise<Map<number, ProjectBooks>> {
  const orgId = await currentOrgId();
  const from = o.from ?? "1900-01-01";
  const to = o.to ?? "2999-12-31";
  const one = o.dealId ? sql`AND d.id = ${o.dealId}` : sql``;
  const [{ on }] = (await db.execute<{ on: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM accounting_settings WHERE organization_id = ${orgId} AND cutover_date IS NOT NULL) AS on`)).rows;
  const { rows } = await db.execute<{ dealId: number; sales: number; materials: number; services: number; other: number; waiting: number }>(
    on
      ? sql`
    SELECT d.id AS "dealId",
      coalesce(sum(l.credit - l.debit) FILTER (WHERE a.type = 'income' AND e.date >= ${from}), 0)::float AS sales,
      coalesce(sum(l.debit - l.credit) FILTER (WHERE a.type = 'expense' AND e.date >= ${from} AND a.subtype = 'cogs' AND (a.system_key IS DISTINCT FROM 'project_costs' OR e.source_type = 'stock_adjustment')), 0)::float AS materials,
      coalesce(sum(l.debit - l.credit) FILTER (WHERE a.type = 'expense' AND e.date >= ${from} AND a.system_key = 'project_costs' AND e.source_type <> 'stock_adjustment'), 0)::float AS services,
      coalesce(sum(l.debit - l.credit) FILTER (WHERE a.type = 'expense' AND e.date >= ${from} AND a.subtype IS DISTINCT FROM 'cogs' AND a.system_key IS DISTINCT FROM 'project_costs'), 0)::float AS other,
      coalesce(sum(l.debit - l.credit) FILTER (WHERE a.system_key = 'inventory'), 0)::float AS waiting
    FROM deals d JOIN journal_lines l ON l.deal_id = d.id JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
    WHERE d.kind = 'project' AND l.organization_id = ${orgId} AND e.date <= ${to} ${one}
    GROUP BY d.id`
      : sql`
    SELECT d.id AS "dealId",
      (coalesce((SELECT sum(i.subtotal) FROM invoices i WHERE i.deal_id = d.id AND i.kind = 'sale' AND i.issue_date BETWEEN ${from} AND ${to}), 0)
        - coalesce((SELECT sum(c.subtotal) FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id WHERE i.deal_id = d.id AND c.issue_date BETWEEN ${from} AND ${to}), 0))::float AS sales,
      coalesce(sum(c.net) FILTER (WHERE c.category = 'cogs'), 0)::float AS materials,
      coalesce(sum(c.net) FILTER (WHERE c.category = 'services'), 0)::float AS services,
      coalesce(sum(c.net) FILTER (WHERE c.category NOT IN ('cogs', 'services')), 0)::float AS other, 0::float AS waiting
    FROM deals d LEFT JOIN bills b ON b.deal_id = d.id AND b.status <> 'void' AND b.kind IN ('bill', 'expense') AND b.bill_date BETWEEN ${from} AND ${to}
      LEFT JOIN ${billsByCategory} c ON c.bill_id = b.id
    WHERE d.kind = 'project' ${one}
    GROUP BY d.id`,
  );
  return new Map(
    rows.map((r) => {
      const b = { sales: round2(r.sales), materials: round2(r.materials), services: round2(r.services), other: round2(r.other), waiting: round2(r.waiting) };
      return [Number(r.dealId), { ...b, profit: round2(b.sales - b.materials - b.services - b.other) }];
    }),
  );
}

/** The BOQ, optional extras left out. Our own labour is a budget only: salaries are never charged to a project. */
export interface ProjectBudget {
  lines: number;
  price: number;
  materials: number;
  services: number;
  labour: number;
}

export async function projectBudget(dealId: number): Promise<ProjectBudget> {
  const { rows } = await db.execute<{ lines: number; price: number; materials: number; services: number; labour: number }>(sql`
    SELECT count(*)::int AS lines, coalesce(sum(qty * unit_price_aed), 0)::float AS price,
      coalesce(sum(qty * cost_aed) FILTER (WHERE line_type = 'material'), 0)::float AS materials,
      coalesce(sum(qty * cost_aed) FILTER (WHERE line_type NOT IN ('material', 'labour')), 0)::float AS services,
      coalesce(sum(qty * cost_aed) FILTER (WHERE line_type = 'labour'), 0)::float AS labour
    FROM deal_items WHERE deal_id = ${dealId} AND NOT optional`);
  const r = rows[0];
  return { lines: r.lines, price: round2(r.price), materials: round2(r.materials), services: round2(r.services), labour: round2(r.labour) };
}

/**
 * Items on a project's invoices that were not bought for it and are in office stock: probably taken from the shelf, so
 * they should be charged to the project ("Used on a project").
 */
export async function projectShelfItems(dealId?: number): Promise<{ dealId: number; number: string; itemId: number; name: string; qty: number }[]> {
  const orgId = await currentOrgId();
  const { rows } = await db.execute<{ dealId: number; number: string; itemId: number; name: string; qty: number }>(sql`
    WITH sold AS (
      SELECT i.deal_id, l.item_id, sum(l.qty) AS qty
      FROM invoices i JOIN invoice_items l ON l.invoice_id = i.id JOIN deals d ON d.id = i.deal_id AND d.kind = 'project'
        JOIN accounting_settings s ON s.organization_id = ${orgId} AND i.issue_date >= s.stock_start
      WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.credited_net = 0 AND l.item_id IS NOT NULL ${dealId ? sql`AND i.deal_id = ${dealId}` : sql``}
        AND NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.source_type = 'invoice' AND m.source_id = i.id AND m.source_line_id = l.id AND m.kind = 'sale')
      GROUP BY 1, 2
    )
    SELECT x.deal_id AS "dealId", p.number, it.id AS "itemId", it.name,
      least(it.on_hand, x.qty
        - coalesce((SELECT sum(bi.qty) FROM bills b JOIN bill_items bi ON bi.bill_id = b.id WHERE b.deal_id = x.deal_id AND bi.item_id = x.item_id AND b.status <> 'void'), 0)
        - coalesce((SELECT sum(-al.qty) FROM stock_adjustments a JOIN stock_adjustment_lines al ON al.adjustment_id = a.id WHERE a.deal_id = x.deal_id AND al.item_id = x.item_id AND a.status = 'posted'), 0))::float AS qty
    FROM sold x JOIN items it ON it.id = x.item_id AND it.organization_id = ${orgId} AND it.track_stock AND it.on_hand > 0 JOIN projects p ON p.deal_id = x.deal_id`);
  return rows.filter((r) => r.qty > 0).map((r) => ({ ...r, dealId: Number(r.dealId), itemId: Number(r.itemId) }));
}

/** What the invoice form needs to bill a project: agreed, invoiced so far, and the quote it can take its lines from. */
export async function projectBilling(dealId: number, quoteId?: number): Promise<Billing | null> {
  const [p] = await projectMoney(dealId);
  if (!p) return null;
  const [{ rows: quotes }, { rows: orders }] = await Promise.all([
    db.execute<{ id: number; number: string; subtotal: number; vatPct: number; started: boolean }>(sql`
      SELECT q.id, q.number, q.subtotal::float AS subtotal, q.vat_pct::float AS "vatPct", EXISTS (SELECT 1 FROM invoices i WHERE i.quote_id = q.id AND i.status <> 'cancelled') AS started
      FROM quotes q WHERE q.deal_id = ${dealId} AND q.status IN ('accepted', 'sent', 'draft') ${quoteId ? sql`AND q.id = ${quoteId}` : sql``}
      ORDER BY (q.status = 'accepted') DESC, (q.status = 'sent') DESC, q.id DESC LIMIT 1`),
    db.execute<{ id: number; number: string }>(sql`SELECT id, number FROM sales_orders WHERE deal_id = ${dealId} AND status IN ('open', 'delivered') ORDER BY id DESC LIMIT 1`),
  ]);
  const q = quotes[0];
  return {
    dealId,
    title: p.title,
    agreed: q && !orders[0] ? round2(q.subtotal) : p.contract,
    invoiced: p.invoiced,
    quote: q ? { id: Number(q.id), number: q.number, vatPct: q.vatPct, started: q.started, lines: (await quoteLines(Number(q.id))).map((l) => ({ ...l, cost: l.costAed, lineKind: "service" as const })) } : null,
    order: orders[0] ? { id: Number(orders[0].id), number: orders[0].number } : null,
  };
}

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
  books: ProjectBooks;
  profit: number;
}

type Raw = Record<Exclude<keyof ProjectMoney, "books" | "profit">, string | number>;

export async function projectMoney(dealId?: number): Promise<ProjectMoney[]> {
  const [books, rows] = await Promise.all([projectBooks({ dealId }), db.execute<Raw>(sql`
    SELECT d.id AS "dealId", p.number, d.title, d.company_id AS "companyId", c.name AS "companyName", d.stage, p.status,
      coalesce(
        (SELECT sum(o.subtotal) FROM sales_orders o WHERE o.deal_id = d.id AND o.status <> 'cancelled'),
        (SELECT q.subtotal FROM quotes q WHERE q.deal_id = d.id AND q.status = 'accepted' ORDER BY q.decided_at DESC NULLS LAST LIMIT 1),
        d.value_aed, 0)::float AS contract,
      coalesce((SELECT sum(i.subtotal - i.credited_net) FROM invoices i WHERE i.deal_id = d.id AND i.kind = 'sale' AND i.status <> 'cancelled'), 0)::float AS invoiced,
      coalesce((SELECT sum(a.amount) FROM payment_allocations a JOIN invoices i ON i.id = a.invoice_id WHERE i.deal_id = d.id AND a.voided_at IS NULL), 0)::float AS received,
      coalesce((SELECT sum(b.subtotal - b.credited_net) FROM bills b WHERE b.deal_id = d.id AND b.kind = 'bill' AND b.status <> 'void'), 0)::float AS bills,
      coalesce((SELECT sum(b.subtotal - b.credited_net) FROM bills b WHERE b.deal_id = d.id AND b.kind = 'expense' AND b.status <> 'void'), 0)::float AS expenses
    FROM projects p
    JOIN deals d ON d.id = p.deal_id
    JOIN companies c ON c.id = d.company_id
    WHERE d.kind = 'project' ${dealId ? sql`AND d.id = ${dealId}` : sql``}
    ORDER BY (d.stage = 'lost'), p.id DESC
  `)]);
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
    books: books.get(Number(r.dealId)) ?? NO_BOOKS,
    profit: books.get(Number(r.dealId))?.profit ?? 0,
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
