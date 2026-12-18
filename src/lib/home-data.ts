import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { dealVisible, invoiceVisible, orderVisible, quoteVisible, type Viewer } from "@/lib/auth/visibility";
import { dubaiToday, TZ } from "@/lib/dates";
import { OWED_IN, OWED_OUT } from "@/lib/home";
import { exact } from "@/lib/money";
import { addDays } from "@/lib/quotation";
import { dealStageStats } from "@/lib/sales-data";
import { isLeadStage, OPEN_STAGES } from "@/lib/sales";

/**
 * The home screens' own numbers and lists (lib/home.ts has the ones every home shares). Every query goes through the
 * same visibility rules as the lists, so a person on "own records" only ever sees their own.
 */

const rows = async <T>(q: SQL): Promise<T[]> => (await db.execute<T & Record<string, unknown>>(q)).rows as T[];

/** The first day of this month, and today, as "YYYY-MM-DD". */
export function thisMonth(today = dubaiToday()) {
  const from = `${today.slice(0, 7)}-01`;
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, today, daysLeft: days - Number(today.slice(8, 10)) };
}

/**
 * Who sold an invoice: the deal's owner, else the quote's owner, else whoever made it. Joined as `seller` on an
 * invoice aliased `i`, so a sale is counted once, for one person (assignees of a deal do not all count it).
 */
const SELLER_JOINS = sql`
  LEFT JOIN sales_orders so ON so.id = i.order_id
  LEFT JOIN quotes sq ON sq.id = coalesce(i.quote_id, so.quote_id)
  LEFT JOIN deals sd ON sd.id = coalesce(i.deal_id, so.deal_id, sq.deal_id)`;
const SELLER = sql`coalesce(sd.owner_id, sq.owner_id, i.created_by)`;

/** Sales before VAT this month per person (credit notes taken off), for the target ring and the team table. */
async function soldByPerson(from: string, to: string, only?: number): Promise<Map<number, number>> {
  const who = only ? sql`AND ${SELLER} = ${only}` : sql``;
  const r = await rows<{ id: number; net: number }>(sql`
    SELECT seller AS id, sum(net)::float AS net FROM (
      SELECT ${SELLER} AS seller, i.subtotal AS net FROM invoices i ${SELLER_JOINS}
        WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date BETWEEN ${from} AND ${to} ${who}
      UNION ALL
      SELECT ${SELLER}, -c.subtotal FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id ${SELLER_JOINS}
        WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND c.issue_date BETWEEN ${from} AND ${to} ${who}
    ) x WHERE seller IS NOT NULL GROUP BY 1`);
  return new Map(r.map((x) => [Number(x.id), exact(Number(x.net))]));
}

export interface TargetState {
  sold: number;
  target: number | null;
  /** The same days of last month, for the change when there is no target. */
  before: number;
  daysLeft: number;
}

/** One person's month against their own target. */
export async function myMonth(userId: number): Promise<TargetState> {
  const m = thisMonth();
  const y = Number(m.today.slice(0, 4));
  const mo = Number(m.today.slice(5, 7));
  const lastFrom = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 10);
  const lastEnd = addDays(m.from, -1);
  const lastTo = [`${lastFrom.slice(0, 8)}${m.today.slice(8)}`, lastEnd].sort()[0];
  const [now, before, [t]] = await Promise.all([
    soldByPerson(m.from, m.today, userId),
    soldByPerson(lastFrom, lastTo, userId),
    rows<{ target: number | null }>(sql`SELECT monthly_target::float AS target FROM users WHERE id = ${userId}`),
  ]);
  return { sold: now.get(userId) ?? 0, before: before.get(userId) ?? 0, target: t?.target == null ? null : Number(t.target), daysLeft: m.daysLeft };
}

export interface TeamLine {
  id: number;
  name: string;
  sold: number;
  target: number | null;
  quotes: number;
  late: number;
}

/**
 * The people who sell, this month: everyone with the Sales role or a target, and anyone else who sold or has a quote
 * waiting. Who sold is counted by SELLER; quotes and late follow-ups are the ones in their name.
 */
