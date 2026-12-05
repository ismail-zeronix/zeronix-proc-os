import "server-only";
import { and, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays } from "@/lib/quotation";
import { needsAttentionSql } from "@/lib/sales-data";
import { REACHED_OUTCOMES, TIMELINE_FILTERS, type TimelineFilter } from "@/lib/sales";

/**
 * CRM › Activity, the admin's view of the sales team (HubSpot-style activity feed): every call, message, note, stage
 * move and field change, with the deal and what was said, plus a line per person. Admins and "All data" users only:
 * the page checks that, so these queries do not filter by visibility.
 */
export interface FeedFilter {
  /** UAE days, inclusive (YYYY-MM-DD). */
  from: string;
  to: string;
  userId?: number;
  show: TimelineFilter;
}

/** The instant a UAE day starts. */
const dayStart = (day: string) => new Date(`${day}T00:00:00+04:00`);

function feedWhere(f: FeedFilter): SQL | undefined {
  const a = schema.activities;
  const types = TIMELINE_FILTERS.find((t) => t.key === f.show)?.types;
  return and(
    gte(a.at, dayStart(f.from)),
    lt(a.at, dayStart(addDays(f.to, 1))),
    f.userId ? eq(a.userId, f.userId) : undefined,
    types ? inArray(a.type, [...types]) : undefined,
  );
}

export interface FeedRow {
  id: number;
  at: Date;
  type: string;
  outcome: string | null;
  body: string;
  userId: number | null;
  userName: string;
  dealId: number | null;
  dealTitle: string;
  dealStage: string;
  companyId: number | null;
  companyName: string;
}

export async function crmFeed(f: FeedFilter, page: { limit: number; offset: number }): Promise<{ rows: FeedRow[]; total: number }> {
  const a = schema.activities;
  const where = feedWhere(f);
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({
        id: a.id,
        at: a.at,
        type: a.type,
        outcome: a.outcome,
        body: a.body,
        userId: a.userId,
        userName: sql<string>`coalesce(${schema.users.name}, '')`,
        dealId: a.dealId,
        dealTitle: sql<string>`coalesce(${schema.deals.title}, '')`,
        dealStage: sql<string>`coalesce(${schema.deals.stage}, '')`,
        companyId: a.companyId,
        companyName: sql<string>`coalesce(${schema.companies.name}, '')`,
      })
      .from(a)
      .leftJoin(schema.users, eq(schema.users.id, a.userId))
      .leftJoin(schema.deals, eq(schema.deals.id, a.dealId))
      .leftJoin(schema.companies, eq(schema.companies.id, a.companyId))
      .where(where)
      .orderBy(desc(a.at), desc(a.id))
      .limit(page.limit)
      .offset(page.offset),
    db.select({ n: sql<number>`count(*)::int` }).from(a).where(where),
  ]);
  return { rows, total: n };
}

/** The deals each person logged something on in a period (newest first), with what they did: for the evening email. */
export async function dealsWorked(from: string, to: string): Promise<Map<number, { dealId: number; title: string; did: string[] }[]>> {
  const a = schema.activities;
  const rows = await db
    .select({
      userId: a.userId,
      dealId: a.dealId,
      title: schema.deals.title,
      did: sql<string[]>`array_agg(DISTINCT ${a.type})`,
      last: sql<string>`max(${a.at})`,
    })
    .from(a)
    .innerJoin(schema.deals, eq(schema.deals.id, a.dealId))
    .where(and(gte(a.at, dayStart(from)), lt(a.at, dayStart(addDays(to, 1))), inArray(a.type, ["call", "whatsapp", "email", "meeting", "note", "stage", "change", "created"])))
    .groupBy(a.userId, a.dealId, schema.deals.title)
    .orderBy(desc(sql`max(${a.at})`));
  const out = new Map<number, { dealId: number; title: string; did: string[] }[]>();
  for (const r of rows) {
    if (!r.userId || !r.dealId) continue;
    const list = out.get(r.userId) ?? [];
    list.push({ dealId: r.dealId, title: r.title, did: r.did });
    out.set(r.userId, list);
  }
  return out;
}

