import "server-only";
import { sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { booksState, ledgerBalances, moneyByMonth, salesBetween, salesByMonth } from "@/lib/accounts-dashboard";
import { receivables } from "@/lib/accounts-data";
import { dubaiToday } from "@/lib/dates";
import { payables } from "@/lib/purchases-data";
import { getSetting } from "@/lib/settings";
import { eazytime, forecastMonth, MIN_BASIS, nextMonth, prevMonth, pushPlan, QUOTE_WIN_FALLBACK, rate, type EazyState, type Forecast, type PushPlan, type Rate } from "./forecast";

/**
 * Business pulse: how Zeronix is doing, read from the other apps (never written to). Money from Accounts (documents, and
 * the ledger for profit), the sales engine from CRM and Sales, activity from the sales routine, Eazytime from invoice
 * lines. The forecast rules are in forecast.ts. Founders only (callers check requireStrategy).
 */

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute<T>(q)).rows;
const n = (v: unknown) => Number(v ?? 0);
const DUBAI = sql.raw(`'Asia/Dubai'`);

export interface MonthFigures {
  month: string;
  sales: number;
  /** Null while the ledger is off (no cut-over date). */
  gross: number | null;
  profit: number | null;
  cashIn: number;
  cashOut: number;
}

export interface Pulse {
  today: string;
  month: string;
  /** The month the forecast is for (the next one). */
  forecastFor: string;
  ledgerOn: boolean;
  /** Months of the last year with any sales, for "how much history is there". */
  monthsWithSales: number;
  /** Oldest first: the 12 full months before this one, then this month so far. */
  months: MonthFigures[];
  /** Last month's sales up to the same day of the month, for a fair "so far" comparison. */
  lastToDate: { sales: number; until: string };
  cash: number | null;
  owedToUs: { owed: number; overdue: number; chase: { id: number; number: string; customer: string; balance: number; daysOverdue: number }[] };
  weOwe: { owed: number; overdue: number };
  sales: {
    leadsNow: number;
    leadsLast: number;
    quotesSentNow: number;
    quotesSentLast: number;
    quoteWin: Rate;
    avgWonQuote: number | null;
    open: { count: number; value: number };
    byStage: { stage: string; count: number; value: number }[];
    wonNow: { count: number; value: number };
    lostNow: number;
  };
  sources: { source: string; leads: number; won: number; wonValue: number }[];
  activity: { callsNow: number; callsLast: number; overdueFollowUps: number; quotesPerCall: number | null; stale: { id: number; title: string; company: string; value: number | null; days: number }[] };
  waiting: { count: number; value: number; expiring: { id: number; number: string; company: string; value: number; validUntil: string }[] };
  toInvoice: { count: number; value: number };
  forecast: Forecast;
  push: PushPlan;
  target: number | null;
  eazy: (EazyState & { keyword: string; billed: number }) | null;
  /** The word that marks an Eazytime invoice line (Strategy settings). */
  eazyKeyword: string;
}

const monthStart = (m: string) => `${m}-01`;
const monthEndDay = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