export async function teamThisMonth(): Promise<TeamLine[]> {
  const m = thisMonth();
  const [sold, people] = await Promise.all([
    soldByPerson(m.from, m.today),
    rows<{ id: number; name: string; role: string; target: number | null; quotes: number; late: number }>(sql`
      SELECT u.id, u.name, coalesce(r.base, u.role) AS role, u.monthly_target::float AS target,
        (SELECT count(*)::int FROM quotes q WHERE q.status = 'sent' AND coalesce(q.owner_id, q.created_by) = u.id) AS quotes,
        (SELECT count(*)::int FROM deals d WHERE d.owner_id = u.id AND d.stage NOT IN ('won', 'lost') AND d.follow_up_at < now()) AS late
      FROM users u LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.is_active`),
  ]);
  return people
    .map((p) => ({ id: Number(p.id), name: p.name, sold: sold.get(Number(p.id)) ?? 0, target: p.target == null ? null : Number(p.target), quotes: Number(p.quotes), late: Number(p.late), role: p.role }))
    .filter((p) => p.role === "sales" || p.target != null || p.sold !== 0 || p.quotes > 0)
    .sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name))
    .map(({ role: _role, ...p }) => (void _role, p));
}

export interface StageLine {
  key: string;
  label: string;
  count: number;
  value: number;
  href: string;
}

/** Open deals per stage, as far as this person may see them. `all` = the company view (the lists open on everyone's). */
export async function pipeline(v: Viewer, all: boolean): Promise<StageLine[]> {
  const stats = await dealStageStats(v);
  return OPEN_STAGES.map((s) => ({
    key: s.key,
    label: s.label,
    count: stats[s.key]?.count ?? 0,
    value: exact(stats[s.key]?.value ?? 0),
    href: `${isLeadStage(s.key) ? "/crm/leads" : "/crm/deals"}?stage=${s.key}${all ? "&who=all" : ""}`,
  }));
}

/** Open deals in all: how many, how much, and how many wait for a follow-up that is due. */
export async function openDeals(v: Viewer): Promise<{ count: number; value: number; late: number }> {
  const [r] = await rows<{ count: number; value: number; late: number }>(sql`
    SELECT count(*)::int AS count, coalesce(sum(d.value_aed), 0)::float AS value, count(*) FILTER (WHERE d.follow_up_at < now())::int AS late
    FROM deals d WHERE d.stage NOT IN ('won', 'lost') AND ${dealVisible(v, sql`d.id`)}`);
  return { count: Number(r.count), value: exact(Number(r.value)), late: Number(r.late) };
}

/** Quotes sent and not answered: how many, their value before VAT, and how many run out within three days. */
export async function quotesWaiting(v: Viewer): Promise<{ count: number; value: number; soon: number }> {
  const today = dubaiToday();
  const [r] = await rows<{ count: number; value: number; soon: number }>(sql`
    SELECT count(*)::int AS count, coalesce(sum(q.subtotal), 0)::float AS value, count(*) FILTER (WHERE q.valid_until <= ${today}::date + 3)::int AS soon
    FROM quotes q WHERE q.status = 'sent' AND ${quoteVisible(v, { dealId: sql`q.deal_id`, ownerId: sql`q.owner_id`, createdBy: sql`q.created_by` })}`);
  return { count: Number(r.count), value: exact(Number(r.value)), soon: Number(r.soon) };
}

/* ---------- to do today ---------- */

export type TodoKind = "follow" | "quote" | "task" | "late" | "order";
export interface Todo {
  key: string;
  kind: TodoKind;
  title: string;
  sub: string;
  stage?: string;
  /** Days late (positive), 0 today, negative = days still to go. */
  late: number;
  /** For quotes: the day it runs out. */
  until?: string;
  href: string;
  amount?: number;
  taskId?: number;
}

/** Days from `day` to today: 2 = two days late, 0 = today, -1 = tomorrow. */
const lateBy = (day: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);

/**
 * What this one person should do today: their follow-ups, their quotes with no answer, their tasks, their late invoices
 * and their delivered orders with no invoice. Only the kinds their role and company have. The most late first.
 */
