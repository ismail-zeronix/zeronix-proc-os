import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { costOf, ideasBody, marketName, monthOf, NoCredit, referringBody } from "./dataforseo-core";
import { call, getDfs, hasRoom } from "./dataforseo";
import {
  AI_ENGINES,
  aiBody,
  aiSourceShare,
  buyerSignal,
  intentOf,
  linkGapRows,
  parseAi,
  parseIdeas,
  parseModels,
  parseReferring,
  pickModel,
  STARTER_AI_PROMPTS,
  trendChange,
  type AiEngine,
  type ReferringRow,
} from "./dataforseo-extra";
import { patchProject, type SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * The SEO app's tools that grow leads, on top of dataforseo.ts (pure parts in dataforseo-extra.ts):
 * - Keyword ideas: what people in one country search around our products, with buyer signals and ad prices.
 * - Link prospects: sites that link to competitors and not to us, worked through by the team.
 * - AI answers: whether ChatGPT, Perplexity, Gemini and Claude name us when a buyer asks, checked monthly.
 * Every call goes through dataforseo.ts `call`, so the monthly budget holds.
 */

const I = siteSchema.siteKeywordIdeas;
const K = siteSchema.siteKeywords;
const L = siteSchema.siteLinkProspects;
const P = siteSchema.siteAiPrompts;
const C = siteSchema.siteAiChecks;

// ---------- keyword ideas ----------

/** Google Ads keyword ideas for the seed terms in one country, saved (or refreshed) as ideas. */
export async function findIdeas(p: SeoProject, seeds: string[], market: string, cluster: string): Promise<{ found: number; fresh: number }> {
  if (!seeds.length) throw new Error("Enter at least one seed term, e.g. mikrotik router.");
  // one row per keyword (an upsert cannot touch the same row twice)
  const rows = [...new Map(parseIdeas(await call(p.id, "ideas", "/keywords_data/google_ads/keywords_for_keywords/live", ideasBody(seeds, market))).map((r) => [r.keyword, r])).values()];
  if (!rows.length) return { found: 0, fresh: 0 };
  const name = cluster.trim() || `${seeds[0]} · ${marketName(market)}`;
  const before = await siteDb
    .select({ keyword: I.keyword })
    .from(I)
    .where(and(eq(I.projectId, p.id), eq(I.market, market), inArray(sql`lower(${I.keyword})`, rows.map((r) => r.keyword))));
  const known = new Set(before.map((b) => b.keyword.toLowerCase()));
  const numbers = (r: (typeof rows)[number]) => ({ volume: r.volume, competition: r.competition, competitionIndex: r.competitionIndex, cpcUsd: r.cpcUsd, highBidUsd: r.highBidUsd, trend: r.trend });
  await siteDb.transaction(async (tx) => {
    const fresh = rows.filter((r) => !known.has(r.keyword));
    if (fresh.length) await tx.insert(I).values(fresh.map((r) => ({ projectId: p.id, market, keyword: r.keyword, seed: seeds.join(", ").slice(0, 300), cluster: name.slice(0, 120), ...numbers(r) }))).onConflictDoNothing();
    // known ideas get new numbers; the seed, cluster and status chosen earlier stay
    for (const r of rows.filter((x) => known.has(x.keyword)))
      await tx
        .update(I)
        .set({ ...numbers(r), foundAt: new Date() })
        .where(and(eq(I.projectId, p.id), eq(I.market, market), sql`lower(${I.keyword}) = ${r.keyword}`));
  });
  return { found: rows.length, fresh: rows.length - known.size };
}

export interface IdeaView {
  id: number;
  market: string;
  keyword: string;
  seed: string;
  cluster: string;
  volume: number | null;
  competition: string | null;
  cpcUsd: number | null;
  highBidUsd: number | null;
  trend: number[];
  change: number | null;
  signal: "buyer" | "research" | "";
  status: "new" | "added" | "dismissed";
  foundAt: Date;
}

/**
 * One page of ideas for the Keyword ideas tab, most searched first, and how many there are; `status` "all" includes
 * added and dismissed ones. `buyerOnly` (the buyer-words rule is in code, not SQL) reads up to 3000 and pages those.
 */
export async function listIdeas(p: SeoProject, opts: {
  market?: string;
  status?: "new" | "added" | "dismissed" | "all";
  buyerOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ rows: IdeaView[]; total: number; markets: { market: string; count: number }[] }> {
  const where = and(eq(I.projectId, p.id), opts.market ? eq(I.market, opts.market) : undefined, opts.status && opts.status !== "all" ? eq(I.status, opts.status) : undefined);
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const [rows, markets, [{ total }]] = await Promise.all([
    siteDb
      .select()
      .from(I)
      .where(where)
      .orderBy(desc(I.volume), I.keyword)
      .limit(opts.buyerOnly ? 3000 : limit)
      .offset(opts.buyerOnly ? 0 : offset),
    siteDb
      .select({ market: I.market, count: sql<number>`count(*)::int` })
      .from(I)
      .where(and(eq(I.projectId, p.id), eq(I.status, "new")))
      .groupBy(I.market),
    siteDb
      .select({ total: sql<number>`count(*)::int` })
      .from(I)
      .where(where),
  ]);
  let views: IdeaView[] = rows.map((r) => ({ ...r, change: trendChange(r.trend), signal: buyerSignal(r.keyword) }));
  let count = total;
  if (opts.buyerOnly) {
    views = views.filter((r) => r.signal === "buyer");
    count = views.length;
    views = views.slice(offset, offset + limit);
  }
  return { rows: views, total: count, markets: markets.sort((a, b) => b.count - a.count) };
}

/** Adds ideas to the SEO plan (one keyword per country; ones already planned are linked, not duplicated). */
export async function addIdeas(p: SeoProject, ids: number[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = await siteDb.select().from(I).where(and(eq(I.projectId, p.id), inArray(I.id, ids)));
  let added = 0;
  for (const r of rows) {
    const [made] = await siteDb
      .insert(K)
      .values({
        projectId: p.id,
        keyword: r.keyword,
        market: r.market,
        cluster: r.cluster || "Keyword ideas",
        intent: intentOf(r.keyword),
        priority: buyerSignal(r.keyword) === "buyer" ? 1 : 2,
        volume: r.volume,
        source: "dataforseo",
        status: "idea",
        notes: [`${marketName(r.market)}`, r.cpcUsd ? `CPC $${r.cpcUsd.toFixed(2)}` : "", r.competition ? `ads ${r.competition.toLowerCase()}` : "", `from "${r.seed}"`].filter(Boolean).join(" · ").slice(0, 500),
      })
      .onConflictDoNothing()
      .returning({ id: K.id });
    const keywordId =
      made?.id ??
      (
        await siteDb
          .select({ id: K.id })
          .from(K)
          .where(and(eq(K.projectId, p.id), eq(K.market, r.market), sql`lower(${K.keyword}) = ${r.keyword.toLowerCase()}`))
      )[0]?.id ??
      null;
    if (made) added++;
    await siteDb.update(I).set({ status: "added", keywordId }).where(eq(I.id, r.id));
  }
  return added;
}

export async function setIdeasStatus(p: SeoProject, ids: number[], status: "new" | "dismissed") {
  if (ids.length) await siteDb.update(I).set({ status }).where(and(eq(I.projectId, p.id), inArray(I.id, ids)));
}

// ---------- link prospects ----------

/** At most this many competitors are read per run (one call each, plus one for us). */
const MAX_LINK_COMPETITORS = 8;

/**
 * Reads who links to each of the project's competitors and to us, and saves the sites that link to two or more of them but
 * not to us. Known prospects keep their status and notes; their numbers are refreshed.
 */
export async function findLinkGap(p: SeoProject): Promise<{ prospects: number; competitors: number }> {
  if (!p.competitors.length) throw new Error("Add competitor domains in the project's settings.");
  const host = p.domain;
  const byCompetitor = new Map<string, ReferringRow[]>();
  for (const d of p.competitors.slice(0, MAX_LINK_COMPETITORS)) {
    const body = referringBody(d);
    if (!(await hasRoom("backlinks", body))) break;
    byCompetitor.set(d, parseReferring(await call(p.id, "backlinks", "/backlinks/referring_domains/live", body)));
  }
  if (!byCompetitor.size) throw new Error("The DataForSEO budget for this month or today is used up (SEO › Settings).");
  const ours = parseReferring(await call(p.id, "backlinks", "/backlinks/referring_domains/live", referringBody(host, 1000)));
  const rows = linkGapRows(byCompetitor, ours, host);
  if (rows.length)
    await siteDb
      .insert(L)
      .values(rows.map((r) => ({ projectId: p.id, domain: r.domain, rank: r.rank, spamScore: r.spamScore, competitors: r.competitors })))
      .onConflictDoUpdate({ target: [L.projectId, L.domain], set: { rank: sql`excluded.rank`, spamScore: sql`excluded.spam_score`, competitors: sql`excluded.competitors`, linksToUs: false, updatedAt: new Date() } });
  // a prospect that now links to us is done: mark it listed
  const mine = ours.map((o) => o.domain);
  if (mine.length) await siteDb.update(L).set({ linksToUs: true, status: "listed", updatedAt: new Date() }).where(and(eq(L.projectId, p.id), inArray(L.domain, mine)));
  await patchProject(p.id, { linksAt: new Date() });
  return { prospects: rows.length, competitors: byCompetitor.size };
}

export type LinkStatus = "new" | "contacted" | "listed" | "skipped";

/** One page of link prospects (strongest first), the count per status, and the total for this status. */
export async function listLinkProspects(p: SeoProject, status?: LinkStatus | "all", page: { limit?: number; offset?: number } = {}) {
  const [rows, counts] = await Promise.all([
    siteDb
      .select()
      .from(L)
      .where(and(eq(L.projectId, p.id), status && status !== "all" ? eq(L.status, status) : undefined))
      .orderBy(desc(sql`jsonb_array_length(${L.competitors})`), desc(L.rank))
      .limit(page.limit ?? 50)
      .offset(page.offset ?? 0),
    siteDb.select({ status: L.status, count: sql<number>`count(*)::int` }).from(L).where(eq(L.projectId, p.id)).groupBy(L.status),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c.count])) as Partial<Record<LinkStatus, number>>;
  const total = status && status !== "all" ? (byStatus[status] ?? 0) : counts.reduce((n, c) => n + c.count, 0);
  return { rows, counts: byStatus, total };
}

export async function updateLinkProspect(p: SeoProject, id: number, patch: { status?: LinkStatus; notes?: string }) {
  await siteDb
    .update(L)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(L.projectId, p.id), eq(L.id, id)));
}

