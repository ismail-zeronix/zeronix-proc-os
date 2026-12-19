import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { call, getDfs, hasRoom } from "./dataforseo";
import { chunk, mondayOf, NoCredit, type DfsKind, type DfsResponse } from "./dataforseo-core";
import { linkSummaryBody, parseLinkSummary, type LinkSummary } from "./seo-audit-core";
import { historyBody, linksBody, LOST_LINKS, MAX_LINK_CALLS, parseHistory, parseLinks, SPAM_FROM, uniqueLinks, type LinkFile, type LinkMonth, type LinkRow } from "./seo-links-core";
import { patchProject, type SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * SEO › Backlinks: every link to a project's website (pure parts in seo-links-core.ts). DataForSEO is read once a week
 * or by button; an Ahrefs or Search Console export adds what it has not found. A link is only called lost when
 * DataForSEO says so, or when a read that had every link no longer has it.
 */

const B = siteSchema.siteBacklinks;
const A = siteSchema.siteSeoAudits;

// ---------- reading from DataForSEO ----------

/** One question to DataForSEO, and whether the month's budget has room for another: swapped for samples in the tests. */
export interface Asker {
  ask: (kind: DfsKind, path: string, body: unknown) => Promise<DfsResponse>;
  room: (kind: DfsKind) => Promise<boolean>;
}
export const askDfs = (projectId: number): Asker => ({
  ask: (kind, path, body) => call(projectId, kind, path, body),
  room: (kind) => hasRoom(kind),
});

export interface LinkRead {
  summary: LinkSummary;
  live: LinkRow[];
  lost: LinkRow[];
  history: LinkMonth[];
  /** Every live link was read, so one that is missing is gone. */
  complete: boolean;
  /** It stopped early: no budget, no credit or no answer. */
  stopped: boolean;
}

/** The totals, up to 5,000 links, the newest lost ones and the last 12 months. What was already paid for is kept when a later part fails. */
export async function readLinks(domain: string, today: string, { ask, room }: Asker): Promise<LinkRead> {
  const summary = parseLinkSummary(await ask("backlinks", "/backlinks/summary/live", linkSummaryBody(domain)));
  const live: LinkRow[] = [];
  let read = 0;
  let complete = false;
  let stopped = false;
  let next = "";
  for (let i = 0; i < MAX_LINK_CALLS; i++) {
    if (!(await room("backlinks"))) {
      stopped = true;
      break;
    }
    let page: ReturnType<typeof parseLinks>;
    try {
      page = parseLinks(await ask("backlinks", "/backlinks/backlinks/live", linksBody(domain, "live", undefined, next)), domain);
    } catch (e) {
      if (!live.length) throw e;
      console.error(`[seo] ${domain}: reading links stopped after ${read}:`, (e as Error).message);
      stopped = true;
      break;
    }
    live.push(...page.rows);
    read += page.read;
    // an empty answer while the totals count links is a fault, not a website without links
    complete = read >= page.total && (read > 0 || summary.backlinks === 0);
    if (!page.read || !page.next || read >= page.total) break;
    next = page.next;
  }
  const extra = async <T>(what: string, path: string, body: unknown, parse: (r: DfsResponse) => T, none: T): Promise<T> => {
    if (stopped || !(await room("backlinks"))) {
      stopped = true;
      return none;
    }
    return ask("backlinks", path, body)
      .then(parse)
      .catch((e: Error) => {
        console.error(`[seo] ${domain}: ${what} not read:`, e.message);
        if (e instanceof NoCredit) stopped = true;
        return none;
      });
  };
  const lost = await extra("lost links", "/backlinks/backlinks/live", linksBody(domain, "lost", LOST_LINKS), (r) => parseLinks(r, domain).rows, []);
  const history = await extra("link history", "/backlinks/history/live", historyBody(domain, today), parseHistory, []);
  return { summary, live: uniqueLinks(live), lost: uniqueLinks(lost), history, complete, stopped };
}

const has = (source: string) => sql`${B.sources} ? ${source}`;

/** Saves one read: new links in, known ones updated, missing ones marked lost (only after a complete read). */
export async function saveLinks(p: Pick<SeoProject, "id" | "domain">, r: LinkRead, at = new Date()): Promise<{ links: number; sites: number; fresh: number; lost: number }> {
  const day = dubaiDay(at);
  const live = new Set(r.live.map((x) => x.key));
  const gone = r.lost.filter((x) => !live.has(x.key));
  const values = (x: LinkRow, lostOn: string | null) => ({ projectId: p.id, ...x, lostOn, sources: ["dataforseo" as const], checkedAt: at });
  const out = { fresh: 0, lost: 0 };
  await siteDb.transaction(async (tx) => {
    for (const part of chunk(r.live, 500)) {
      const rows = await tx
        .insert(B)
        .values(part.map((x) => values(x, null)))
        .onConflictDoUpdate({
          target: [B.projectId, B.key],
          set: {
            ...Object.fromEntries((["domainFrom", "urlFrom", "urlTo", "pathTo", "country", "anchor", "type", "dofollow", "rel", "domainRank", "spam", "broken", "lastSeen", "checkedAt"] as const).map((k) => [k, sql.raw(`excluded.${B[k].name}`)])),
            title: sql`coalesce(nullif(excluded.title, ''), ${B.title})`,
            firstSeen: sql`least(${B.firstSeen}, excluded.first_seen)`,
            lostOn: null,
            sources: sql`case when ${has("dataforseo")} then ${B.sources} else ${B.sources} || '["dataforseo"]'::jsonb end`,
          },
        })
        .returning({ fresh: sql<boolean>`xmax = 0` });
      out.fresh += rows.filter((x) => x.fresh).length;
    }
    // DataForSEO's own list of lost links
    for (const part of chunk(gone, 500)) {
      const rows = await tx
        .insert(B)
        .values(part.map((x) => values(x, x.lostOn ?? x.lastSeen ?? day)))
        .onConflictDoUpdate({ target: [B.projectId, B.key], set: { lostOn: sql`excluded.lost_on`, lastSeen: sql`excluded.last_seen`, checkedAt: at }, setWhere: isNull(B.lostOn) })
        .returning({ fresh: sql<boolean>`xmax = 0` });
      out.lost += rows.filter((x) => !x.fresh).length;
    }
    if (r.complete) {
      const rows = await tx
        .update(B)
        .set({ lostOn: day })
        .where(and(eq(B.projectId, p.id), isNull(B.lostOn), sql`${B.checkedAt} < ${at.toISOString()}::timestamptz`))
        .returning({ id: B.id });
      out.lost += rows.length;
    }
    // Search Console names only the linking page: now that the link itself is known, its own row says nothing new
    for (const part of chunk([...new Set(r.live.map((x) => x.fromKey))], 1000)) await tx.delete(B).where(and(eq(B.projectId, p.id), eq(B.urlTo, ""), inArray(B.fromKey, part)));
    await tx.insert(A).values({ projectId: p.id, kind: "links", target: p.domain, status: "done", data: { ...r.summary, ...(r.history.length ? { history: r.history } : {}) }, finishedAt: at, createdAt: at });
  });
  const { links, sites } = await linkTotals(p);
  return { links, sites, ...out };
}

const g = globalThis as unknown as { __seoLinksBusy?: Set<number> };

/** Reads every link to the website now (about USD 0.15). */
export async function refreshLinks(p: SeoProject) {
  const busy = (g.__seoLinksBusy ??= new Set());
  if (busy.has(p.id)) throw new Error("The links are being read already. Give it a minute.");
  busy.add(p.id);
  try {
    const at = new Date();
    const read = await readLinks(p.domain, dubaiDay(at), askDfs(p.id));
    return { ...(await saveLinks(p, read, at)), stopped: read.stopped };
  } finally {
    busy.delete(p.id);
  }
}

/** The worker's weekly read for one project with its checks on, from Monday 06:00 (UAE). */
export async function weeklyLinks(p: SeoProject): Promise<number> {
  if (!p.autoChecks || p.archivedAt) return 0;
  const s = await getDfs();
  const week = mondayOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || p.lastLinkWeek === week) return 0;
  await patchProject(p.id, { lastLinkWeek: week }); // marked first: a failing run is not retried every minute
  try {
    return (await refreshLinks(p)).links;
  } catch (e) {
    if (e instanceof NoCredit) await patchProject(p.id, { lastLinkWeek: p.lastLinkWeek }); // tomorrow again
    throw e;
  }
}

