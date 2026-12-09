import "server-only";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { allowedApps } from "@/lib/apps";
import { companyVisible, dealVisible, type Viewer } from "@/lib/auth/visibility";
import { normName, temperature, type Checks, type StageKey, type Temperature } from "@/lib/sales";

const owner = alias(schema.users, "owner");

export interface DealRow {
  id: number;
  title: string;
  stage: StageKey;
  /** "project" deals also have a project in the Projects app. */
  kind: "product" | "project";
  /** Where the lead came from (lib/sales.ts SOURCES). */
  source: string;
  companyId: number;
  companyName: string;
  contactId: number | null;
  contactName: string;
  ownerId: number | null;
  ownerName: string;
  /** Everyone working on the deal, main owner first. */
  assignees: { id: number; name: string }[];
  valueAed: number | null;
  expectedClose: string | null;
  checks: Checks;
  temp: Temperature;
  stageChangedAt: Date;
  createdAt: Date;
  closedAt: Date | null;
  /** The next step: when (deals.follow_up_at) and what (deals.next_step). Every open deal should have both. */
  followUpAt: Date | null;
  nextStep: string;
  /** Earliest open follow-up task due date for this deal (YYYY-MM-DD). */
  nextDue: string | null;
  lastActivityAt: Date | null;
}

const dealColumns = {
  id: schema.deals.id,
  title: schema.deals.title,
  stage: schema.deals.stage,
  kind: schema.deals.kind,
  source: schema.deals.source,
  companyId: schema.deals.companyId,
  companyName: schema.companies.name,
  contactId: schema.deals.contactId,
  contactName: sql<string>`coalesce(${schema.contacts.name}, '')`,
  ownerId: schema.deals.ownerId,
  ownerName: sql<string>`coalesce(${owner.name}, '')`,
  assignees: sql<{ id: number; name: string }[]>`(SELECT coalesce(json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY a.position, u.name), '[]'::json) FROM deal_assignees a JOIN users u ON u.id = a.user_id WHERE a.deal_id = ${schema.deals.id})`,
  valueAed: schema.deals.valueAed,
  expectedClose: schema.deals.expectedClose,
  checks: schema.deals.checks,
  stageChangedAt: schema.deals.stageChangedAt,
  createdAt: schema.deals.createdAt,
  closedAt: schema.deals.closedAt,
  followUpAt: schema.deals.followUpAt,
  nextStep: schema.deals.nextStep,
  // the earlier of the deal's follow-up day and its first open task
  nextDue: sql<string | null>`(SELECT least(min(t.due_date), (${schema.deals.followUpAt} AT TIME ZONE 'Asia/Dubai')::date)::text FROM tasks t WHERE t.related_type = 'deal' AND t.related_id = ${schema.deals.id} AND t.status = 'open')`,
  lastActivityAt: sql<string | null>`(SELECT max(a.at) FROM activities a WHERE a.deal_id = ${schema.deals.id})`,
};

function dealQuery() {
  return db
    .select(dealColumns)
    .from(schema.deals)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.deals.companyId))
    .leftJoin(schema.contacts, eq(schema.contacts.id, schema.deals.contactId))
    .leftJoin(owner, eq(owner.id, schema.deals.ownerId));
}