export async function todoFor(access: Access): Promise<Todo[]> {
  const me = access.user.id;
  const today = dubaiToday();
  const has = (r: Parameters<typeof can>[1]) => can(access, r);
  const jobs: Promise<Todo[]>[] = [];
  if (has("leads.see")) {
    jobs.push(
      rows<{ id: number; title: string; stage: string; company: string; contact: string | null; due: string }>(sql`
        SELECT d.id, d.title, d.stage, c.name AS company, ct.name AS contact, to_char(d.follow_up_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS due
        FROM deals d JOIN companies c ON c.id = d.company_id LEFT JOIN contacts ct ON ct.id = d.contact_id
        WHERE d.stage NOT IN ('won', 'lost') AND (d.follow_up_at AT TIME ZONE ${TZ})::date <= ${today}::date
          AND EXISTS (SELECT 1 FROM deal_assignees a WHERE a.deal_id = d.id AND a.user_id = ${me})
        ORDER BY d.follow_up_at LIMIT 25`).then((r) =>
        r.map((d) => ({ key: `d${d.id}`, kind: "follow" as const, title: d.title, sub: [d.company, d.contact].filter(Boolean).join(" · "), stage: d.stage, late: lateBy(d.due, today), href: `/crm/deals/${d.id}` })),
      ),
    );
  }
  if (has("quotes.see")) {
    jobs.push(
      rows<{ id: number; number: string; company: string; total: number; until: string; days: number }>(sql`
        SELECT q.id, q.number, c.name AS company, q.total::float AS total, q.valid_until::text AS until,
          coalesce(extract(day FROM now() - q.sent_at), 0)::int AS days
        FROM quotes q JOIN companies c ON c.id = q.company_id
        WHERE q.status = 'sent' AND (q.valid_until <= ${today}::date + 3 OR q.sent_at <= now() - interval '7 days')
          AND (coalesce(q.owner_id, q.created_by) = ${me} OR (q.deal_id IS NOT NULL AND EXISTS (SELECT 1 FROM deal_assignees a WHERE a.deal_id = q.deal_id AND a.user_id = ${me})))
        ORDER BY q.valid_until LIMIT 25`).then((r) =>
        r.map((q) => ({
          key: `q${q.id}`,
          kind: "quote" as const,
          title: `${q.number} has no answer`,
          sub: [q.company, Number(q.days) ? `sent ${q.days} ${Number(q.days) === 1 ? "day" : "days"} ago` : ""].filter(Boolean).join(" · "),
          late: lateBy(q.until, today),
          until: q.until,
          amount: Number(q.total),
          href: `/quotes/${q.id}`,
        })),
      ),
    );
  }
  if (has("tasks.see")) {
    jobs.push(
      rows<{ id: number; title: string; due: string; by: string | null }>(sql`
        SELECT t.id, t.title, t.due_date::text AS due, CASE WHEN t.created_by = ${me} THEN NULL ELSE u.name END AS by
        FROM tasks t LEFT JOIN users u ON u.id = t.created_by
        WHERE t.assigned_to = ${me} AND t.status = 'open' AND t.due_date <= ${today}::date ORDER BY t.due_date LIMIT 25`).then((r) =>
        r.map((t) => ({ key: `t${t.id}`, kind: "task" as const, title: t.title, sub: t.by ? `Task from ${t.by}` : "Your task", late: lateBy(t.due, today), href: "/tasks", taskId: Number(t.id) })),
      ),
    );
  }
  if (has("invoices.see")) {
    jobs.push(
      rows<{ id: number; number: string; customer: string; due: string; owed: number }>(sql`
        SELECT i.id, i.number, i.customer_name AS customer, i.due_date::text AS due, ${OWED_IN}::float AS owed
        FROM invoices i ${SELLER_JOINS}
        WHERE i.status <> 'cancelled' AND i.due_date < ${today}::date AND ${OWED_IN} > 0 AND ${SELLER} = ${me}
        ORDER BY i.due_date LIMIT 25`).then((r) =>
        r.map((i) => ({ key: `i${i.id}`, kind: "late" as const, title: `${i.number} is late`, sub: i.customer, late: lateBy(i.due, today), amount: Number(i.owed), href: `/invoices/${i.id}` })),
      ),
    );
  }
  if (has("orders.see") && has("invoices.make")) {
    jobs.push(
      rows<{ id: number; number: string; company: string; total: number; day: string }>(sql`
        SELECT o.id, o.number, c.name AS company, o.total::float AS total, coalesce(o.delivered_on, o.created_at::date)::text AS day
        FROM sales_orders o JOIN companies c ON c.id = o.company_id
        LEFT JOIN quotes oq ON oq.id = o.quote_id LEFT JOIN deals od ON od.id = coalesce(o.deal_id, oq.deal_id)
        WHERE o.status = 'delivered' AND coalesce(od.owner_id, oq.owner_id, o.created_by) = ${me}
        ORDER BY o.delivered_on NULLS LAST LIMIT 25`).then((r) =>
        r.map((o) => ({ key: `o${o.id}`, kind: "order" as const, title: `${o.number} delivered, no invoice`, sub: o.company, late: lateBy(o.day, today), amount: Number(o.total), href: `/orders/${o.id}` })),
      ),
    );
  }
  const all = (await Promise.all(jobs)).flat();
  // the most late first; among the same day, follow-ups before the rest
  const order: Record<TodoKind, number> = { follow: 0, late: 1, quote: 2, task: 3, order: 4 };
  return all.sort((a, b) => b.late - a.late || order[a.kind] - order[b.kind]);
}

