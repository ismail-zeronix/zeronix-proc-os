import "server-only";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { waitingRows } from "@/lib/inventory/waiting";
import { viewerOf } from "@/lib/auth/visibility";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { dueCheques } from "@/lib/bank-data";
import { monthLabel } from "@/lib/home";
import { booksChecks, booksOff, type BookCheck } from "@/lib/ledger/checks";
import { vatProblems } from "@/lib/ledger/vat";
import { orgProfile } from "@/lib/org";
import { lateOrders } from "@/lib/purchase-orders-sql";
import { addDays, longDay } from "@/lib/quotation";
import { regimeFor } from "@/lib/tax/regime";
import { vatPeriodOf } from "@/lib/tax/vat201";

/** done: found in order. open: something waits. look: only a person can tell. none: nothing to do this month. */
export type StepState = "done" | "open" | "look" | "none";

export interface MonthStep {
  key: "invoice" | "bills" | "sold" | "cheques" | "bank" | "stock" | "journals" | "books" | "vat" | "reports";
  title: string;
  state: StepState;
  hint: string;
  action?: { label: string; href: string };
}

export interface MonthEnd {
  /** YYYY-MM, its first and last day and its name. */
  month: string;
  from: string;
  to: string;
  label: string;
  /** Its last day is behind us, so it can be closed. */
  over: boolean;
  closed: boolean;
  lockDate: string | null;
  /** The months before it that closing it closes too. */
  alsoCloses: string[];
  steps: MonthStep[];
  checks: BookCheck[];
  /** Months to choose from, newest first. */
  months: { month: string; label: string; closed: boolean }[];
}

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const nextMonth = (month: string) => addDays(lastDay(month), 1).slice(0, 7);