// ---------- AI answers ----------

export async function listPrompts(p: SeoProject) {
  return siteDb.select().from(P).where(eq(P.projectId, p.id)).orderBy(P.id);
}

export async function addPrompt(p: SeoProject, prompt: string, market: string) {
  await siteDb.insert(P).values({ projectId: p.id, prompt: prompt.trim().slice(0, 500), market });
}

/** The shop's starter questions (dataforseo-extra.ts) that are not in the list yet; another site writes its own. */
export async function addStarterPrompts(p: SeoProject): Promise<number> {
  if (!p.store) return 0;
  const have = new Set((await listPrompts(p)).map((q) => q.prompt.toLowerCase()));
  const add = STARTER_AI_PROMPTS.filter((q) => !have.has(q.prompt.toLowerCase())).map((q) => ({ projectId: p.id, ...q }));
  if (add.length) await siteDb.insert(P).values(add);
  return add.length;
}

export async function updatePrompt(p: SeoProject, id: number, patch: { active?: boolean; prompt?: string; market?: string }) {
  await siteDb.update(P).set(patch).where(and(eq(P.projectId, p.id), eq(P.id, id)));
}

export async function deletePrompt(p: SeoProject, id: number) {
  await siteDb.delete(P).where(and(eq(P.projectId, p.id), eq(P.id, id)));
}

