import "server-only";
import { sql } from "drizzle-orm";
import { receivables } from "@/lib/accounts-data";
import { withOrg } from "@/lib/org";
import { payables } from "@/lib/purchases-data";
import { round2 } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { ledgerStart, openingEntry } from "./documents";

export { openingEntry };
import type { PartyBalance } from "./opening";
import { ensureLedger } from "./setup";

/**
 * What each customer owed and what we owed each supplier on the evening before the cut-over, from the portal's own
 * documents: invoices (portal and Zoho opening ones) less credit notes and payments dated before the cut-over; bills
 * (and opening bills) less payments. Expenses are paid on the spot, so they owe nothing.
 */
export async function partyBalancesAt(tx: Tx, cutover: string): Promise<{ customers: PartyBalance[]; suppliers: PartyBalance[] }> {
  const customers = await tx.execute<{ id: number; name: string; amount: number }>(sql`
    SELECT c.id, c.name, round((coalesce(i.total, 0) - coalesce(cn.total, 0) - coalesce(p.total, 0))::numeric, 2)::float AS amount
    FROM companies c
    LEFT JOIN (SELECT company_id, sum(total) total FROM invoices
               WHERE issue_date < ${cutover} AND NOT (kind = 'opening' AND status = 'cancelled') GROUP BY company_id) i ON i.company_id = c.id
    LEFT JOIN (SELECT inv.company_id, sum(cn.total) total FROM credit_notes cn JOIN invoices inv ON inv.id = cn.invoice_id
               WHERE cn.issue_date < ${cutover} GROUP BY inv.company_id) cn ON cn.company_id = c.id
    LEFT JOIN (SELECT inv.company_id, sum(a.amount) total FROM payment_allocations a JOIN invoices inv ON inv.id = a.invoice_id
               WHERE a.applied_on < ${cutover} AND a.voided_at IS NULL GROUP BY inv.company_id) p ON p.company_id = c.id
    WHERE i.total IS NOT NULL
    ORDER BY c.name`);
  const suppliers = await tx.execute<{ id: number; name: string; amount: number }>(sql`
    SELECT s.id, s.name, round((coalesce(b.total, 0) - coalesce(p.total, 0))::numeric, 2)::float AS amount
    FROM suppliers s
    JOIN (SELECT supplier_id, sum(total) total FROM bills
          WHERE bill_date < ${cutover} AND status <> 'void' AND kind IN ('bill', 'opening') GROUP BY supplier_id) b ON b.supplier_id = s.id
    LEFT JOIN (SELECT bb.supplier_id, sum(a.amount) total FROM supplier_payment_allocations a JOIN bills bb ON bb.id = a.bill_id
               WHERE a.applied_on < ${cutover} AND a.voided_at IS NULL AND bb.kind IN ('bill', 'opening') GROUP BY bb.supplier_id) p ON p.supplier_id = s.id
    ORDER BY s.name`);
  return {
    customers: customers.rows.filter((r) => Math.abs(r.amount) >= 0.005),
    suppliers: suppliers.rows.filter((r) => Math.abs(r.amount) >= 0.005),
  };
}

export interface MissingDoc {
  type: string;
  id: number;
  number: string;
  date: string;
  total: number;
  href: string;
}

export interface BooksProblems {
  start: string | null;
  /** Documents from the start date on that have no entry in the ledger. */
  missing: MissingDoc[];
  /** Cash and bank accounts below zero today. */
  belowZero: { id: number; name: string; balance: number }[];
  /** Item stock by the stock list, and by account 1330. */
  stock: { items: number; ledger: number };
}