function toRow(r: Awaited<ReturnType<typeof dealQuery>>[number]): DealRow {
  return {
    ...r,
    stage: r.stage as StageKey,
    checks: r.checks as Checks,
    temp: temperature(r.checks as Checks),
    lastActivityAt: r.lastActivityAt ? new Date(r.lastActivityAt) : null,
  };
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Deals for the board and list, as far as the viewer may see them. `memberId` limits to the deals one person is assigned to. */
export interface DealFilter {
  /** Only the deals this person is assigned to. */
  memberId?: number;
  kind?: "product" | "project";
  /** Only the deals that need attention (lib/deal-attention.ts): no next step, late, quiet longer than this many days, or missing value / close date. */
  attentionQuietDays?: number;
  /** Only these stages. */
  stages?: StageKey[];
}

/**
 * An open deal that needs someone (the SQL twin of lib/deal-attention.ts attentionOf): no next step, the next step is
 * late, nothing logged for `quietDays`, or Quoted / Negotiation without a value, or Negotiation without a close date.
 */
export function needsAttentionSql(quietDays: number): SQL {
  const d = schema.deals;
  return sql`(${d.stage} NOT IN ('won', 'lost') AND (
    ${d.followUpAt} IS NULL OR ${d.nextStep} = '' OR ${d.followUpAt} < now()
    OR coalesce((SELECT max(a.at) FROM activities a WHERE a.deal_id = ${d.id}), ${d.createdAt}) < now() - make_interval(days => ${quietDays})
    OR (${d.stage} IN ('quoted', 'negotiation') AND coalesce(${d.valueAed}, 0) <= 0)
    OR (${d.stage} = 'negotiation' AND ${d.expectedClose} IS NULL)))`;
}

/** The WHERE for a deal list; it only touches `deals`, so the per-stage totals can use it without the joins. */
function dealWhere(v: Viewer, f: DealFilter): SQL | undefined {
  const where: (SQL | undefined)[] = [dealVisible(v, schema.deals.id)];
  if (f.kind) where.push(eq(schema.deals.kind, f.kind));
  if (f.memberId) {
    where.push(sql`EXISTS (SELECT 1 FROM deal_assignees a WHERE a.deal_id = ${schema.deals.id} AND a.user_id = ${f.memberId})`);
  }
  if (f.stages) where.push(f.stages.length ? inArray(schema.deals.stage, f.stages) : sql`false`);
  if (f.attentionQuietDays !== undefined) where.push(needsAttentionSql(f.attentionQuietDays));
  return and(...where);
}

export async function listDeals(v: Viewer, opts: DealFilter & { q?: string; limit?: number; offset?: number } = {}): Promise<DealRow[]> {
  const where: (SQL | undefined)[] = [dealWhere(v, opts)];
  const q = opts.q?.trim();
  if (q) {
    where.push(
      or(
        ilike(schema.deals.title, like(q)),
        ilike(schema.companies.name, like(q)),
        ilike(schema.contacts.name, like(q)),
        ilike(schema.deals.requirement, like(q)),
      ),
    );
  }
  const rows = await dealQuery()
    .where(and(...where))
    // id breaks ties so paging never shows a deal twice or skips one
    .orderBy(desc(schema.deals.stageChangedAt), desc(schema.deals.id))
    .limit(Math.min(opts.limit ?? 500, 500))
    .offset(opts.offset ?? 0);
  return rows.map(toRow);
}

/** How many deals and how much value per stage, for tab counts and board column headers, without loading the deals. */
export async function dealStageStats(v: Viewer, f: Omit<DealFilter, "stages"> = {}): Promise<Partial<Record<StageKey, { count: number; value: number }>>> {
  const rows = await db
    .select({ stage: schema.deals.stage, count: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${schema.deals.valueAed}), 0)::float8` })
    .from(schema.deals)
    .where(dealWhere(v, f))
    .groupBy(schema.deals.stage);
  return Object.fromEntries(rows.map((r) => [r.stage, { count: r.count, value: r.value }]));
}

/** One deal, or null when it does not exist or the viewer may not see it. */
export const getDeal = cache(getDealUncached);

async function getDealUncached(id: number, v: Viewer) {
  const [row] = await dealQuery().where(and(eq(schema.deals.id, id), dealVisible(v, schema.deals.id)));
  if (!row) return null;
  const [full] = await db
    .select({ requirement: schema.deals.requirement, lostReason: schema.deals.lostReason })
    .from(schema.deals)
    .where(eq(schema.deals.id, id));
  return { ...toRow(row), ...full };
}

export async function dealActivities(dealId: number) {
  return db
    .select({
      id: schema.activities.id,
      type: schema.activities.type,
      body: schema.activities.body,
      outcome: schema.activities.outcome,
      at: schema.activities.at,
      userName: sql<string>`coalesce(${schema.users.name}, '')`,
    })
    .from(schema.activities)
    .leftJoin(schema.users, eq(schema.users.id, schema.activities.userId))
    .where(eq(schema.activities.dealId, dealId))
    .orderBy(desc(schema.activities.at), desc(schema.activities.id))
    .limit(200);
}

export interface CompanyRow {
  id: number;
  name: string;
  industry: string;
  emirate: string;
  website: string;
  phone: string;
  source: string;
  ownerName: string;
  contacts: number;
  openDeals: number;
  createdAt: Date;
}

/** One page of companies (A-Z) and how many match in all. */
export async function listCompanies(v: Viewer, q?: string, page = 1, pageSize = 50): Promise<{ rows: CompanyRow[]; total: number }> {
  const term = q?.trim();
  const mine = dealVisible(v, sql`d.id`);
  const where = and(
    companyVisible(v, schema.companies.id),
    term ? or(ilike(schema.companies.name, like(term)), ilike(schema.companies.website, like(term)), ilike(schema.companies.phone, like(term))) : undefined,
  );
  const rowsQuery = db
    .select({
      id: schema.companies.id,
      name: schema.companies.name,
      industry: schema.companies.industry,
      emirate: schema.companies.emirate,
      website: schema.companies.website,
      phone: schema.companies.phone,
      source: schema.companies.source,
      ownerName: sql<string>`coalesce(${owner.name}, '')`,
      createdAt: schema.companies.createdAt,
      contacts: sql<number>`(SELECT count(*)::int FROM contacts c WHERE c.company_id = ${schema.companies.id})`,
      openDeals: sql<number>`(SELECT count(*)::int FROM deals d WHERE d.company_id = ${schema.companies.id} AND d.stage NOT IN ('won','lost') AND ${mine})`,
    })
    .from(schema.companies)
    .leftJoin(owner, eq(owner.id, schema.companies.ownerId))
    .where(where)
    .orderBy(asc(schema.companies.name), asc(schema.companies.id))
    .limit(pageSize)
    .offset((Math.max(1, page) - 1) * pageSize);
  const [rows, [n]] = await Promise.all([rowsQuery, db.select({ total: sql<number>`count(*)::int` }).from(schema.companies).where(where)]);
  return { rows, total: n?.total ?? 0 };
}

/** One company with its contacts, the deals the viewer may see and their history. Null when hidden from the viewer. */
export const getCompany = cache(getCompanyUncached);

async function getCompanyUncached(id: number, v: Viewer) {
  const [company] = await db
    .select({ c: schema.companies, ownerName: sql<string>`coalesce(${owner.name}, '')` })
    .from(schema.companies)
    .leftJoin(owner, eq(owner.id, schema.companies.ownerId))
    .where(and(eq(schema.companies.id, id), companyVisible(v, schema.companies.id)));
  if (!company) return null;
  const [contacts, deals, activities] = await Promise.all([
    db.select().from(schema.contacts).where(eq(schema.contacts.companyId, id)).orderBy(desc(schema.contacts.isDecisionMaker), asc(schema.contacts.name)),
    dealQuery().where(and(eq(schema.deals.companyId, id), dealVisible(v, schema.deals.id))).orderBy(desc(schema.deals.createdAt)),
    db
      .select({
        id: schema.activities.id,
        type: schema.activities.type,
        body: schema.activities.body,
        at: schema.activities.at,
        dealId: schema.activities.dealId,
        dealTitle: schema.deals.title,
        userName: sql<string>`coalesce(${schema.users.name}, '')`,
      })
      .from(schema.activities)
      .leftJoin(schema.users, eq(schema.users.id, schema.activities.userId))
      .leftJoin(schema.deals, eq(schema.deals.id, schema.activities.dealId))
      // company notes, plus the history of the deals the viewer is on
      .where(
        and(
          eq(schema.activities.companyId, id),
          v.seesAll ? undefined : or(sql`${schema.activities.dealId} IS NULL`, dealVisible(v, schema.activities.dealId)),
        ),
      )
      .orderBy(desc(schema.activities.at))
      .limit(50),
  ]);
  return { ...company.c, ownerName: company.ownerName, contacts, deals: deals.map(toRow), activities };
}

/** One page of contacts (A-Z) and how many match in all. */
export async function listContacts(v: Viewer, q?: string, page = 1, pageSize = 50) {
  const term = q?.trim();
  const where = and(
    companyVisible(v, schema.companies.id),
    term
      ? or(
          ilike(schema.contacts.name, like(term)),
          ilike(schema.contacts.email, like(term)),
          ilike(schema.contacts.phone, like(term)),
          ilike(schema.companies.name, like(term)),
        )
      : undefined,
  );
  const rowsQuery = db
    .select({
      id: schema.contacts.id,
      name: schema.contacts.name,
      jobTitle: schema.contacts.jobTitle,
      email: schema.contacts.email,
      phone: schema.contacts.phone,
      whatsapp: schema.contacts.whatsapp,
      isDecisionMaker: schema.contacts.isDecisionMaker,
      companyId: schema.contacts.companyId,
      companyName: schema.companies.name,
    })
    .from(schema.contacts)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.contacts.companyId))
    .where(where)
    .orderBy(asc(schema.contacts.name), asc(schema.contacts.id))
    .limit(pageSize)
    .offset((Math.max(1, page) - 1) * pageSize);
  const count = db
    .select({ total: sql<number>`count(*)::int` })
    .from(schema.contacts)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.contacts.companyId))
    .where(where);
  const [rows, [n]] = await Promise.all([rowsQuery, count]);
  return { rows, total: n?.total ?? 0 };
}

/** Companies for the "pick a company" box, best matches first. */
/** What the customer pickers show of a company: enough to tell two of the same name apart. */
const pickerFields = {
  id: schema.companies.id,
  name: schema.companies.name,
  emirate: schema.companies.emirate,
  industry: schema.companies.industry,
  address: schema.companies.address,
  trn: schema.companies.trn,
  phone: schema.companies.phone,
  country: schema.companies.country,
};

export async function searchCompanies(v: Viewer, q: string, limit = 8) {
  const term = q.trim();
  if (!term) return [];
  return db
    .select(pickerFields)
    .from(schema.companies)
    .where(and(ilike(schema.companies.name, like(term)), companyVisible(v, schema.companies.id)))
    .orderBy(asc(schema.companies.name))
    .limit(limit);
}

/** The customers last quoted or invoiced (newest first), for the customer picker before anything is typed. */
export async function recentCompanies(v: Viewer, limit = 12) {
  const last = sql<string | null>`greatest(
    (select max(i.created_at) from ${schema.invoices} i where i.company_id = ${schema.companies.id}),
    (select max(q.created_at) from ${schema.quotes} q where q.company_id = ${schema.companies.id})
  )`;
  return db
    .select(pickerFields)
    .from(schema.companies)
    .where(and(sql`${last} is not null`, companyVisible(v, schema.companies.id)))
    .orderBy(desc(last))
    .limit(limit);
}

export async function contactsOfCompany(companyId: number) {
  return db
    .select({ id: schema.contacts.id, name: schema.contacts.name, jobTitle: schema.contacts.jobTitle, email: schema.contacts.email, phone: schema.contacts.phone })
    .from(schema.contacts)
    .where(eq(schema.contacts.companyId, companyId))
    .orderBy(desc(schema.contacts.isDecisionMaker), asc(schema.contacts.name));
}

/** Open follow-up tasks of one deal. */
export async function dealTasks(dealId: number) {
  return db
    .select({
      id: schema.tasks.id,
      title: schema.tasks.title,
      notes: schema.tasks.notes,
      dueDate: schema.tasks.dueDate,
      priority: schema.tasks.priority,
      status: schema.tasks.status,
      assignedTo: schema.tasks.assignedTo,
      createdBy: schema.tasks.createdBy,
      assigneeName: schema.users.name,
      relatedType: schema.tasks.relatedType,
      relatedId: schema.tasks.relatedId,
      relatedTitle: sql<string | null>`null`,
      doneAt: sql<string | null>`to_char(${schema.tasks.doneAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
    })
    .from(schema.tasks)
    .innerJoin(schema.users, eq(schema.users.id, schema.tasks.assignedTo))
    .where(and(eq(schema.tasks.relatedType, "deal"), eq(schema.tasks.relatedId, dealId)))
    .orderBy(asc(schema.tasks.status), sql`${schema.tasks.dueDate} NULLS LAST`);
}

/** Active people who can use the Sales app, so a deal is only ever given to someone who can open it. */
export async function salesUsers() {
  const rows = await db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role, apps: schema.users.apps })
    .from(schema.users)
    .where(eq(schema.users.isActive, true))
    .orderBy(asc(schema.users.name));
  return rows.filter((u) => allowedApps(u).includes("crm")).map((u) => ({ id: u.id, name: u.name }));
}