/** The model each engine is asked with, read once per process from the engine's model list (a free call). */
const g = globalThis as unknown as { __dfsAiModels?: Partial<Record<AiEngine, string>> };
async function modelFor(engine: AiEngine): Promise<string> {
  g.__dfsAiModels ??= {};
  const known = g.__dfsAiModels[engine];
  if (known) return known;
  const offered = await call(null, "free", `/ai_optimization/${engine}/llm_responses/models`, undefined)
    .then(parseModels)
    .catch(() => []);
  const model = pickModel(engine, offered);
  g.__dfsAiModels[engine] = model;
  return model;
}

/**
 * Asks every active question of the project on every engine today and saves the answers (one call each). Stops cleanly at the budget;
 * a question already answered today by an engine is not asked again.
 */
export async function runAiCheck(p: SeoProject): Promise<{ asked: number; mentioned: number; stopped: boolean }> {
  const day = dubaiDay();
  const prompts = (await listPrompts(p)).filter((q) => q.active);
  const done = new Set(
    (
      await siteDb
        .select({ promptId: C.promptId, engine: C.engine })
        .from(C)
        .where(and(eq(C.checkedOn, day), eq(C.error, "")))
    ).map((d) => `${d.promptId}:${d.engine}`),
  );
  let asked = 0;
  let mentioned = 0;
  for (const engine of AI_ENGINES) {
    const model = await modelFor(engine);
    for (const q of prompts) {
      if (done.has(`${q.id}:${engine}`)) continue;
      if (!(await hasRoom("ai"))) return { asked, mentioned, stopped: true };
      let row: Omit<typeof C.$inferInsert, "promptId" | "engine" | "checkedOn">;
      try {
        const res = await call(p.id, "ai", `/ai_optimization/${engine}/llm_responses/live`, aiBody(engine, model, q.prompt));
        const a = parseAi(res, p.brandWords.length ? p.brandWords : p.name, p.domain);
        row = { model: a.model || model, mentioned: a.mentioned, cited: a.cited, answer: a.answer, sources: a.sources, error: "", costUsd: costOf(res) };
        if (a.mentioned) mentioned++;
      } catch (e) {
        // nothing else will work either: stop instead of saving a failed answer per question
        if (e instanceof NoCredit || /budget|login|refused|connect/i.test((e as Error).message)) throw e;
        row = { model, mentioned: false, cited: false, answer: "", sources: [], error: (e as Error).message.slice(0, 300), costUsd: 0 };
      }
      await siteDb
        .insert(C)
        .values({ promptId: q.id, engine, checkedOn: day, ...row })
        .onConflictDoUpdate({ target: [C.promptId, C.engine, C.checkedOn], set: { ...row, createdAt: new Date() } });
      asked++;
    }
  }
  await patchProject(p.id, { lastAiMonth: monthOf(day) });
  return { asked, mentioned, stopped: false };
}

