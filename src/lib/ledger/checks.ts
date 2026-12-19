import "server-only";
import { eq, sql } from "drizzle-orm";
import { schema } from "@/db";
import { dubaiToday } from "@/lib/dates";
import { exact } from "@/lib/money";
import { orgProfile, withOrg } from "@/lib/org";
import { addDays } from "@/lib/quotation";
import { ensureLedger } from "./setup";
import { vatReturnFor } from "./vat";

/** One question to the books: does the ledger hold what the papers say? */
export interface BookCheck {
  key: "balance" | "ar" | "ap" | "customerAdvances" | "supplierAdvances" | "chequesIn" | "chequesOut" | "stock" | "vat" | "opening";
  label: string;
  hint: string;
  documents: number;
  ledger: number;
  /** Ledger less papers; 0 = they agree. */
  difference: number;
  /** Not wrong, only not finished: differences of the opening balances that wait for a decision. */
  waits?: boolean;
}

/** What is really wrong, the waiting ones left out. */
export const booksOff = (checks: readonly BookCheck[]) => checks.filter((c) => c.difference !== 0 && !c.waits);

const left = (pay: string, alloc: string, back: string, orgId: number) => sql`(
  SELECT coalesce(sum(p.amount
    - coalesce((SELECT sum(a.amount) FROM ${sql.identifier(alloc)} a WHERE a.payment_id = p.id AND a.voided_at IS NULL), 0)
    - coalesce((SELECT sum(r.amount) FROM advance_refunds r WHERE r.${sql.identifier(back)} = p.id AND r.voided_at IS NULL), 0)), 0)
  FROM ${sql.identifier(pay)} p WHERE p.organization_id = ${orgId} AND p.voided_at IS NULL)::float`;

/**
 * The ledger against the papers it came from: it balances, and what customers owe, what we owe, advances, cheques,
 * stock and VAT are the same in both. Run every night (lib/books-check.ts), and live on the Accounting overview, the
 * month end and the start of the books. Every figure is of today; nothing is worked out before the books have started.
 */