/** What is wrong with the books right now, worked out quickly enough for the Accounts overview to ask on every visit. */
export function booksProblems(orgId: number): Promise<BooksProblems> {
  return withOrg(orgId, async (tx) => {
    const start = await ledgerStart(tx, orgId);
    if (!start) return { start, missing: [], belowZero: [], stock: { items: 0, ledger: 0 } };
    const missing = await tx.execute<{ type: string; id: number; number: string; date: string; total: number; href: string }>(sql`
      SELECT type, id, number, date::text AS date, total::float AS total, href FROM (
        SELECT 'invoice' AS type, 'invoice' AS source, id AS source_id, 'post' AS purpose, id, number, issue_date AS date, total, '/accounts/invoices/' || id AS href FROM invoices WHERE organization_id = ${orgId} AND kind = 'sale'
        UNION ALL SELECT k.source, k.source, id, 'post', id, number, bill_date, total, '/accounts/bills/' || id FROM bills, LATERAL (SELECT CASE kind WHEN 'expense' THEN 'expense' ELSE 'bill' END AS source) k WHERE organization_id = ${orgId} AND kind IN ('bill', 'expense') AND status <> 'void'
        UNION ALL SELECT 'credit_note', 'credit_note', c.id, 'post', c.id, c.number, c.issue_date, c.total, '/accounts/invoices/' || c.invoice_id FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id AND i.kind = 'sale' WHERE c.organization_id = ${orgId}
        -- a debit note posts under its bill
        UNION ALL SELECT 'debit_note', 'bill', bill_id, 'debit:' || id, id, number, issue_date, total, '/accounts/bills/' || bill_id FROM debit_notes WHERE organization_id = ${orgId}
        UNION ALL SELECT 'receipt', 'receipt', id, 'post', id, number, paid_on, amount, '/print/receipt/' || id FROM payments WHERE organization_id = ${orgId} AND voided_at IS NULL
        -- an expense's payment is part of the expense's own entry
        UNION ALL SELECT 'supplier_payment', 'supplier_payment', p.id, 'post', p.id, p.number, p.paid_on, p.amount, '/print/payment-voucher/' || p.id FROM supplier_payments p WHERE p.organization_id = ${orgId} AND p.voided_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM supplier_payment_allocations a JOIN bills b ON b.id = a.bill_id WHERE a.payment_id = p.id AND b.kind = 'expense')
      ) d
      WHERE d.date >= ${start} AND d.total > 0
        AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.organization_id = ${orgId} AND e.source_type = d.source AND e.source_id = d.source_id AND e.purpose = d.purpose AND e.reversal_of_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.reversal_of_id = e.id))
      ORDER BY d.date, d.number LIMIT 200`);
    const cash = await tx.execute<{ id: number; name: string; balance: number }>(sql`
      SELECT a.id, a.name, sum(l.debit - l.credit)::float AS balance
      FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.organization_id = ${orgId} AND a.subtype IN ('cash', 'bank')
      GROUP BY a.id, a.name HAVING sum(l.debit - l.credit) < 0 ORDER BY 3`);
    const items = await tx.execute<{ value: number }>(sql`SELECT coalesce(sum(stock_value), 0)::float AS value FROM items WHERE organization_id = ${orgId}`);
    return {
      start,
      missing: missing.rows.map((r) => ({ ...r, id: Number(r.id) })),
      belowZero: cash.rows.map((r) => ({ ...r, id: Number(r.id), balance: round2(r.balance) })),
      stock: { items: round2(items.rows[0].value), ledger: await accountBalance(tx, orgId, "inventory_items", 1) },
    };
  });
}

export interface LedgerCheck {
  label: string;
  hint: string;
  documents: number;
  ledger: number;
  difference: number;
}

/** Balance of a system account on its natural side (assets: debits less credits; liabilities: credits less debits). */
async function accountBalance(tx: Tx, orgId: number, key: string, side: 1 | -1, opts: { from?: string; skipOpening?: boolean } = {}) {
  const r = await tx.execute<{ b: number }>(sql`
    SELECT coalesce(sum(l.debit - l.credit), 0)::float b
    FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
    WHERE l.organization_id = ${orgId} AND a.system_key = ${key}
      ${opts.from ? sql`AND e.date >= ${opts.from}` : sql``}
      ${opts.skipOpening ? sql`AND e.source_type <> 'opening'` : sql``}`);
  return round2(r.rows[0].b * side);
}