// ---------- a file ----------

/**
 * Adds the links of an Ahrefs or Search Console export. What DataForSEO says about a link stays; the file fills in what
 * it has not found.
 */
export async function importLinks(p: Pick<SeoProject, "id">, file: LinkFile): Promise<{ added: number; updated: number; skipped: number }> {
  let { rows, skipped } = file;
  if (file.source === "gsc") {
    // only the linking page is known: nothing to add when a link from it is listed already
    const known = new Set((await siteDb.select({ k: B.fromKey }).from(B).where(and(eq(B.projectId, p.id), sql`${B.urlTo} <> ''`))).map((x) => x.k));
    const seen = rows.filter((x) => known.has(x.fromKey));
    for (const part of chunk(seen.map((x) => x.fromKey), 1000))
      await siteDb
        .update(B)
        .set({ sources: sql`case when ${has("gsc")} then ${B.sources} else ${B.sources} || '["gsc"]'::jsonb end` })
        .where(and(eq(B.projectId, p.id), inArray(B.fromKey, part)));
    rows = rows.filter((x) => !known.has(x.fromKey));
    skipped += seen.length;
  }
  let added = 0;
  let updated = 0;
  const keep = has("dataforseo");
  await siteDb.transaction(async (tx) => {
    for (const part of chunk(rows, 500)) {
      // Bing knows only the text: it fills that in and leaves the rest
      const mine = (col: "anchor" | "type" | "rel" | "dofollow" | "domainRank" | "lostOn") =>
        file.source === "bing" ? (col === "anchor" ? sql`coalesce(nullif(${B.anchor}, ''), excluded.anchor)` : sql`${B[col]}`) : sql`case when ${keep} then ${B[col]} else ${sql.raw(`excluded.${B[col].name}`)} end`;
      const done = await tx
        .insert(B)
        .values(part.map((x) => ({ projectId: p.id, ...x, sources: [file.source] })))
        .onConflictDoUpdate({
          target: [B.projectId, B.key],
          set: {
            anchor: mine("anchor"),
            type: mine("type"),
            rel: mine("rel"),
            dofollow: mine("dofollow"),
            domainRank: mine("domainRank"),
            lostOn: mine("lostOn"),
            title: sql`coalesce(nullif(${B.title}, ''), excluded.title)`,
            firstSeen: sql`least(${B.firstSeen}, excluded.first_seen)`,
            lastSeen: sql`greatest(${B.lastSeen}, excluded.last_seen)`,
            sources: sql`case when ${has(file.source)} then ${B.sources} else ${B.sources} || ${JSON.stringify([file.source])}::jsonb end`,
          },
        })
        .returning({ fresh: sql<boolean>`xmax = 0` });
      added += done.filter((x) => x.fresh).length;
      updated += done.filter((x) => !x.fresh).length;
      if (file.source !== "gsc") await tx.delete(B).where(and(eq(B.projectId, p.id), eq(B.urlTo, ""), inArray(B.fromKey, part.map((x) => x.fromKey)))); // as in saveLinks
    }
  });
  return { added, updated, skipped };
}

