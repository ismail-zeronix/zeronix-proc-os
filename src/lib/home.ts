import "server-only";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { waitingRows } from "@/lib/inventory/waiting";
import { orgProfile } from "@/lib/org";
import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { booksState, ledgerBalances, ledgerResult, salesByMonth, ledgerByMonth } from "@/lib/accounts-dashboard";
import { can, seesCosts, type Access } from "@/lib/auth/session";
import { dealVisible, invoiceVisible, orderVisible, quoteVisible, viewerOf, type Viewer } from "@/lib/auth/visibility";
import { dueCheques } from "@/lib/bank-data";
import { dubaiToday, TZ } from "@/lib/dates";
import { invoicePage, type InvoiceRow } from "@/lib/accounts-data";
import { stockOnHand } from "@/lib/inventory/data";
import { filedReturns } from "@/lib/ledger/vat";
import { lateOrders } from "@/lib/purchase-orders-sql";
import { addDays } from "@/lib/quotation";
import { exact } from "@/lib/money";
import { vatPeriods } from "@/lib/tax/vat201";
import { regimeFor } from "@/lib/tax/regime";

export function dubaiGreeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: TZ }).format(now)) % 24;
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function dubaiDateLabel(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(now);
}

/** "2026-12" → "Dec 26" */
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

/** The last `n` months, oldest first, as "YYYY-MM". */
export function lastMonths(today: string, n: number): string[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7));
}

export type NeedKey = "late" | "toBill" | "billsDue" | "poLate" | "cheques" | "quotes" | "deliver" | "toInvoice" | "low" | "vat" | "tasks" | "deals";
export interface Need {
  key: NeedKey;
  count: number;
  /** A few names, or a day. */
  hint: string;
}

interface Found {
  n: number;
  names: string[] | null;
}
const few = (f: Found, more = "more") => {
  const list = f.names ?? [];
  return list.length < f.n ? `${list.join(", ")} and ${f.n - list.length} ${more}` : list.join(", ");
};

/** What is still owed on invoice `i`, and on bill `b`. */
export const OWED_IN = sql`round(i.total - i.credited_total - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0), 3)`;
export const OWED_OUT = sql`round(b.total - b.credited_total - coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0), 3)`;

/** How many, and the first three names, of a list with the columns `name` and `pos`. */
const counted = async (q: ReturnType<typeof sql>): Promise<Found> => {
  const r = await db.execute<{ n: number; names: string[] | null }>(sql`WITH x AS (${q}) SELECT (SELECT count(*)::int FROM x) AS n, (SELECT array_agg(y.name) FROM (SELECT name FROM x ORDER BY pos LIMIT 3) y) AS names`);
  return { n: Number(r.rows[0].n), names: r.rows[0].names };
};

/** What waits for this person: only kinds of records they work with, and only those they may see. */
export const homeNeeds = cache(async (access: Access): Promise<Need[]> => {
  const v = viewerOf(access);
  const today = dubaiToday();
  const has = (r: Parameters<typeof can>[1]) => can(access, r);
  const jobs: Promise<Need | null>[] = [];
  const add = (key: NeedKey, when: boolean, f: () => Promise<Need | null>) => when && jobs.push(f().then((n) => (n && n.count ? { ...n, key } : null)));

  add("late", has("invoices.see"), async () => {
    const f = await counted(sql`SELECT i.customer_name AS name, i.due_date AS pos FROM invoices i WHERE i.status <> 'cancelled' AND i.due_date < ${today}::date AND ${OWED_IN} > 0 AND ${invoiceVisible(v, sql`i.id`)}`);
    return { key: "late", count: f.n, hint: few(f) };
  });
  add("toBill", has("bills.see") || has("bills.make"), async () => {
    if (!(await sellsFirst())) return null;
    const f = await counted(waitingRows(v));
    return { key: "toBill", count: f.n, hint: few(f) };
  });
  add("billsDue", has("payouts.make"), async () => {
    const f = await counted(sql`SELECT coalesce(s.name, b.paid_to) AS name, b.due_date AS pos FROM bills b LEFT JOIN contacts s ON s.id = b.supplier_id WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void' AND b.due_date <= ${today}::date + 7 AND ${OWED_OUT} > 0`);
    return { key: "billsDue", count: f.n, hint: few(f) };
  });
  add("poLate", has("purchaseOrders.see"), async () => {
    const f = await counted(sql`SELECT s.name, x.expected_on AS pos FROM (${lateOrders(today)}) x JOIN contacts s ON s.id = x.supplier_id`);
    return { key: "poLate", count: f.n, hint: few(f) };
  });
  add("cheques", has("bank.make"), async () => {
    const f = await counted(dueCheques(today));
    return { key: "cheques", count: f.n, hint: few(f) };
  });
  add("quotes", has("quotes.make"), async () => {
    const f = await counted(sql`SELECT c.name, q.valid_until AS pos FROM quotes q JOIN contacts c ON c.id = q.company_id WHERE q.status = 'sent' AND ${quoteVisible(v, { dealId: sql`q.deal_id`, ownerId: sql`q.owner_id`, createdBy: sql`q.created_by` })}`);
    return { key: "quotes", count: f.n, hint: few(f) };
  });
  add("deliver", has("deliveries.make"), async () => {
    const f = await counted(sql`SELECT c.name, o.created_at AS pos FROM sales_orders o JOIN contacts c ON c.id = o.company_id WHERE o.status = 'open' AND ${orderVisible(v, { dealId: sql`o.deal_id`, quoteId: sql`o.quote_id` })}`);
    return { key: "deliver", count: f.n, hint: few(f) };
  });
  add("toInvoice", has("orders.see") && has("invoices.make"), async () => {
    const f = await counted(sql`SELECT c.name, o.created_at AS pos FROM sales_orders o JOIN contacts c ON c.id = o.company_id WHERE o.status = 'delivered' AND ${orderVisible(v, { dealId: sql`o.deal_id`, quoteId: sql`o.quote_id` })}`);
    return { key: "toInvoice", count: f.n, hint: few(f) };
  });
  add("low", has("stock.see"), async () => {
    const list = (await stockOnHand(access.orgId)).filter((r) => r.reorderLevel != null && r.available < r.reorderLevel);
    return { key: "low", count: list.length, hint: few({ n: list.length, names: list.slice(0, 3).map((r) => r.name) }) };
  });
  add("vat", has("vat.make"), () => vatNeed(access.orgId, today));
  add("tasks", has("tasks.see"), async () => {
    const f = await counted(sql`SELECT t.title AS name, t.due_date AS pos FROM tasks t WHERE t.assigned_to = ${access.user.id} AND t.status = 'open' AND t.due_date <= ${today}::date`);
    return { key: "tasks", count: f.n, hint: few(f) };
  });
  add("deals", has("leads.see"), async () => {
    const f = await counted(sql`SELECT d.title AS name, d.follow_up_at AS pos FROM deals d WHERE d.stage NOT IN ('won', 'lost') AND d.follow_up_at < now() AND ${dealVisible(v, sql`d.id`)}`);
    return { key: "deals", count: f.n, hint: few(f) };
  });
  return (await Promise.all(jobs)).filter((n): n is Need => !!n);
});