/** The worker's monthly run: the first time it ticks in a new month (UAE, after 06:00), only when DataForSEO is connected and there are questions. */
export async function monthlyAiCheck(p: SeoProject): Promise<number> {
  if (!p.autoChecks || p.archivedAt) return 0;
  const s = await getDfs();
  const month = monthOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || p.lastAiMonth === month) return 0;
  const [any] = await siteDb.select({ id: P.id }).from(P).where(and(eq(P.projectId, p.id), eq(P.active, true))).limit(1);
  if (!any) return 0;
  await patchProject(p.id, { lastAiMonth: month }); // marked first: a failing run is not retried every minute
  try {
    return (await runAiCheck(p)).asked;
  } catch (e) {
    if (e instanceof NoCredit) await patchProject(p.id, { lastAiMonth: p.lastAiMonth }); // tomorrow again
    throw e;
  }
}

export interface AiCheckView {
  engine: AiEngine;
  model: string;
  checkedOn: string;
  mentioned: boolean;
  cited: boolean;
  answer: string;
  sources: { domain: string; url: string; title: string }[];
  error: string;
}

/**
 * The AI answers tab: each question with its latest answer per engine (and whether that engine named us last time
 * too), the share of answers that name us per engine, and the sites the answers rely on most.
 */
export async function aiOverview(project: SeoProject) {
  const prompts = await listPrompts(project);
  const checks = prompts.length
    ? await siteDb
        .select()
        .from(C)
        .where(
          and(
            inArray(
              C.promptId,
              prompts.map((p) => p.id),
            ),
            sql`${C.checkedOn} >= (current_date - interval '400 days')`,
          ),
        )
        .orderBy(desc(C.checkedOn))
    : [];
  const latest = new Map<string, AiCheckView & { previous: boolean | null }>();
  for (const c of checks) {
    const key = `${c.promptId}:${c.engine}`;
    const cur = latest.get(key);
    if (!cur) latest.set(key, { engine: c.engine, model: c.model, checkedOn: c.checkedOn, mentioned: c.mentioned, cited: c.cited, answer: c.answer, sources: c.sources, error: c.error, previous: null });
    else if (cur.previous === null && c.checkedOn !== cur.checkedOn) cur.previous = c.mentioned;
  }
  const answered = [...latest.values()].filter((c) => !c.error);
  const byEngine = AI_ENGINES.map((engine) => {
    const list = answered.filter((c) => c.engine === engine);
    return { engine, answers: list.length, mentioned: list.filter((c) => c.mentioned).length, cited: list.filter((c) => c.cited).length };
  });
  const lastDay = checks[0]?.checkedOn ?? null;
  const spent = checks.filter((c) => c.checkedOn === lastDay).reduce((s, c) => s + c.costUsd, 0);
  return {
    prompts: prompts.map((p) => ({ ...p, checks: Object.fromEntries(AI_ENGINES.map((e) => [e, latest.get(`${p.id}:${e}`) ?? null])) as Record<AiEngine, (AiCheckView & { previous: boolean | null }) | null> })),
    byEngine,
    sources: aiSourceShare(answered, project.domain),
    failed: [...latest.values()].filter((c) => c.error).length,
    lastDay,
    lastRunUsd: Math.round(spent * 100) / 100,
    ourHost: project.domain,
  };
}