// ---------- the lists ----------

export const LINK_FILTERS = ["dofollow", "nofollow", "spam", "broken"] as const;
export type LinkFilter = (typeof LINK_FILTERS)[number];

export interface LinkQuery {
  q?: string;
  filter?: LinkFilter;
  /** Only links from this site, to this page of ours, or with this text. */
  from?: string;
  to?: string;
  anchor?: string;
  /** "live" unless said otherwise; "new" and "lost" look back 90 days. */
  state?: "live" | "new" | "lost" | "changes";
  newest?: boolean;
}
type Page = { limit?: number; offset?: number };

/** How far back "new" and "lost" look. */
export const CHANGE_DAYS = 90;
const since = () => dubaiDay(new Date(Date.now() - CHANGE_DAYS * 86400_000));
const isNew = () => and(isNull(B.lostOn), sql`${B.firstSeen} >= ${since()}`)!;
const isLost = () => sql`${B.lostOn} >= ${since()}`;
const isSpam = sql`coalesce(${B.spam}, 0) >= ${SPAM_FROM}`;
const anchorText = sql<string>`lower(${B.anchor})`;

function linkWhere(p: Pick<SeoProject, "id">, o: LinkQuery): SQL {
  const like = o.q?.trim() ? `%${o.q.trim().replace(/[\\%_]/g, "\\$&")}%` : "";
  const state = o.state ?? "live";
  return and(
    eq(B.projectId, p.id),
    state === "live" ? isNull(B.lostOn) : state === "new" ? isNew() : state === "lost" ? isLost() : sql`(${isNew()} or ${isLost()})`,
    like ? sql`(${B.urlFrom} ilike ${like} or ${B.pathTo} ilike ${like} or ${B.anchor} ilike ${like} or ${B.title} ilike ${like})` : undefined,
    o.filter === "dofollow" ? eq(B.dofollow, true) : o.filter === "nofollow" ? eq(B.dofollow, false) : o.filter === "spam" ? isSpam : o.filter === "broken" ? eq(B.broken, true) : undefined,
    o.from ? eq(B.domainFrom, o.from) : undefined,
    o.to ? eq(B.pathTo, o.to) : undefined,
    o.anchor !== undefined ? sql`(${anchorText} = ${o.anchor.toLowerCase()} and ${B.urlTo} <> '')` : undefined,
  )!;
}

