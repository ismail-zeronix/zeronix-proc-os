import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { invoiceVisible, type Viewer } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { OWED_IN, OWED_OUT } from "@/lib/home";
import { ownQty } from "@/lib/item-units-sql";
import { exact } from "@/lib/money";
import { addDays } from "@/lib/quotation";

/**
 * The numbers of the app Overviews (Sales, Purchases, Inventory, Accounting) that the homes do not already have
 * (lib/home.ts, lib/home-data.ts). Sales figures go through the same visibility rules as the lists.
 */

const rows = async <T>(q: SQL): Promise<T[]> => (await db.execute<T & Record<string, unknown>>(q)).rows as T[];
const num = (v: unknown) => exact(Number(v ?? 0));

/** The Monday of the week of `day`. */
function monday(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return addDays(day, -((d.getUTCDay() + 6) % 7));
}

/** Sales before VAT by week, the last `weeks` weeks to this one, credit notes taken off. */
export async function salesByWeek(v: Viewer, weeks = 10): Promise<{ label: string; sales: number }[]> {
  const start = addDays(monday(dubaiToday()), -7 * (weeks - 1));
  const r = await rows<{ w: string; net: number }>(sql`
    SELECT w, sum(net)::float AS net FROM (
      SELECT date_trunc('week', i.issue_date)::date::text AS w, i.subtotal AS net FROM invoices i
        WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date >= ${start} AND ${invoiceVisible(v, sql`i.id`)}
      UNION ALL
      SELECT date_trunc('week', c.issue_date)::date::text, -c.subtotal FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id
        WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND c.issue_date >= ${start} AND ${invoiceVisible(v, sql`i.id`)}
    ) x GROUP BY 1`);
  return Array.from({ length: weeks }, (_, k) => {
    const w = addDays(start, 7 * k);
    const label = new Date(`${w}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    return { label, sales: num(r.find((x) => x.w === w)?.net) };
  });
}

/** Who bought most in a period, before VAT. */
export async function topCustomers(v: Viewer, from: string, to: string, limit = 5): Promise<{ id: number; name: string; sold: number; invoices: number }[]> {
  const r = await rows<{ id: number; name: string; sold: number; invoices: number }>(sql`
    SELECT c.id, c.name, sum(i.subtotal)::float AS sold, count(*)::int AS invoices
    FROM invoices i JOIN contacts c ON c.id = i.company_id
    WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date BETWEEN ${from} AND ${to} AND ${invoiceVisible(v, sql`i.id`)}
    GROUP BY 1, 2 ORDER BY 3 DESC LIMIT ${limit}`);
  return r.map((x) => ({ ...x, id: Number(x.id), sold: num(x.sold) }));
}

/** Invoices still owed, the first due first (late ones on top). */
export async function invoicesToCollect(v: Viewer, limit = 6): Promise<{ id: number; number: string; customer: string; due: string; owed: number }[]> {
  const r = await rows<{ id: number; number: string; customer: string; due: string; owed: number }>(sql`
    SELECT i.id, i.number, i.customer_name AS customer, i.due_date::text AS due, ${OWED_IN}::float AS owed
    FROM invoices i WHERE i.status <> 'cancelled' AND ${OWED_IN} > 0 AND ${invoiceVisible(v, sql`i.id`)}
    ORDER BY i.due_date, i.id LIMIT ${limit}`);
  return r.map((x) => ({ ...x, id: Number(x.id), owed: num(x.owed) }));
}

/** Money received from customers in a period (payments not voided). */
export async function collected(from: string, to: string): Promise<number> {
  const [r] = await rows<{ n: number }>(sql`SELECT coalesce(sum(amount), 0)::float AS n FROM payments WHERE voided_at IS NULL AND paid_on BETWEEN ${from} AND ${to}`);
  return num(r.n);
}

/** Bills and expenses of a period by category, before VAT. */
export async function spendByCategory(from: string, to: string): Promise<{ category: string; net: number }[]> {
  const r = await rows<{ category: string; net: number }>(sql`
    SELECT b.category, sum(b.subtotal - b.credited_total * b.subtotal / nullif(b.total, 0))::float AS net
    FROM bills b WHERE b.kind <> 'opening' AND b.status <> 'void' AND b.bill_date BETWEEN ${from} AND ${to}
    GROUP BY 1 ORDER BY 2 DESC`);
  return r.map((x) => ({ category: x.category, net: num(x.net) }));
}

/** Money paid to suppliers in a period (vouchers not voided). */
export async function paidOut(from: string, to: string): Promise<number> {
  const [r] = await rows<{ n: number }>(sql`SELECT coalesce(sum(amount), 0)::float AS n FROM supplier_payments WHERE voided_at IS NULL AND paid_on BETWEEN ${from} AND ${to}`);
  return num(r.n);
}

/** The suppliers bought from most in a period, before VAT. */
export async function topSuppliers(from: string, to: string, limit = 5): Promise<{ id: number; name: string; net: number; bills: number }[]> {
  const r = await rows<{ id: number; name: string; net: number; bills: number }>(sql`
    SELECT s.id, s.name, sum(b.subtotal)::float AS net, count(*)::int AS bills
    FROM bills b JOIN contacts s ON s.id = b.supplier_id
    WHERE b.kind = 'bill' AND b.status <> 'void' AND b.bill_date BETWEEN ${from} AND ${to}
    GROUP BY 1, 2 ORDER BY 3 DESC LIMIT ${limit}`);
  return r.map((x) => ({ ...x, id: Number(x.id), net: num(x.net) }));
}

/** What the company owes suppliers and how much is late. */
export async function owedOut(): Promise<{ total: number; late: number }> {
  const today = dubaiToday();
  const [r] = await rows<{ total: number; late: number }>(sql`
    SELECT coalesce(sum(owed), 0)::float AS total, coalesce(sum(owed) FILTER (WHERE due < ${today}::date), 0)::float AS late
    FROM (SELECT ${OWED_OUT} AS owed, b.due_date AS due FROM bills b WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void') x WHERE owed > 0`);
  return { total: num(r.total), late: num(r.late) };
}

/** Units of each item sold in a period (invoices, credit notes not taken off), the most first. */
export async function bestSellers(from: string, to: string, limit = 5): Promise<{ id: number; name: string; qty: number; unit: string }[]> {
  const r = await rows<{ id: number; name: string; qty: number; unit: string }>(sql`
    SELECT it.id, it.name, sum(${ownQty("l")})::float AS qty, it.unit
    FROM invoice_items l JOIN invoices i ON i.id = l.invoice_id JOIN items it ON it.id = l.item_id
    WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date BETWEEN ${from} AND ${to} AND it.kind = 'goods'
    GROUP BY 1, 2, 4 ORDER BY 3 DESC LIMIT ${limit}`);
  return r.map((x) => ({ ...x, id: Number(x.id), qty: Number(x.qty) }));
}

/** Each bank and cash account with its balance from the books. */
export async function moneyByAccount(): Promise<{ id: number; name: string; balance: number }[]> {
  const r = await rows<{ id: number; name: string; balance: number }>(sql`
    SELECT b.id, b.name, coalesce(sum(l.debit - l.credit), 0)::float AS balance
    FROM bank_accounts b LEFT JOIN journal_lines l ON l.account_id = b.account_id
    WHERE b.is_active GROUP BY 1, 2 ORDER BY 3 DESC`);
  return r.map((x) => ({ ...x, id: Number(x.id), balance: num(x.balance) }));
}

/** The checks behind "Books health": the ledger balances, and receivables and payables agree with the open documents. */
export async function booksHealth(): Promise<{ debit: number; credit: number; arLedger: number; arDocs: number; apLedger: number; apDocs: number }> {
  const [r] = await rows<Record<string, number>>(sql`
    SELECT
      (SELECT coalesce(sum(debit), 0) FROM journal_lines)::float AS debit,
      (SELECT coalesce(sum(credit), 0) FROM journal_lines)::float AS credit,
      (SELECT coalesce(sum(l.debit - l.credit), 0) FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE a.system_key = 'ar')::float AS "arLedger",
      (SELECT coalesce(sum(owed), 0) FROM (SELECT ${OWED_IN} AS owed FROM invoices i WHERE i.status <> 'cancelled') x WHERE owed > 0)::float AS "arDocs",
      (SELECT coalesce(sum(l.credit - l.debit), 0) FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE a.system_key = 'ap')::float AS "apLedger",
      (SELECT coalesce(sum(owed), 0) FROM (SELECT ${OWED_OUT} AS owed FROM bills b WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void') x WHERE owed > 0)::float AS "apDocs"`);
  return { debit: num(r.debit), credit: num(r.credit), arLedger: num(r.arLedger), arDocs: num(r.arDocs), apLedger: num(r.apLedger), apDocs: num(r.apDocs) };
}