/** People who can look after a customer: anyone active with CRM or Sales. */
export async function customerOwnerUsers() {
  const rows = await db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role, apps: schema.users.apps })
    .from(schema.users)
    .where(eq(schema.users.isActive, true))
    .orderBy(asc(schema.users.name));
  return rows.filter((u) => allowedApps(u).some((a) => a === "crm" || a === "sales")).map((u) => ({ id: u.id, name: u.name }));
}


export interface StageTotal {
  stage: StageKey;
  count: number;
  value: number;
}

export interface Attention {
  id: number;
  title: string;
  companyName: string;
  reason: string;
}

/**
 * Sales numbers for the home screen. Admins (and "All data" users) see the whole team, everybody else their own deals.
 * Cached per request so the tiles and the widgets share one set of queries.
 */
export const salesPulse = cache(async (userId: number, seesAll: boolean) => {
  const mine = dealVisible({ id: userId, seesAll }, sql`d.id`);
  const week = sql`now() - interval '7 days'`;
  const [totals, byStage, stale] = await Promise.all([
    db.execute<{ new_week: number; open_n: number; open_value: number; won_n: number; won_value: number; quoted_n: number; new_n: number }>(sql`
      SELECT
        count(*) FILTER (WHERE d.created_at >= ${week})::int AS new_week,
        count(*) FILTER (WHERE d.stage NOT IN ('won','lost'))::int AS open_n,
        coalesce(sum(d.value_aed) FILTER (WHERE d.stage NOT IN ('won','lost')), 0)::float AS open_value,
        count(*) FILTER (WHERE d.stage = 'won' AND d.closed_at >= ${week})::int AS won_n,
        coalesce(sum(d.value_aed) FILTER (WHERE d.stage = 'won' AND d.closed_at >= ${week}), 0)::float AS won_value,
        count(*) FILTER (WHERE d.stage = 'quoted')::int AS quoted_n,
        count(*) FILTER (WHERE d.stage = 'new')::int AS new_n
      FROM deals d WHERE ${mine}`),
    db.execute<{ stage: string; n: number; v: number }>(sql`
      SELECT d.stage, count(*)::int AS n, coalesce(sum(d.value_aed), 0)::float AS v
      FROM deals d WHERE d.stage NOT IN ('won','lost') AND ${mine} GROUP BY d.stage`),
    db.execute<{ id: number; title: string; company_name: string; stage: string; idle_days: number }>(sql`
      SELECT d.id, d.title, c.name AS company_name, d.stage,
             floor(extract(epoch FROM (now() - greatest(d.created_at, coalesce((SELECT max(a.at) FROM activities a WHERE a.deal_id = d.id), d.created_at)))) / 86400)::int AS idle_days
      FROM deals d JOIN companies c ON c.id = d.company_id
      WHERE d.stage NOT IN ('won','lost') AND ${mine}
        AND greatest(d.created_at, coalesce((SELECT max(a.at) FROM activities a WHERE a.deal_id = d.id), d.created_at)) < now() - interval '3 days'
      ORDER BY idle_days DESC LIMIT 6`),
  ]);
  const t = totals.rows[0];
  const stages = byStage.rows.map((r) => ({ stage: r.stage as StageKey, count: r.n, value: r.v }));
  const attention: Attention[] = stale.rows.map((r) => ({
    id: r.id,
    title: r.title,
    companyName: r.company_name,
    reason: r.stage === "new" ? `New deal, nobody has contacted them for ${r.idle_days} days` : `No activity for ${r.idle_days} days`,
  }));
  return {
    newThisWeek: t.new_week,
    openCount: t.open_n,
    openValue: t.open_value,
    wonCount: t.won_n,
    wonValue: t.won_value,
    quotedCount: t.quoted_n,
    newCount: t.new_n,
    stages,
    attention,
    scope: seesAll ? "whole team" : "your deals",
  };
});

/** Active people who use Sales: who a quote can be in the name of. */
export async function salesPeople() {
  const rows = await db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role, apps: schema.users.apps })
    .from(schema.users)
    .where(eq(schema.users.isActive, true))
    .orderBy(asc(schema.users.name));
  // Accounts can make quotes too, in their own name
  return rows.filter((u) => allowedApps(u).includes("sales") || allowedApps(u).includes("accounts")).map((u) => ({ id: u.id, name: u.name }));
}

/** A company with the same name (ignoring case and punctuation), to stop the same customer being added twice. */
export async function duplicateCompany(name: string, exceptId?: number) {
  const norm = normName(name);
  if (!norm) return null;
  const [dup] = await db
    .select({ id: schema.companies.id, name: schema.companies.name })
    .from(schema.companies)
    .where(and(eq(schema.companies.nameNorm, norm), exceptId ? ne(schema.companies.id, exceptId) : undefined));
  return dup ?? null;
}