/** "3 · Al Noor, Gulf Build and 1 more": how many, with the first names. */
const named = (names: readonly string[], n: number) => {
  const first = names.slice(0, 3);
  const more = n - first.length;
  return `${first.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
};

/** The months of the books, the oldest first: from the day they start to this month. */
export function monthsOf(start: string, today: string): string[] {
  const out: string[] = [];
  for (let m = start.slice(0, 7); m <= today.slice(0, 7); m = nextMonth(m)) out.push(m);
  return out;
}

/** The month to work on: the first that is over and not closed, else the last that is over, else this one. */
export function monthToClose(months: readonly string[], lockDate: string | null, today: string): string {
  const over = months.filter((m) => lastDay(m) < today);
  return over.find((m) => !lockDate || lastDay(m) > lockDate) ?? over.at(-1) ?? months.at(-1) ?? today.slice(0, 7);
}

async function list(q: ReturnType<typeof sql>): Promise<{ n: number; names: string[] }> {
  const r = await db.execute<{ n: number; names: string[] | null }>(sql`WITH x AS (${q}) SELECT (SELECT count(*)::int FROM x) AS n, (SELECT array_agg(y.name) FROM (SELECT name FROM x ORDER BY pos LIMIT 3) y) AS names`);
  return { n: Number(r.rows[0].n), names: r.rows[0].names ?? [] };
}

/**
 * What to finish before a month is closed, in the order an accountant works: the papers of the month, the money, stock
 * and adjustments, whether the books agree, VAT, and a look at the result. Closing it is the lock date
 * (settings/book-actions.ts setLockDate). Null while the books have not started.
 */
export async function monthEnd(access: Access, asked?: string, today = dubaiToday()): Promise<MonthEnd | null> {
  const orgId = access.orgId;
  const s = schema.accountingSettings;
  const [set] = await db.select({ start: s.cutoverDate, lockDate: s.lockDate, stockStart: s.stockStart, vatMonths: s.vatPeriodMonths, vatStart: s.vatPeriodStartMonth }).from(s).where(eq(s.organizationId, orgId));
  if (!set?.start || set.start > today) return null;
  const all = monthsOf(set.start, today);
  const month = asked && all.includes(asked) ? asked : monthToClose(all, set.lockDate, today);
  const to = lastDay(month);
  const from = `${month}-01`;
  const over = to < today;
  const isClosed = (m: string) => !!set.lockDate && lastDay(m) <= set.lockDate;
  const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const has = (r: Parameters<typeof can>[1]) => can(access, r);
  const org = await orgProfile(orgId);
  const steps: MonthStep[] = [];

  if (has("orders.see")) {
    const d = await list(sql`SELECT c.name, o.delivered_on AS pos FROM sales_orders o JOIN contacts c ON c.id = o.company_id WHERE o.organization_id = ${orgId} AND o.status = 'delivered' AND o.delivered_on <= ${to}`);
    steps.push({ key: "invoice", title: "Invoice what was delivered", state: d.n ? "open" : "done", hint: d.n ? `${d.n === 1 ? "1 delivered order has" : `${d.n} delivered orders have`} no invoice: ${named(d.names, d.n)}` : "Every delivered order has its invoice", action: { label: "Orders", href: "/orders?view=delivered" } });
  }

  const po = has("purchaseOrders.see") ? await list(sql`SELECT c.name, x.expected_on AS pos FROM (${lateOrders(addDays(to, 1))}) x JOIN contacts c ON c.id = x.supplier_id`) : { n: 0, names: [] };
  steps.push(
    po.n
      ? { key: "bills", title: "Enter the supplier bills", state: "open", hint: `${po.n === 1 ? "1 purchase order was" : `${po.n} purchase orders were`} expected by then and ${po.n === 1 ? "has" : "have"} no bill: ${named(po.names, po.n)}`, action: { label: "Purchase orders", href: "/purchase-orders?view=late" } }
      : { key: "bills", title: "Enter the supplier bills", state: "look", hint: "Bills, expenses and receipts of the month, also those that come late", ...(has("bills.see") ? { action: { label: "Bills", href: "/bills" } } : {}) },
  );

  // selling before buying: what was sold in the month or before and still has no supplier bill
  if (has("bills.see") && (await sellsFirst())) {
    const w = await list(waitingRows(viewerOf(access), to));
    steps.push(
      w.n
        ? { key: "sold", title: "Sold, no supplier bill yet", state: "open", hint: `${w.n === 1 ? "1 line sold" : `${w.n} lines sold`} by then ${w.n === 1 ? "has" : "have"} no bill: ${named(w.names, w.n)}. Enter the bills, or ask your accountant whether to accrue the cost`, action: { label: "Sold, to bill", href: "/sold-to-bill" } }
        : { key: "sold", title: "Sold, no supplier bill yet", state: "done", hint: "Every line sold has its supplier bill" },
    );
  }

  const ch = await list(dueCheques(to));
  steps.push({
    key: "cheques",
    title: "Cheques of the month",
    state: ch.n ? "open" : "done",
    hint: ch.n ? `${ch.n === 1 ? "1 cheque is" : `${ch.n} cheques are`} dated up to ${longDay(to)} and not marked as deposited or paid: ${named(ch.names, ch.n)}` : "None waits for the bank",
    ...(has("bank.see") ? { action: { label: "Cheques", href: "/cheques" } } : {}),
  });

  // an account that was never used up to then has nothing to agree
  const banks = await db.execute<{ id: number; name: string; agreed: string | null }>(sql`
    SELECT b.id, b.name, (SELECT max(t.to_on)::text FROM bank_statements t WHERE t.bank_account_id = b.id AND t.status = 'done') AS agreed
    FROM bank_accounts b WHERE b.organization_id = ${orgId} AND b.kind IN ('bank', 'card')
      AND EXISTS (SELECT 1 FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_id = b.account_id AND e.date <= ${to})
    ORDER BY b.is_default DESC, b.name`);
  const waiting = banks.rows.filter((b) => !b.agreed || b.agreed < to);
  steps.push({
    key: "bank",
    title: "Agree the bank statements",
    state: !banks.rows.length ? "none" : waiting.length ? "open" : "done",
    hint: !banks.rows.length
      ? "No bank account was used"
      : waiting.length
        ? waiting.map((b) => `${b.name}: ${b.agreed ? `agreed up to ${longDay(b.agreed)}` : "never agreed"}`).join(" · ")
        : `Every account agrees with the bank up to ${longDay(to)}`,
    ...(has("bank.see") && banks.rows.length ? { action: { label: "Statements", href: waiting.length === 1 ? `/bank/${waiting[0].id}/statements` : "/bank" } } : {}),
  });

  if (set.stockStart && set.stockStart <= to) {
    const q = await db.execute<{ short: number; uncosted: number }>(sql`
      SELECT (SELECT count(*)::int FROM items WHERE organization_id = ${orgId} AND track_stock AND on_hand < 0) AS short,
        (SELECT count(DISTINCT item_id)::int FROM stock_moves WHERE organization_id = ${orgId} AND uncosted_qty > 0) AS uncosted`);
    const short = Math.max(Number(q.rows[0].short), Number(q.rows[0].uncosted));
    steps.push({ key: "stock", title: "Stock", state: short ? "open" : "look", hint: short ? `${short === 1 ? "1 item was" : `${short} items were`} sold beyond the stock: enter the supplier bill or adjust the count` : "Nothing is below zero. Count the shelf and enter the differences", ...(has("stock.see") ? { action: { label: short ? "Stock" : "Adjustments", href: short ? "/stock" : "/adjustments" } } : {}) });
  } else {
    const q = await db.execute<{ n: number; goods: number }>(sql`
      SELECT (SELECT count(*)::int FROM journal_entries e WHERE e.organization_id = ${orgId} AND e.source_type = 'stock_count' AND e.date = ${to} AND e.reversal_of_id IS NULL AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.reversal_of_id = e.id)) AS n,
        (SELECT count(*)::int FROM items WHERE organization_id = ${orgId} AND is_active AND kind = 'goods') AS goods`);
    if (Number(q.rows[0].n) || Number(q.rows[0].goods)) {
      const valued = Number(q.rows[0].n) > 0;
      steps.push({ key: "stock", title: "Closing stock", state: valued ? "done" : "look", hint: valued ? `Valued on ${longDay(to)}` : "Enter what the goods on the shelf are worth, so they are not counted as a cost", action: { label: "Closing stock", href: `/closing-stock?date=${over ? to : today}` } });
    }
  }

  const jv = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM journal_entries WHERE organization_id = ${orgId} AND source_type = 'manual' AND reversal_of_id IS NULL AND date BETWEEN ${from} AND ${to}`);
  const n = Number(jv.rows[0].n);
  steps.push({ key: "journals", title: "Accruals, depreciation and salaries", state: "look", hint: n ? `${n === 1 ? "1 journal" : `${n} journals`} entered for the month` : "Costs of the month with no paper yet: enter them as journals", ...(has("journals.make") ? { action: { label: "New journal", href: "/journals/new" } } : {}) });

  const { checks } = await booksChecks(orgId, today);
  const off = booksOff(checks);
  steps.push({ key: "books", title: "The books agree with the papers", state: off.length ? "open" : "done", hint: off.length ? `Does not agree: ${off.map((c) => c.label).join(", ")}` : "Checked now, and every night" });

  if (org.vatFrom && org.vatFrom <= to) {
    const regime = regimeFor(org.taxRegime);
    const period = vatPeriodOf(to, set.vatMonths, set.vatStart, regime.returnDays);
    const q = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM vat_returns WHERE organization_id = ${orgId} AND undone_at IS NULL AND period_end >= ${to}`);
    const problems = (await vatProblems(from, to)).length;
    const check = problems ? `${problems === 1 ? "1 document" : `${problems} documents`} to look at in the tax invoice checks` : "";
    const filed = Number(q.rows[0].n) > 0;
    const ends = period.to === to;
    steps.push({
      key: "vat",
      title: "VAT return",
      state: filed ? "done" : ends ? "open" : problems ? "look" : "none",
      hint: filed ? "Filed" : [ends ? `${period.label}, to be filed by ${longDay(period.due)}` : `Nothing to file yet: the period runs to ${longDay(period.to)}`, check].filter(Boolean).join(" · "),
      ...(has("vat.see") ? { action: problems && !ends ? { label: "Checks", href: `/reports?r=vat-check&period=custom&from=${from}&to=${to}` } : { label: "VAT return", href: `/vat?from=${period.from}` } } : {}),
    });
  }

  steps.push({ key: "reports", title: "Look at the result", state: "look", hint: "Does the profit of the month make sense, next to the month before?", ...(has("reports.see") ? { action: { label: "Profit and loss", href: `/reports?r=pl&period=custom&from=${from}&to=${to}&compare=prev` } } : {}) });

  return {
    month,
    from,
    to,
    label: label(month),
    over,
    closed: isClosed(month),
    lockDate: set.lockDate,
    alsoCloses: all.filter((m) => m < month && !isClosed(m)).map(label),
    steps,
    checks,
    months: [...all].reverse().map((m) => ({ month: m, label: monthLabel(m), closed: isClosed(m) })),
  };
}