export const businessPulse = cache(async (orgId: number): Promise<Pulse> => {
  const today = dubaiToday();
  const month = today.slice(0, 7);
  const last = prevMonth(month);
  let first = month;
  for (let i = 0; i < 12; i++) first = prevMonth(first);
  const from = monthStart(first);
  const forecastFor = nextMonth(month);
  const lastUntil = [`${last}-${today.slice(8)}`, monthEndDay(last)].sort()[0];
  const [books, targetText, keyword, lastSoFar] = await Promise.all([booksState(orgId), getSetting("strategy_sales_target"), getSetting("strategy_eazytime_match"), salesBetween(monthStart(last), lastUntil)]);

  const [salesRows, moneyRows, ledgerRows, balances, recv, pay] = await Promise.all([
    salesByMonth(from, today),
    moneyByMonth(from, today),
    books.on
      ? rows<{ m: string; income: number; cogs: number; other: number }>(sql`
          SELECT to_char(e.date, 'YYYY-MM') AS m,
            coalesce(sum(l.credit - l.debit) FILTER (WHERE a.type = 'income'), 0)::float AS income,
            coalesce(sum(l.debit - l.credit) FILTER (WHERE a.type = 'expense' AND a.subtype = 'cogs'), 0)::float AS cogs,
            coalesce(sum(l.debit - l.credit) FILTER (WHERE a.type = 'expense' AND a.subtype <> 'cogs'), 0)::float AS other
          FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
          WHERE l.organization_id = ${orgId} AND e.date BETWEEN ${from} AND ${today} AND e.source_type <> 'opening' AND a.type IN ('income', 'expense')
          GROUP BY 1`)
      : Promise.resolve([]),
    books.on ? ledgerBalances(orgId) : Promise.resolve(null),
    receivables(),
    payables(),
  ]);

  const months: MonthFigures[] = [];
  for (let m = first; m <= month; m = nextMonth(m)) {
    const s = salesRows.find((r) => r.m === m);
    const c = moneyRows.find((r) => r.m === m);
    const l = ledgerRows.find((r) => r.m === m);
    const before = !books.cutover || monthEndDay(m) < books.cutover;
    months.push({
      month: m,
      sales: Math.round(n(s?.net)),
      gross: books.on && !before ? Math.round(n(l?.income) - n(l?.cogs)) : null,
      profit: books.on && !before ? Math.round(n(l?.income) - n(l?.cogs) - n(l?.other)) : null,
      cashIn: Math.round(n(c?.inn)),
      cashOut: Math.round(n(c?.out)),
    });
  }

  /* ---- the sales engine ---- */
  const sixAgo = monthStart(prevMonth(prevMonth(prevMonth(prevMonth(prevMonth(last))))));
  const [[q], [d], stages, sources, waitingList, openDeals, [act], stale, [orders], eazyRows] = await Promise.all([
    rows<{ sent_now: number; sent_last: number; won: number; answered: number; avg_won: number | null; waiting_n: number; waiting_v: number; sent90: number }>(sql`
      SELECT
        count(*) FILTER (WHERE (sent_at AT TIME ZONE ${DUBAI})::date >= ${monthStart(month)})::int AS sent_now,
        count(*) FILTER (WHERE (sent_at AT TIME ZONE ${DUBAI})::date BETWEEN ${monthStart(last)} AND ${monthEndDay(last)})::int AS sent_last,
        count(*) FILTER (WHERE status = 'accepted' AND sent_at > now() - interval '180 days')::int AS won,
        count(*) FILTER (WHERE status IN ('accepted', 'rejected', 'expired') AND sent_at > now() - interval '180 days')::int AS answered,
        avg(subtotal) FILTER (WHERE status = 'accepted' AND sent_at > now() - interval '180 days')::float AS avg_won,
        count(*) FILTER (WHERE status = 'sent' AND valid_until >= ${today})::int AS waiting_n,
        coalesce(sum(subtotal) FILTER (WHERE status = 'sent' AND valid_until >= ${today}), 0)::float AS waiting_v,
        count(*) FILTER (WHERE sent_at > now() - interval '90 days')::int AS sent90
      FROM quotes WHERE organization_id = ${orgId} AND sent_at IS NOT NULL`),
    rows<{ leads_now: number; leads_last: number; won_n: number; won_v: number; lost_n: number; follow: number }>(sql`
      SELECT
        count(*) FILTER (WHERE (created_at AT TIME ZONE ${DUBAI})::date >= ${monthStart(month)})::int AS leads_now,
        count(*) FILTER (WHERE (created_at AT TIME ZONE ${DUBAI})::date BETWEEN ${monthStart(last)} AND ${monthEndDay(last)})::int AS leads_last,
        count(*) FILTER (WHERE stage = 'won' AND (closed_at AT TIME ZONE ${DUBAI})::date >= ${monthStart(month)})::int AS won_n,
        coalesce(sum(value_aed) FILTER (WHERE stage = 'won' AND (closed_at AT TIME ZONE ${DUBAI})::date >= ${monthStart(month)}), 0)::float AS won_v,
        count(*) FILTER (WHERE stage = 'lost' AND (closed_at AT TIME ZONE ${DUBAI})::date >= ${monthStart(month)})::int AS lost_n,
        count(*) FILTER (WHERE stage NOT IN ('won', 'lost') AND follow_up_at < now())::int AS follow
      FROM deals`),
    rows<{ stage: string; count: number; value: number }>(sql`
      SELECT stage, count(*)::int AS count, coalesce(sum(value_aed), 0)::float AS value
      FROM deals WHERE stage NOT IN ('won', 'lost') GROUP BY 1`),
    rows<{ source: string; leads: number; won: number; won_value: number }>(sql`
      SELECT coalesce(nullif(trim(source), ''), 'Not recorded') AS source, count(*)::int AS leads,
        count(*) FILTER (WHERE stage = 'won')::int AS won, coalesce(sum(value_aed) FILTER (WHERE stage = 'won'), 0)::float AS won_value
      FROM deals WHERE (created_at AT TIME ZONE ${DUBAI})::date >= ${sixAgo}
      GROUP BY 1 ORDER BY won_value DESC, leads DESC LIMIT 10`),
    rows<{ id: number; number: string; company: string; value: number; valid_until: string; deal_id: number | null }>(sql`
      SELECT q.id, q.number, coalesce(c.name, '') AS company, q.subtotal::float AS value, q.valid_until::text AS valid_until, q.deal_id
      FROM quotes q LEFT JOIN companies c ON c.id = q.company_id
      WHERE q.organization_id = ${orgId} AND q.status = 'sent' AND q.valid_until >= ${today}
      ORDER BY q.valid_until, q.subtotal DESC`),
    rows<{ id: number; stage: string; value: number | null; expected_close: string | null }>(sql`
      SELECT id, stage, value_aed::float AS value, expected_close::text AS expected_close
      FROM deals WHERE stage NOT IN ('won', 'lost')`),
    rows<{ calls_now: number; calls_last: number; calls90: number }>(sql`
      SELECT
        count(*) FILTER (WHERE day >= ${monthStart(month)})::int AS calls_now,
        count(*) FILTER (WHERE day BETWEEN ${monthStart(last)} AND ${monthEndDay(last)})::int AS calls_last,
        count(*) FILTER (WHERE day > ${today}::date - 90)::int AS calls90
      FROM (
        SELECT (at AT TIME ZONE ${DUBAI})::date AS day FROM activities WHERE type = 'call' AND at > now() - interval '400 days'
        UNION ALL
        SELECT (created_at AT TIME ZONE ${DUBAI})::date FROM prospect_activities WHERE kind = 'call' AND created_at > now() - interval '400 days'
      ) x`),
    rows<{ id: number; title: string; company: string; value: number | null; days: number }>(sql`
      SELECT d.id, d.title, coalesce(c.name, '') AS company, d.value_aed::float AS value,
        (${today}::date - (greatest(d.created_at, coalesce(max(a.at), d.created_at)) AT TIME ZONE ${DUBAI})::date)::int AS days
      FROM deals d LEFT JOIN companies c ON c.id = d.company_id LEFT JOIN activities a ON a.deal_id = d.id
      WHERE d.stage NOT IN ('won', 'lost')
      GROUP BY d.id, c.name
      HAVING greatest(d.created_at, coalesce(max(a.at), d.created_at)) < now() - interval '14 days'
      ORDER BY d.value_aed DESC NULLS LAST LIMIT 6`),
    rows<{ count: number; value: number }>(sql`
      SELECT count(*)::int AS count, coalesce(sum(subtotal), 0)::float AS value
      FROM sales_orders WHERE organization_id = ${orgId} AND status IN ('open', 'delivered')`),
    keyword.trim()
      ? rows<{ customer_id: number; day: string; amount: number }>(sql`
          SELECT i.company_id AS customer_id, i.issue_date::text AS day, sum(it.qty * it.unit_price)::float AS amount
          FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
          WHERE i.organization_id = ${orgId} AND i.kind = 'sale' AND i.status <> 'cancelled' AND it.description ILIKE ${"%" + keyword.trim() + "%"}
          GROUP BY i.id`)
      : Promise.resolve([]),
  ]);

  const quoteWin = rate(n(q.won), n(q.answered), QUOTE_WIN_FALLBACK);
  const quotedDeals = new Set(waitingList.map((w) => w.deal_id).filter((x): x is number => x != null));
  const history = months.slice(0, -1).map((m) => ({ month: m.month, sales: m.sales }));
  const forecast = forecastMonth({
    month: forecastFor,
    history,
    toInvoice: n(orders.value),
    waitingQuotes: n(q.waiting_v),
    quoteWin,
    deals: openDeals.map((x) => ({ stage: x.stage, value: x.value == null ? null : n(x.value), expectedClose: x.expected_close, quoted: quotedDeals.has(x.id) })),
  });
  const target = Number(targetText) > 0 ? Number(targetText) : null;
  const avgWonQuote = q.avg_won == null ? null : Math.round(n(q.avg_won));
  const quotesPerCall = n(act.calls90) >= MIN_BASIS ? n(q.sent90) / n(act.calls90) : null;
  const push = pushPlan({ target, likely: forecast.likely, avgQuote: avgWonQuote, quoteWin, quotesPerCall });

  const eazyBills = eazyRows.map((r) => ({ customerId: r.customer_id, day: r.day, amount: n(r.amount) }));
  const eazy = eazyBills.length ? { ...eazytime(eazyBills, today, forecastFor), keyword: keyword.trim(), billed: eazyBills.length } : null;

  return {
    today,
    month,
    forecastFor,
    ledgerOn: books.on,
    monthsWithSales: history.filter((h) => h.sales > 0).length,
    months,
    lastToDate: { sales: Math.round(lastSoFar.net), until: lastUntil },
    cash: balances ? Math.round(balances.cash) : null,
    owedToUs: {
      owed: Math.round(recv.owed),
      overdue: Math.round(recv.overdue),
      chase: recv.open
        .filter((i) => i.state.key === "overdue")
        .slice(0, 6)
        .map((i) => ({ id: i.id, number: i.number, customer: i.customerName, balance: Math.round(i.state.balance), daysOverdue: i.state.daysOverdue })),
    },
    weOwe: { owed: Math.round(pay.owed), overdue: Math.round(pay.overdue) },
    sales: {
      leadsNow: n(d.leads_now),
      leadsLast: n(d.leads_last),
      quotesSentNow: n(q.sent_now),
      quotesSentLast: n(q.sent_last),
      quoteWin,
      avgWonQuote,
      open: { count: stages.reduce((s, x) => s + n(x.count), 0), value: Math.round(stages.reduce((s, x) => s + n(x.value), 0)) },
      byStage: stages.map((x) => ({ stage: x.stage, count: n(x.count), value: Math.round(n(x.value)) })),
      wonNow: { count: n(d.won_n), value: Math.round(n(d.won_v)) },
      lostNow: n(d.lost_n),
    },
    sources: sources.map((s) => ({ source: s.source, leads: n(s.leads), won: n(s.won), wonValue: Math.round(n(s.won_value)) })),
    activity: { callsNow: n(act.calls_now), callsLast: n(act.calls_last), overdueFollowUps: n(d.follow), quotesPerCall, stale: stale.map((s) => ({ ...s, value: s.value == null ? null : Math.round(n(s.value)), days: n(s.days) })) },
    waiting: {
      count: n(q.waiting_n),
      value: Math.round(n(q.waiting_v)),
      expiring: waitingList.slice(0, 6).map((w) => ({ id: w.id, number: w.number, company: w.company, value: Math.round(n(w.value)), validUntil: w.valid_until })),
    },
    toInvoice: { count: n(orders.count), value: Math.round(n(orders.value)) },
    forecast,
    push,
    target,
    eazy,
    eazyKeyword: keyword.trim(),
  };
});