/**
 * The ledger against the documents it came from: what customers owe, what we owe suppliers, and the VAT since the
 * cut-over. All of them should agree once the opening balances and the existing documents are posted.
 */
export function ledgerChecks(orgId: number): Promise<{ start: string | null; checks: LedgerCheck[] }> {
  return withOrg(orgId, async (tx) => {
    await ensureLedger(tx, orgId);
    const start = await ledgerStart(tx, orgId);
    if (!start) return { start, checks: [] };
    const [rec, pay] = await Promise.all([receivables(), payables()]);
    const docVat = await tx.execute<{ output: number; input: number; stock: number }>(sql`
      SELECT
        (SELECT coalesce(sum(vat_amount), 0) FROM invoices WHERE kind = 'sale' AND issue_date >= ${start})
          - (SELECT coalesce(sum(cn.vat_amount), 0) FROM credit_notes cn JOIN invoices i ON i.id = cn.invoice_id WHERE i.kind = 'sale' AND cn.issue_date >= ${start}) AS output,
        (SELECT coalesce(sum(vat_amount), 0) FROM bills WHERE kind IN ('bill', 'expense') AND status <> 'void' AND bill_date >= ${start})
          - (SELECT coalesce(sum(vat_amount), 0) FROM debit_notes WHERE issue_date >= ${start}) AS input,
        (SELECT coalesce(sum(stock_value), 0) FROM items WHERE organization_id = ${orgId}) AS stock`);
    const v = docVat.rows[0];
    const advances = await tx.execute<{ customers: number; suppliers: number }>(sql`
      SELECT
        (SELECT coalesce(sum(p.amount - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.payment_id = p.id AND a.voided_at IS NULL), 0) - coalesce((SELECT sum(r.amount) FROM advance_refunds r WHERE r.payment_id = p.id AND r.voided_at IS NULL), 0)), 0)
          FROM payments p WHERE p.voided_at IS NULL)::float AS customers,
        (SELECT coalesce(sum(p.amount - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.payment_id = p.id AND a.voided_at IS NULL), 0) - coalesce((SELECT sum(r.amount) FROM advance_refunds r WHERE r.supplier_payment_id = p.id AND r.voided_at IS NULL), 0)), 0)
          FROM supplier_payments p WHERE p.voided_at IS NULL)::float AS suppliers`);
    const rows: Omit<LedgerCheck, "difference">[] = [
      { label: "Customers owe us", hint: "Open invoices in Accounts against Accounts receivable", documents: rec.owed, ledger: await accountBalance(tx, orgId, "ar", 1) },
      { label: "We owe suppliers", hint: "Unpaid bills in Accounts against Accounts payable", documents: pay.owed, ledger: await accountBalance(tx, orgId, "ap", -1) },
      { label: "Advances from customers", hint: "Receipts not set against an invoice against Customer advances", documents: round2(Number(advances.rows[0].customers)), ledger: await accountBalance(tx, orgId, "customer_advances", -1) },
      { label: "Advances to suppliers", hint: "Vouchers not set against a bill against Advances to suppliers", documents: round2(Number(advances.rows[0].suppliers)), ledger: await accountBalance(tx, orgId, "supplier_advances", 1) },
      { label: "VAT on sales since the cut-over", hint: "Invoices less credit notes against VAT output", documents: round2(Number(v.output)), ledger: await accountBalance(tx, orgId, "vat_output", -1, { from: start, skipOpening: true }) },
      { label: "VAT on purchases since the cut-over", hint: "Bills and expenses less debit notes against VAT input", documents: round2(Number(v.input)), ledger: await accountBalance(tx, orgId, "vat_input", 1, { from: start, skipOpening: true }) },
      { label: "Item stock", hint: "Value of the items in stock against Inventory, stock items", documents: round2(Number(v.stock)), ledger: await accountBalance(tx, orgId, "inventory_items", 1) },
    ];
    return { start, checks: rows.map((r) => ({ ...r, difference: round2(r.ledger - r.documents) })) };
  });
}