/* ---------- money ---------- */

export interface Ageing {
  buckets: { key: string; label: string; value: number }[];
  total: number;
}

const BUCKETS = [
  { key: "due", label: "Not due" },
  { key: "d30", label: "1–30 days" },
  { key: "d60", label: "31–60 days" },
  { key: "d90", label: "61–90 days" },
  { key: "older", label: "Over 90" },
];

const ageingOf = async (q: SQL): Promise<Ageing> => {
  const today = dubaiToday();
  const [r] = await rows<Record<string, number>>(sql`
    SELECT coalesce(sum(owed) FILTER (WHERE due >= ${today}::date), 0)::float AS due,
      coalesce(sum(owed) FILTER (WHERE ${today}::date - due BETWEEN 1 AND 30), 0)::float AS d30,
      coalesce(sum(owed) FILTER (WHERE ${today}::date - due BETWEEN 31 AND 60), 0)::float AS d60,
      coalesce(sum(owed) FILTER (WHERE ${today}::date - due BETWEEN 61 AND 90), 0)::float AS d90,
      coalesce(sum(owed) FILTER (WHERE ${today}::date - due > 90), 0)::float AS older
    FROM (${q}) x WHERE owed > 0`);
  const buckets = BUCKETS.map((b) => ({ ...b, value: exact(Number(r[b.key])) }));
  return { buckets, total: exact(buckets.reduce((t, b) => t + b.value, 0)) };
};

/** What customers owe, by how late, over the invoices this person may see. */
export const ageingIn = (v: Viewer) => ageingOf(sql`SELECT ${OWED_IN} AS owed, i.due_date AS due FROM invoices i WHERE i.status <> 'cancelled' AND ${invoiceVisible(v, sql`i.id`)}`);
/** What the company owes suppliers, by how late. */
export const ageingOut = () => ageingOf(sql`SELECT ${OWED_OUT} AS owed, b.due_date AS due FROM bills b WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void'`);

/** The bills to pay next, the first due first. */
export async function billsDueSoon(limit = 6): Promise<{ id: number; number: string; supplier: string; due: string; owed: number }[]> {
  const r = await rows<{ id: number; number: string; supplier: string; due: string; owed: number }>(sql`
    SELECT b.id, b.number, coalesce(s.name, b.paid_to, '') AS supplier, b.due_date::text AS due, ${OWED_OUT}::float AS owed
    FROM bills b LEFT JOIN suppliers s ON s.id = b.supplier_id
    WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void' AND ${OWED_OUT} > 0
    ORDER BY b.due_date, b.id LIMIT ${limit}`);
  return r.map((b) => ({ ...b, id: Number(b.id), owed: Number(b.owed) }));
}

/* ---------- store ---------- */

/** Orders still to deliver, the oldest first. */
export async function ordersToDeliver(v: Viewer, limit = 8): Promise<{ id: number; number: string; company: string; day: string; lines: number }[]> {
  const r = await rows<{ id: number; number: string; company: string; day: string; lines: number }>(sql`
    SELECT o.id, o.number, c.name AS company, (o.created_at AT TIME ZONE ${TZ})::date::text AS day,
      (SELECT count(*)::int FROM sales_order_items it WHERE it.order_id = o.id) AS lines
    FROM sales_orders o JOIN companies c ON c.id = o.company_id
    WHERE o.status = 'open' AND ${orderVisible(v, { dealId: sql`o.deal_id`, quoteId: sql`o.quote_id` })}
    ORDER BY o.created_at, o.id LIMIT ${limit}`);
  return r.map((o) => ({ ...o, id: Number(o.id), lines: Number(o.lines) }));
}