export interface PersonDay {
  userId: number;
  name: string;
  dealsTouched: number;
  calls: number;
  reached: number;
  whatsapp: number;
  emails: number;
  meetings: number;
  notes: number;
  stageMoves: number;
  changes: number;
  won: number;
  wonValue: number;
  /** Open deals of theirs that need attention now (lib/deal-attention.ts). */
  attention: number;
  noStep: number;
}

/** One line per person for the period: what they did (all types, whatever the feed shows) and what needs them now. */
export async function feedPeople(f: Omit<FeedFilter, "show">, quietDays: number): Promise<PersonDay[]> {
  const a = schema.activities;
  const reached = REACHED_OUTCOMES.map((o) => `'${o}'`).join(", ");
  const [done, won, attn] = await Promise.all([
    db
      .select({
        userId: a.userId,
        name: schema.users.name,
        dealsTouched: sql<number>`count(DISTINCT ${a.dealId})::int`,
        calls: sql<number>`count(*) FILTER (WHERE ${a.type} = 'call')::int`,
        reached: sql<number>`count(*) FILTER (WHERE ${a.type} = 'call' AND ${a.outcome} IN (${sql.raw(reached)}))::int`,
        whatsapp: sql<number>`count(*) FILTER (WHERE ${a.type} = 'whatsapp')::int`,
        emails: sql<number>`count(*) FILTER (WHERE ${a.type} = 'email')::int`,
        meetings: sql<number>`count(*) FILTER (WHERE ${a.type} = 'meeting')::int`,
        notes: sql<number>`count(*) FILTER (WHERE ${a.type} = 'note')::int`,
        stageMoves: sql<number>`count(*) FILTER (WHERE ${a.type} = 'stage')::int`,
        changes: sql<number>`count(*) FILTER (WHERE ${a.type} IN ('change', 'owner'))::int`,
      })
      .from(a)
      .innerJoin(schema.users, eq(schema.users.id, a.userId))
      .where(feedWhere({ ...f, show: "all" }))
      .groupBy(a.userId, schema.users.name),
    db
      .select({ userId: schema.deals.ownerId, name: schema.users.name, won: sql<number>`count(*)::int`, wonValue: sql<number>`coalesce(sum(${schema.deals.valueAed}), 0)::float8` })
      .from(schema.deals)
      .innerJoin(schema.users, eq(schema.users.id, schema.deals.ownerId))
      .where(and(eq(schema.deals.stage, "won"), gte(schema.deals.closedAt, dayStart(f.from)), lt(schema.deals.closedAt, dayStart(addDays(f.to, 1))), f.userId ? eq(schema.deals.ownerId, f.userId) : undefined))
      .groupBy(schema.deals.ownerId, schema.users.name),
    db
      .select({
        userId: schema.deals.ownerId,
        name: schema.users.name,
        attention: sql<number>`count(*)::int`,
        noStep: sql<number>`count(*) FILTER (WHERE ${schema.deals.followUpAt} IS NULL OR ${schema.deals.nextStep} = '')::int`,
      })
      .from(schema.deals)
      .innerJoin(schema.users, eq(schema.users.id, schema.deals.ownerId))
      .where(and(needsAttentionSql(quietDays), f.userId ? eq(schema.deals.ownerId, f.userId) : undefined))
      .groupBy(schema.deals.ownerId, schema.users.name),
  ]);
  const people = new Map<number, PersonDay>();
  const get = (id: number, name: string) => {
    let p = people.get(id);
    if (!p) {
      p = { userId: id, name, dealsTouched: 0, calls: 0, reached: 0, whatsapp: 0, emails: 0, meetings: 0, notes: 0, stageMoves: 0, changes: 0, won: 0, wonValue: 0, attention: 0, noStep: 0 };
      people.set(id, p);
    }
    return p;
  };
  for (const d of done) if (d.userId) Object.assign(get(d.userId, d.name), { ...d, userId: d.userId });
  for (const w of attn) if (w.userId) Object.assign(get(w.userId, w.name), { attention: w.attention, noStep: w.noStep });
  for (const w of won) if (w.userId) Object.assign(get(w.userId, w.name), { won: w.won, wonValue: w.wonValue });
  // the busiest first; people with only open problems after them
  return [...people.values()].sort((x, y) => y.dealsTouched - x.dealsTouched || y.attention - x.attention || x.name.localeCompare(y.name));
}