export async function booksChecks(orgId: number, today = dubaiToday()): Promise<{ start: string | null; checks: BookCheck[] }> {
  const org = await orgProfile(orgId);
  return withOrg(orgId, async (tx) => {
    await ensureLedger(tx, orgId);
    const s = schema.accountingSettings;
    const [set] = await tx.select({ start: s.cutoverDate, stockStart: s.stockStart }).from(s).where(eq(s.organizationId, orgId));
    const start = set?.start ?? null;
    if (!start) return { start, checks: [] };

    // one statement, so a paper saved in between cannot show up on one side only
    const res = await tx.execute<Record<string, number>>(sql`
      WITH bal AS (
        SELECT a.system_key AS k, sum(l.debit - l.credit) AS b FROM journal_lines l JOIN accounts a ON a.id = l.account_id
        WHERE l.organization_id = ${orgId} AND a.system_key IN ('ar', 'ap', 'customer_advances', 'supplier_advances', 'cheques_in_hand', 'cheques_issued', 'inventory', 'opening_equity') GROUP BY 1
      )
      SELECT
        (SELECT coalesce(sum(debit), 0) FROM journal_lines WHERE organization_id = ${orgId})::float AS debit,
        (SELECT coalesce(sum(credit), 0) FROM journal_lines WHERE organization_id = ${orgId})::float AS credit,
        (SELECT coalesce(sum(i.total - i.credited_total - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0)), 0)
          FROM invoices i WHERE i.organization_id = ${orgId} AND i.status <> 'cancelled')::float AS ar,
        (SELECT coalesce(sum(b.total - b.credited_total - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0)), 0)
          FROM bills b WHERE b.organization_id = ${orgId} AND b.kind IN ('bill', 'opening') AND b.status <> 'void')::float AS ap,
        ${left("payments", "payment_allocations", "payment_id", orgId)} AS "customerAdvances",
        ${left("supplier_payments", "supplier_payment_allocations", "supplier_payment_id", orgId)} AS "supplierAdvances",
        (SELECT coalesce(sum(amount), 0) FROM cheques WHERE organization_id = ${orgId} AND status = 'held' AND direction = 'in')::float AS "chequesIn",
        (SELECT coalesce(sum(amount), 0) FROM cheques WHERE organization_id = ${orgId} AND status = 'held' AND direction = 'out')::float AS "chequesOut",
        (SELECT coalesce(sum(stock_value), 0) FROM items WHERE organization_id = ${orgId})::float AS stock,
        coalesce((SELECT b FROM bal WHERE k = 'ar'), 0)::float AS "ledger_ar",
        -coalesce((SELECT b FROM bal WHERE k = 'ap'), 0)::float AS "ledger_ap",
        -coalesce((SELECT b FROM bal WHERE k = 'customer_advances'), 0)::float AS "ledger_customerAdvances",
        coalesce((SELECT b FROM bal WHERE k = 'supplier_advances'), 0)::float AS "ledger_supplierAdvances",
        coalesce((SELECT b FROM bal WHERE k = 'cheques_in_hand'), 0)::float AS "ledger_chequesIn",
        -coalesce((SELECT b FROM bal WHERE k = 'cheques_issued'), 0)::float AS "ledger_chequesOut",
        coalesce((SELECT b FROM bal WHERE k = 'inventory'), 0)::float AS "ledger_stock",
        -coalesce((SELECT b FROM bal WHERE k = 'opening_equity'), 0)::float AS "ledger_opening"`);
    const r = res.rows[0];
    const row = (key: BookCheck["key"], label: string, hint: string, documents: number, ledger: number, waits?: boolean): BookCheck => {
      const d = exact(Number(documents));
      const l = exact(Number(ledger));
      return { key, label, hint, documents: d, ledger: l, difference: exact(l - d), ...(waits ? { waits } : {}) };
    };
    const of = (key: "ar" | "ap" | "customerAdvances" | "supplierAdvances" | "chequesIn" | "chequesOut" | "stock", label: string, hint: string) => row(key, label, hint, r[key], r[`ledger_${key}`]);
    const checks = [
      row("balance", "The trial balance", "All debits against all credits", r.debit, r.credit),
      of("ar", "Customers owe us", "Open invoices against Accounts receivable"),
      of("ap", "We owe suppliers", "Unpaid bills against Accounts payable"),
      of("customerAdvances", "Advances from customers", "Receipts not set against an invoice against Customer advances"),
      of("supplierAdvances", "Advances to suppliers", "Payments not set against a bill against Advances to suppliers"),
    ];
    const cheques = [of("chequesIn", "Cheques in hand", "Customer cheques not at the bank yet against Cheques in hand"), of("chequesOut", "Cheques issued", "Our cheques the bank has not paid yet against Cheques issued")];
    checks.push(...cheques.filter((c) => c.documents || c.ledger));
    if (set.stockStart) checks.push(of("stock", "Stock", "Units on hand at their cost against Inventory"));

    // what is filed cannot change any more: the return still open, from the day after the last one
    if (org.vatFrom) {
      const last = await tx.execute<{ d: string | null }>(sql`SELECT max(period_end)::text AS d FROM vat_returns WHERE organization_id = ${orgId} AND undone_at IS NULL`);
      const from = [start, org.vatFrom, last.rows[0]?.d ? addDays(last.rows[0].d, 1) : ""].sort().at(-1)!;
      if (from <= today) {
        const v = await vatReturnFor(tx, orgId, from, today);
        checks.push(row("vat", "VAT not filed yet", "The VAT return against the VAT accounts", v.boxes.payable, v.ledger));
      }
    }
    // what did not agree on the first day waits here until somebody finds it
    if (exact(Number(r.ledger_opening))) checks.push(row("opening", "Opening balance equity", "Differences of the opening balances. Clear it with a journal when you know what they are", 0, r.ledger_opening, true));
    return { start, checks };
  });
}