/** The latest deliveries, and how many went out today. */
export async function deliveredLately(v: Viewer, limit = 6): Promise<{ today: number; rows: { id: number; number: string; dn: string; company: string; day: string }[] }> {
  const today = dubaiToday();
  const vis = orderVisible(v, { dealId: sql`o.deal_id`, quoteId: sql`o.quote_id` });
  const [list, [n]] = await Promise.all([
    rows<{ id: number; number: string; dn: string; company: string; day: string }>(sql`
      SELECT o.id, o.number, coalesce(o.dn_number, '') AS dn, c.name AS company, o.delivered_on::text AS day
      FROM sales_orders o JOIN companies c ON c.id = o.company_id
      WHERE o.delivered_on IS NOT NULL AND o.status IN ('delivered', 'invoiced') AND ${vis}
      ORDER BY o.delivered_on DESC, o.id DESC LIMIT ${limit}`),
    rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM sales_orders o WHERE o.delivered_on = ${today}::date AND o.status IN ('delivered', 'invoiced') AND ${vis}`),
  ]);
  return { today: Number(n.n), rows: list.map((o) => ({ ...o, id: Number(o.id) })) };
}

/* ---------- people ---------- */

/** Who is in today: punched in now, not in yet, or away (leave, sick…) for the day. */
export async function whoIsIn(): Promise<{ inside: { id: number; name: string }[]; away: { id: number; name: string }[]; off: { id: number; name: string }[] }> {
  const today = dubaiToday();
  const r = await rows<{ id: number; name: string; state: "in" | "out" | "off" | "none" }>(sql`
    SELECT u.id, u.name, CASE
      WHEN EXISTS (SELECT 1 FROM attendance_punches p WHERE p.user_id = u.id AND p.day = ${today}::date AND p.out_at IS NULL) THEN 'in'
      WHEN EXISTS (SELECT 1 FROM attendance_absences a WHERE a.user_id = u.id AND a.day = ${today}::date) THEN 'off'
      WHEN EXISTS (SELECT 1 FROM attendance_punches p WHERE p.user_id = u.id AND p.day = ${today}::date) THEN 'out'
      ELSE 'none' END AS state
    FROM users u WHERE u.is_active ORDER BY u.name`);
  const pick = (s: string) => r.filter((x) => x.state === s).map((x) => ({ id: Number(x.id), name: x.name }));
  return { inside: pick("in"), away: pick("none"), off: pick("off") };
}

/* ---------- latest documents ---------- */

export async function latestQuotes(v: Viewer, limit = 6): Promise<{ id: number; number: string; company: string; day: string; status: string; total: number }[]> {
  const r = await rows<{ id: number; number: string; company: string; day: string; status: string; total: number }>(sql`
    SELECT q.id, q.number, c.name AS company, (q.created_at AT TIME ZONE ${TZ})::date::text AS day, q.status, q.total::float AS total
    FROM quotes q JOIN companies c ON c.id = q.company_id
    WHERE ${quoteVisible(v, { dealId: sql`q.deal_id`, ownerId: sql`q.owner_id`, createdBy: sql`q.created_by` })}
    ORDER BY q.created_at DESC, q.id DESC LIMIT ${limit}`);
  return r.map((q) => ({ ...q, id: Number(q.id), total: Number(q.total) }));
}

/** The latest payments in. Only for whoever sees every record (the owner's company view). */
export async function latestPayments(limit = 6): Promise<{ id: number; number: string; company: string; day: string; method: string; amount: number; voided: boolean }[]> {
  const r = await rows<{ id: number; number: string; company: string; day: string; method: string; amount: number; voided: boolean }>(sql`
    SELECT p.id, p.number, coalesce(c.name, '') AS company, p.paid_on::text AS day, p.method, p.amount::float AS amount, p.voided_at IS NOT NULL AS voided
    FROM payments p LEFT JOIN companies c ON c.id = p.company_id
    ORDER BY p.paid_on DESC, p.id DESC LIMIT ${limit}`);
  return r.map((p) => ({ ...p, id: Number(p.id), amount: Number(p.amount) }));
}