const count = sql<number>`count(*)::int`;
const strength = sql`${B.domainRank} desc nulls last`;

export type Backlink = typeof B.$inferSelect;

/** One page of links, strongest linking sites first (or the newest, or the latest change). */
export async function listLinks(p: Pick<SeoProject, "id">, o: LinkQuery, page: Page = {}): Promise<{ rows: Backlink[]; total: number }> {
  const where = linkWhere(p, o);
  const order = o.state && o.state !== "live" ? [sql`coalesce(${B.lostOn}, ${B.firstSeen}) desc`, strength] : o.newest ? [sql`${B.firstSeen} desc nulls last`, strength] : [strength, asc(B.domainFrom)];
  const [rows, [{ total }]] = await Promise.all([
    siteDb
      .select()
      .from(B)
      .where(where)
      .orderBy(...order, asc(B.id))
      .limit(page.limit ?? 50)
      .offset(page.offset ?? 0),
    siteDb.select({ total: count }).from(B).where(where),
  ]);
  return { rows, total };
}

export interface LinkingSite {
  domain: string;
  links: number;
  dofollow: number;
  pages: number;
  rank: number | null;
  spam: number | null;
  country: string;
  firstSeen: string | null;
}

/** The sites with a live link to us, strongest first. */
export async function linkingSites(p: Pick<SeoProject, "id">, o: LinkQuery, page: Page = {}): Promise<{ rows: LinkingSite[]; total: number }> {
  const where = linkWhere(p, o);
  const rank = sql<number | null>`max(${B.domainRank})`;
  const firstSeen = sql<string | null>`min(${B.firstSeen})::text`;
  const [rows, [{ total }]] = await Promise.all([
    siteDb
      .select({
        domain: B.domainFrom,
        links: count,
        dofollow: sql<number>`count(*) filter (where ${B.dofollow})::int`,
        pages: sql<number>`count(distinct nullif(${B.pathTo}, ''))::int`,
        rank,
        spam: sql<number | null>`max(${B.spam})`,
        country: sql<string>`max(${B.country})`,
        firstSeen,
      })
      .from(B)
      .where(where)
      .groupBy(B.domainFrom)
      .orderBy(o.newest ? sql`min(${B.firstSeen}) desc nulls last` : sql`max(${B.domainRank}) desc nulls last`, desc(count), asc(B.domainFrom))
      .limit(page.limit ?? 50)
      .offset(page.offset ?? 0),
    siteDb.select({ total: sql<number>`count(distinct ${B.domainFrom})::int` }).from(B).where(where),
  ]);
  return { rows, total };
}

const sites = sql<number>`count(distinct ${B.domainFrom})::int`;

/** The words other sites link with; "" is a link without text (a picture, a redirect). */
export async function linkAnchors(p: Pick<SeoProject, "id">, o: LinkQuery, page: Page = {}) {
  const where = and(linkWhere(p, o), sql`${B.urlTo} <> ''`);
  const [rows, [{ total }]] = await Promise.all([
    siteDb
      .select({ anchor: anchorText, shown: sql<string>`max(${B.anchor})`, links: count, sites, dofollow: sql<number>`count(*) filter (where ${B.dofollow})::int`, spam: sql<number>`count(*) filter (where ${isSpam})::int` })
      .from(B)
      .where(where)
      .groupBy(anchorText)
      .orderBy(desc(sites), desc(count), anchorText)
      .limit(page.limit ?? 50)
      .offset(page.offset ?? 0),
    siteDb.select({ total: sql<number>`count(distinct ${anchorText})::int` }).from(B).where(where),
  ]);
  return { rows, total };
}