/**
 * Live values for the plan's KPIs, by KPI key (the imported names as slugs). KPIs missing here stay "Not measured".
 * Money KPIs are the last full month (the current one is still open).
 */
export function liveKpis(p: Pulse, plan: { execution: number | null; onTime: number | null }): Record<string, { value: number; unit: "aed" | "pct" | "count"; note: string }> {
  const out: Record<string, { value: number; unit: "aed" | "pct" | "count"; note: string }> = {};
  const full = p.months.at(-2);
  if (plan.execution != null) out.verified_plan_completion = { value: plan.execution, unit: "pct", note: "Done work in the plan (weight)" };
  if (plan.onTime != null) out.on_time_completion = { value: plan.onTime, unit: "pct", note: "Done by the due date" };
  if (full?.gross != null) out.gross_profit = { value: full.gross, unit: "aed", note: `${full.month}, from the ledger` };
  if (full?.profit != null) out.net_profit = { value: full.profit, unit: "aed", note: `${full.month}, from the ledger` };
  if (p.sales.quoteWin.measured) out.quote_win_rate = { value: p.sales.quoteWin.value * 100, unit: "pct", note: `Last 180 days, ${p.sales.quoteWin.basis} answered quotes` };
  if (p.eazy) {
    out.mrr = { value: p.eazy.mrr, unit: "aed", note: "Eazytime yearly fees ÷ 12" };
    out.paid_active_eazytime_customers = { value: p.eazy.active, unit: "count", note: "Paid within the last year (+30 days to renew)" };
  }
  return out;
}

export type LiveKpis = ReturnType<typeof liveKpis>;

/** Plan figures for liveKpis from a plan overview: execution %, and on time across every owner (vacant included). */
export function planKpiInputs(o: { exec: { pct: number | null }; owners: { onTime: { due: number; onTime: number } }[] }): { execution: number | null; onTime: number | null } {
  const due = o.owners.reduce((s, w) => s + w.onTime.due, 0);
  const ok = o.owners.reduce((s, w) => s + w.onTime.onTime, 0);
  return { execution: o.exec.pct, onTime: due ? Math.round((ok / due) * 1000) / 10 : null };
}

/** A live KPI value as text: AED, a percentage or a count. */
export function liveText(v: { value: number; unit: "aed" | "pct" | "count" }): string {
  if (v.unit === "aed") return `AED ${Math.round(v.value).toLocaleString("en-US")}`;
  if (v.unit === "pct") return `${Math.round(v.value * 10) / 10}%`;
  return v.value.toLocaleString("en-US");
}