/** The oldest VAT period that is over and not filed; nothing when the books are not started or VAT is not used. */
async function vatNeed(orgId: number, today: string): Promise<Need | null> {
  const s = schema.accountingSettings;
  const [[set], filed] = await Promise.all([db.select({ months: s.vatPeriodMonths, start: s.vatPeriodStartMonth, cutover: s.cutoverDate }).from(s).where(eq(s.organizationId, orgId)), filedReturns(orgId)]);
  const org = await orgProfile(orgId);
  if (!set?.cutover || !org.vatFrom) return null;
  const first = org.vatFrom > set.cutover ? org.vatFrom : set.cutover;
  const open = vatPeriods(today, set.months, set.start, regimeFor(org.taxRegime).returnDays)
    .filter((p) => p.to < today && p.to >= first && !filed.some((f) => f.periodEnd === p.to) && (!filed.length || p.to > filed[0].periodEnd))
    .at(-1);
  return open ? { key: "vat", count: 1, hint: `${open.label}, due ${new Date(`${open.due}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}` } : null;
}

export interface HomeFigures {
  /** What customers still owe on the invoices this person sees, and how much of it is late. */
  owed?: { total: number; late: number };
  /** What the company owes suppliers, and how much of it is due within a week. */
  owes?: { total: number; soon: number };
  sold?: { now: number; before: number };
  /** Money in bank and cash, from the ledger. */
  cash?: number;
  profit?: { now: number; sales: number };
  stock?: { items: number; low: number; value?: number };
  deliver?: number;
}

/** Sales before VAT of one period, over the invoices this person may see, less what was credited. */
async function sold(v: Viewer, from: string, to: string): Promise<number> {
  const r = await db.execute<{ net: number }>(sql`
    SELECT (coalesce((SELECT sum(i.subtotal) FROM invoices i WHERE i.kind = 'sale' AND i.issue_date BETWEEN ${from} AND ${to} AND ${invoiceVisible(v, sql`i.id`)}), 0)
      - coalesce((SELECT sum(c.subtotal) FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id WHERE i.kind = 'sale' AND c.issue_date BETWEEN ${from} AND ${to} AND ${invoiceVisible(v, sql`i.id`)}), 0))::float AS net`);
  return exact(Number(r.rows[0].net));
}

export async function homeFigures(access: Access): Promise<HomeFigures> {
  const v = viewerOf(access);
  const today = dubaiToday();
  const month = `${today.slice(0, 7)}-01`;
  const last = lastMonths(today, 2)[0];
  // the same days of last month, so a half month is not compared with a whole one
  const lastTo = [`${last}-${today.slice(8)}`, addDays(month, -1)].sort()[0];
  const has = (r: Parameters<typeof can>[1]) => can(access, r);
  const money = has("prices.see") && has("invoices.see");
  const books = has("reports.see") && access.seesAll && (await booksState(access.orgId)).on;

  const [owed, owes, now, before, balances, result, stock, deliver] = await Promise.all([
    money
      ? db.execute<{ total: number; late: number }>(sql`SELECT coalesce(sum(x.owed), 0)::float AS total, coalesce(sum(x.owed) FILTER (WHERE x.due < ${today}::date), 0)::float AS late FROM (SELECT ${OWED_IN} AS owed, i.due_date AS due FROM invoices i WHERE i.status <> 'cancelled' AND ${invoiceVisible(v, sql`i.id`)}) x WHERE x.owed > 0`).then((r) => r.rows[0])
      : undefined,
    has("bills.see")
      ? db.execute<{ total: number; soon: number }>(sql`SELECT coalesce(sum(x.owed), 0)::float AS total, coalesce(sum(x.owed) FILTER (WHERE x.due <= ${today}::date + 7), 0)::float AS soon FROM (SELECT ${OWED_OUT} AS owed, b.due_date AS due FROM bills b WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void') x WHERE x.owed > 0`).then((r) => r.rows[0])
      : undefined,
    money ? sold(v, month, today) : undefined,
    money ? sold(v, `${last}-01`, lastTo) : undefined,
    books ? ledgerBalances(access.orgId) : undefined,
    books && seesCosts(access) ? ledgerResult(access.orgId, month, today) : undefined,
    has("stock.see") && !has("invoices.see") ? stockOnHand(access.orgId) : undefined,
    has("deliveries.make") && !has("invoices.see") ? db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM sales_orders WHERE status = 'open'`).then((r) => Number(r.rows[0].n)) : undefined,
  ]);
  return {
    owed: owed && { total: Number(owed.total), late: Number(owed.late) },
    owes: owes && { total: Number(owes.total), soon: Number(owes.soon) },
    sold: now === undefined || before === undefined ? undefined : { now, before },
    cash: balances?.cash,
    profit: result && { now: result.profit, sales: result.income },
    stock: stock && { items: stock.filter((r) => r.onHand > 0).length, low: stock.filter((r) => r.reorderLevel != null && r.available < r.reorderLevel).length, value: seesCosts(access) ? exact(stock.reduce((t, r) => t + r.stockValue, 0)) : undefined },
    deliver,
  };
}

/** Twelve months of sales, with the costs beside them for whoever may see those. */
export async function homeTrend(access: Access): Promise<{ points: { label: string; sales: number; costs: number }[]; costs: boolean } | null> {
  if (!can(access, "prices.see") || !can(access, "invoices.see")) return null;
  const v = viewerOf(access);
  const today = dubaiToday();
  const months = lastMonths(today, 12);
  const from = `${months[0]}-01`;
  const costs = access.seesAll && can(access, "reports.see") && seesCosts(access) && (await booksState(access.orgId)).on;
  const [sales, ledger] = await Promise.all([
    v.seesAll
      ? salesByMonth(from, today)
      : db
          .execute<{ m: string; net: number }>(
            sql`SELECT m, sum(net)::float AS net FROM (
              SELECT to_char(i.issue_date, 'YYYY-MM') AS m, i.subtotal AS net FROM invoices i WHERE i.kind = 'sale' AND i.issue_date BETWEEN ${from} AND ${today} AND ${invoiceVisible(v, sql`i.id`)}
              UNION ALL
              SELECT to_char(c.issue_date, 'YYYY-MM'), -c.subtotal FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id WHERE i.kind = 'sale' AND c.issue_date BETWEEN ${from} AND ${today} AND ${invoiceVisible(v, sql`i.id`)}
            ) x GROUP BY 1`,
          )
          .then((r) => r.rows),
    costs ? ledgerByMonth(access.orgId, from, today) : [],
  ]);
  return {
    costs,
    points: months.map((m) => ({ label: monthLabel(m), sales: exact(Number(sales.find((s) => s.m === m)?.net ?? 0)), costs: exact(Number(ledger.find((s) => s.m === m)?.costs ?? 0)) })),
  };
}

/** The newest invoices this person may see. */
export async function latestInvoices(v: Viewer, limit = 8): Promise<InvoiceRow[]> {
  return (await invoicePage("all", { page: 1, size: limit, offset: 0, sort: "date", dir: "desc", q: "" }, v)).rows;
}

/** The customers who owe most, over the invoices this person may see. */
export async function owesMost(v: Viewer, limit = 7): Promise<{ id: number; name: string; owed: number; late: number }[]> {
  const today = dubaiToday();
  const r = await db.execute<{ id: number; name: string; owed: number; late: number }>(sql`
    SELECT x.id, max(x.name) AS name, sum(x.owed)::float AS owed, coalesce(sum(x.owed) FILTER (WHERE x.due < ${today}::date), 0)::float AS late
    FROM (SELECT i.company_id AS id, i.customer_name AS name, i.due_date AS due, ${OWED_IN} AS owed FROM invoices i WHERE i.status <> 'cancelled' AND ${invoiceVisible(v, sql`i.id`)}) x
    WHERE x.owed > 0 GROUP BY x.id ORDER BY 3 DESC LIMIT ${limit}`);
  return r.rows.map((x) => ({ ...x, id: Number(x.id), owed: Number(x.owed), late: Number(x.late) }));
}