/** Our pages other sites link to, most linking sites first. */
export async function linkedPages(p: Pick<SeoProject, "id">, o: LinkQuery, page: Page = {}) {
  const where = and(linkWhere(p, o), sql`${B.pathTo} <> ''`);
  const [rows, [{ total }]] = await Promise.all([
    siteDb
      .select({ path: B.pathTo, links: count, sites, dofollow: sql<number>`count(*) filter (where ${B.dofollow})::int`, broken: sql<boolean>`bool_or(${B.broken})` })
      .from(B)
      .where(where)
      .groupBy(B.pathTo)
      .orderBy(desc(sites), desc(count), asc(B.pathTo))
      .limit(page.limit ?? 50)
      .offset(page.offset ?? 0),
    siteDb.select({ total: sql<number>`count(distinct ${B.pathTo})::int` }).from(B).where(where),
  ]);
  return { rows, total };
}

/** What the saved links add up to; all zeros before the first read or import. */
export async function linkTotals(p: Pick<SeoProject, "id">) {
  const live = isNull(B.lostOn);
  const distinct = (w?: SQL) => sql<number>`count(distinct ${B.domainFrom}) filter (where ${and(live, w)})::int`;
  const n = (w: SQL) => sql<number>`count(*) filter (where ${w})::int`;
  const [t] = await siteDb
    .select({
      links: n(live),
      sites: distinct(),
      dofollow: n(and(live, eq(B.dofollow, true))!),
      dofollowSites: distinct(eq(B.dofollow, true)),
      spam: n(and(live, isSpam)!),
      broken: n(and(live, eq(B.broken, true))!),
      anchors: sql<number>`count(distinct ${anchorText}) filter (where ${and(live, sql`${B.urlTo} <> ''`)})::int`,
      pages: sql<number>`count(distinct ${B.pathTo}) filter (where ${and(live, sql`${B.pathTo} <> ''`)})::int`,
      fresh: n(isNew()),
      lost: n(isLost()),
    })
    .from(B)
    .where(eq(B.projectId, p.id));
  return t;
}

/** The last read of DataForSEO, the one before it, and the links month by month from the last read that had them. */
export async function linkReads(p: Pick<SeoProject, "id">): Promise<{ at: Date; result: LinkSummary; before: LinkSummary | null; history: LinkMonth[] } | null> {
  const rows = await siteDb
    .select({ data: A.data, at: A.createdAt })
    .from(A)
    .where(and(eq(A.projectId, p.id), eq(A.kind, "links"), eq(A.status, "done"), isNotNull(A.finishedAt)))
    .orderBy(desc(A.createdAt))
    .limit(5);
  if (!rows[0]) return null;
  const history = rows.map((r) => r.data.history as LinkMonth[] | undefined).find((h) => h?.length) ?? [];
  return { at: rows[0].at, result: rows[0].data as unknown as LinkSummary, before: (rows[1]?.data as unknown as LinkSummary | undefined) ?? null, history };
}

/** How many sites link to the website, for the overviews: from the saved links, else from an older count. null = never read. */
export async function linkStanding(p: Pick<SeoProject, "id">): Promise<{ sites: number; links: number; at: Date | null; fresh: number; lost: number } | null> {
  const [t, read] = await Promise.all([linkTotals(p), linkReads(p)]);
  if (t.links) return { sites: t.sites, links: t.links, at: read?.at ?? null, fresh: t.fresh, lost: t.lost };
  return read ? { sites: read.result.sites, links: read.result.backlinks, at: read.at, fresh: 0, lost: 0 } : null;
}

/** The websites already linking to us, among the given ones (a looked-up site's links show which we have too). */
export async function linksFrom(p: Pick<SeoProject, "id">, domains: string[]): Promise<Set<string>> {
  if (!domains.length) return new Set();
  const rows = await siteDb
    .selectDistinct({ d: B.domainFrom })
    .from(B)
    .where(and(eq(B.projectId, p.id), isNull(B.lostOn), inArray(B.domainFrom, domains)));
  return new Set(rows.map((r) => r.d));
}
