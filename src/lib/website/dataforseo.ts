import "server-only";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  chunk,
  cleanKeyword,
  costOf,
  DFS_BASE,
  DFS_DEFAULTS,
  difficultyBody,
  gapRows,
  isTracked,
  isUnreadable,
  marketOf,
  mondayOf,
  monthOf,
  NoCredit,
  parseDifficulty,
  parseRanked,
  parseSerp,
  parseVolumes,
  postedIds,
  rankedBody,
  SERP_BATCH,
  serpTask,
  shareOfTop,
  stillWaiting,
  taskResult,
  volumeBody,
  type DfsGapRow,
  type DfsKind,
  type DfsResponse,
  type DfsSettings,
  ESTIMATE_USD,
  OUR_TERMS,
} from "./dataforseo-core";
import { keptAnswer, fingerprint, reserve, settle, spendNow } from "./dfs-guard";
import { estimateOf, refusal } from "./dfs-guard-core";
import { listKeywords } from "./keywords";
import { patchProject, type SeoProject } from "./seo-projects";
import { fitsProject } from "./seo-projects-core";
import { dubaiDay } from "./traffic";

/**
 * DataForSEO calls for the SEO app (pure parts in dataforseo-core.ts). One login for all projects, stored encrypted in
 * site_settings ("dataforseo"). Every call passes the spending guard (dfs-guard.ts: month, day, hour, no paying twice for
 * one question) and afterwards adds what it really cost, so the limits in SEO › Settings hold whatever DataForSEO's prices
 * are, and counts it for its project too. Nothing here runs unless an admin saved a login.
 */

const KEY = "dataforseo";
const K = siteSchema.siteKeywords;
const R = siteSchema.siteKeywordRanks;
const T = siteSchema.siteRankTasks;
const J = siteSchema.siteSeoProjects;
/** Ranking checks per run at most, so a large plan cannot empty the budget in one go. */
const MAX_RANK_CHECKS = 200;

export async function getDfs(): Promise<DfsSettings | null> {
  const [row] = await siteDb.select().from(siteSchema.siteSettings).where(eq(siteSchema.siteSettings.key, KEY));
  if (!row) return null;
  const v = row.value as Partial<DfsSettings>;
  return { login: v.login ?? "", password: v.password ?? "", budgetUsd: v.budgetUsd ?? DFS_DEFAULTS.budgetUsd, dailyUsd: v.dailyUsd ?? DFS_DEFAULTS.dailyUsd, lastError: v.lastError ?? "", spend: { ...DFS_DEFAULTS.spend, ...v.spend } };
}

/** Changes only the given fields, so a worker run and a button press at the same moment never undo each other's writes. */
export async function patchDfs(patch: Partial<DfsSettings>, userId: number | null = null) {
  const S = siteSchema.siteSettings;
  await siteDb
    .insert(S)
    .values({ key: KEY, value: { ...DFS_DEFAULTS, ...patch } as unknown as Record<string, unknown>, updatedBy: userId })
    .onConflictDoUpdate({ target: S.key, set: { value: sql`${S.value} || ${JSON.stringify(patch)}::jsonb`, ...(userId ? { updatedBy: userId } : {}), updatedAt: new Date() } });
}

/** Adds what a call really cost to the month, in all and for its project (counted in the database: calls may overlap). */
async function spend(month: string, usd: number, lastError: string, projectId: number | null) {
  const S = siteSchema.siteSettings;
  const before = sql`case when ${S.value}->'spend'->>'month' = ${month}::text then coalesce((${S.value}->'spend'->>'usd')::numeric, 0) else 0 end`;
  await siteDb
    .update(S)
    .set({ value: sql`${S.value} || jsonb_build_object('lastError', ${lastError}::text, 'spend', jsonb_build_object('month', ${month}::text, 'usd', round(${before} + ${Math.max(0, usd)}::numeric, 5)))`, updatedAt: new Date() })
    .where(eq(S.key, KEY));
  if (projectId && usd > 0)
    await siteDb
      .update(J)
      .set({ spendMonth: month, spendUsd: sql`case when ${J.spendMonth} = ${month}::text then ${J.spendUsd} else 0 end + ${usd}::real` })
      .where(eq(J.id, projectId));
}

/** Saves the login (a blank password keeps the saved one), the monthly budget and the daily limit. */
export async function saveDfs(input: { login: string; password: string; budgetUsd: number; dailyUsd: number }, userId: number): Promise<DfsSettings> {
  const cur = (await getDfs()) ?? DFS_DEFAULTS;
  const password = input.password.trim() ? encryptSecret(input.password.trim()) : cur.password;
  if (!input.login.trim() || !password) throw new Error("Enter the DataForSEO API login and password (dataforseo.com › API Access).");
  const patch = { login: input.login.trim(), password, budgetUsd: input.budgetUsd, dailyUsd: input.dailyUsd, lastError: "" };
  await patchDfs(patch, userId);
  return { ...cur, ...patch };
}

/** Whether the month, the day and the hour have room for one more request like this: loops check it before each one. */
export async function hasRoom(kind: DfsKind, body?: unknown): Promise<boolean> {
  return refusal(await spendNow(), estimateOf(kind, body)) === null;
}

function savedPassword(encrypted: string): string {
  try {
    return decryptSecret(encrypted);
  } catch {
    throw new Error("The saved DataForSEO password cannot be read here. Enter it again in SEO › Settings › DataForSEO.");
  }
}

/**
 * One call: the last answer when it is recent enough, else the guard puts the money aside, POST (or GET), and the real cost
 * is added to the month (and to the project it is for). Errors are kept for the settings page.
 */
export async function call(projectId: number | null, kind: DfsKind, path: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<DfsResponse> {
  const s = await getDfs();
  if (!s?.login || !s.password) throw new Error("Connect DataForSEO first (SEO › Settings).");
  const month = monthOf(dubaiDay());
  const key = fingerprint(path, body);
  const kept = kind === "free" ? null : await keptAnswer(projectId, kind, path, key);
  if (kept) return kept;
  const auth = Buffer.from(`${s.login}:${savedPassword(s.password)}`).toString("base64");
  const estimate = estimateOf(kind, body);
  const held = kind === "free" ? 0 : await reserve(projectId, kind, path, key, estimate);
  let res: DfsResponse;
  try {
    const r = await fetchImpl(`${DFS_BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
    res = (await r.json().catch(() => ({ status_code: r.status, status_message: r.statusText }))) as DfsResponse;
    if (r.status === 401) throw new Error("DataForSEO refused the login. Check the API login and password (not your website password).");
  } catch (e) {
    if (held) {
      // no answer in time: it may have been done and charged all the same, so it counts as paid
      const late = (e as Error).name === "TimeoutError" ? estimate : 0;
      await spend(month, late, (e as Error).message, projectId);
      await settle(held, kind, late, null);
    }
    throw e;
  }
  // "no credit" comes back inside the task of an otherwise fine answer
  const task = res.tasks?.[0];
  const problem = res.status_code !== 20000 ? (res.status_message ?? "The request failed") : [40200, 40210].includes(task?.status_code ?? 0) ? new NoCredit().message : "";
  // a free call reports the price of the task it collects, which was counted when the task was ordered
  if (held) {
    await spend(month, costOf(res), problem, projectId);
    await settle(held, kind, costOf(res), res);
  }
  return res;
}

/** Test: the account balance (costs nothing). */
export async function testDfs(): Promise<{ balance: number | null }> {
  const res = await call(null, "free", "/appendix/user_data", undefined);
  if (res.status_code === 20000 && (await getDfs())?.lastError) await patchDfs({ lastError: "" });
  const money = (taskResult(res)[0] as { money?: { balance?: number } } | undefined)?.money;
  return { balance: typeof money?.balance === "number" ? money.balance : null };
}

/**
 * Monthly searches and difficulty (0–100) for every keyword in the plan that has none yet, each in its own country.
 * Google Ads covers every market; DataForSEO Labs difficulty only some (MARKETS[].labs), so the rest get volumes only.
 */
export async function fillVolumes(p: SeoProject): Promise<{ updated: number; asked: number }> {
  const rows = await siteDb.select({ id: K.id, keyword: K.keyword, market: K.market, volume: K.volume }).from(K).where(and(eq(K.projectId, p.id), or(isNull(K.volume), isNull(K.difficulty))));
  // a keyword that has its volume but no difficulty is only asked again where Labs can answer
  const todo = rows.filter((r) => r.volume === null || marketOf(r.market).labs);
  const byMarket = new Map<string, Map<string, number[]>>();
  for (const r of todo) {
    const c = cleanKeyword(r.keyword);
    if (!c) continue;
    const m = byMarket.get(r.market) ?? new Map<string, number[]>();
    m.set(c, [...(m.get(c) ?? []), r.id]);
    byMarket.set(r.market, m);
  }
  let updated = 0;
  let asked = 0;
  for (const [market, byClean] of byMarket) {
    const words = [...byClean.keys()];
    asked += words.length;
    for (const part of chunk(words, 1000)) {
      const volumes = parseVolumes(await call(p.id, "volume", "/keywords_data/google_ads/search_volume/live", volumeBody(part, market)));
      // difficulty is a bonus: a market Labs turns down keeps its volumes
      const difficulty = marketOf(market).labs
        ? await call(p.id, "difficulty", "/dataforseo_labs/google/bulk_keyword_difficulty/live", difficultyBody(part, market))
            .then(parseDifficulty)
            .catch(() => new Map<string, number>())
        : new Map<string, number>();
      for (const w of part) {
        const volume = volumes.find((v) => v.keyword === w)?.volume ?? 0; // Google Ads leaves out what nobody searches
        const kd = difficulty.get(w) ?? null;
        const ids = byClean.get(w) ?? [];
        await siteDb.update(K).set({ volume, updatedAt: new Date() }).where(and(inArray(K.id, ids), isNull(K.volume)));
        if (kd !== null) await siteDb.update(K).set({ difficulty: kd, updatedAt: new Date() }).where(and(inArray(K.id, ids), isNull(K.difficulty)));
        updated += ids.length;
      }
    }
  }
  return { updated, asked };
}

/** The project's keywords in the weekly check (isTracked), most important first. */
export async function trackedKeywords(p: SeoProject) {
  return (await listKeywords(p))
    .filter(isTracked)
    .sort((a, b) => a.priority - b.priority || (b.volume ?? -1) - (a.volume ?? -1))
    .slice(0, MAX_RANK_CHECKS);
}

/**
 * Orders today's Google check of the project's tracked keywords, each in its own country, from the standard queue (100 per call).
 * A keyword already checked or ordered today is not paid for twice. Stops cleanly at the month's budget. The worker
 * collects the answers (collectRanks).
 */
export async function orderRanks(p: SeoProject): Promise<{ ordered: number; stopped: boolean }> {
  const day = dubaiDay();
  const [waiting, done] = await Promise.all([
    siteDb.select({ id: T.keywordId }).from(T),
    siteDb.select({ id: R.keywordId, top: R.top }).from(R).where(eq(R.checkedOn, day)),
  ]);
  const skip = new Set([...waiting.map((w) => w.id), ...done.filter((d) => !isUnreadable(d.top)).map((d) => d.id)]);
  const todo = (await trackedKeywords(p)).flatMap((k) => {
    const q = cleanKeyword(k.keyword);
    return q && !skip.has(k.id) ? [{ id: k.id, q, market: k.market }] : [];
  });
  let ordered = 0;
  for (const part of chunk(todo, SERP_BATCH)) {
    const s = await spendNow();
    const room = Math.floor(Math.min(s.budgetUsd - s.monthUsd, s.dailyUsd - s.todayUsd) / ESTIMATE_USD.serp + 1e-6);
    const now = part.slice(0, Math.max(0, room));
    if (now.length) {
      const ids = postedIds(await call(p.id, "serp", "/serp/google/organic/task_post", now.map((k) => serpTask(k.q, k.market, String(k.id)))));
      const rows = now.flatMap((k, i) => (ids[i] ? [{ taskId: ids[i], keywordId: k.id, checkedOn: day }] : []));
      if (rows.length) await siteDb.insert(T).values(rows).onConflictDoNothing();
      ordered += rows.length;
    }
    if (now.length < part.length) return { ordered, stopped: true };
  }
  return { ordered, stopped: false };
}

/** Ranking checks ordered and not back yet. */
export async function ranksWaiting(p: SeoProject): Promise<number> {
  const [r] = await siteDb
    .select({ n: sql<number>`count(*)::int` })
    .from(T)
    .innerJoin(K, eq(K.id, T.keywordId))
    .where(eq(K.projectId, p.id));
  return r?.n ?? 0;
}

/** The worker's collection (every minute, free): up to 40 ordered checks of any project, each asked again every 3 minutes until it is ready. */
export async function collectRanks(): Promise<number> {
  const open = await siteDb
    .select({ taskId: T.taskId, keywordId: T.keywordId, checkedOn: T.checkedOn, postedAt: T.postedAt, domain: J.domain, projectId: J.id })
    .from(T)
    .innerJoin(K, eq(K.id, T.keywordId))
    .innerJoin(J, eq(J.id, K.projectId))
    .where(or(isNull(T.triedAt), lt(T.triedAt, new Date(Date.now() - 3 * 60_000))))
    .orderBy(sql`${T.triedAt} nulls first`)
    .limit(40);
  let saved = 0;
  for (const t of open) {
    const res = await call(t.projectId, "free", `/serp/google/organic/task_get/advanced/${t.taskId}`, undefined);
    if (stillWaiting(res) && Date.now() - t.postedAt.getTime() < 3 * 86400_000) {
      await siteDb.update(T).set({ triedAt: new Date() }).where(eq(T.taskId, t.taskId));
      continue;
    }
    try {
      const row = parseSerp(res, t.domain);
      await siteDb
        .insert(R)
        .values({ keywordId: t.keywordId, checkedOn: t.checkedOn, ...row })
        .onConflictDoUpdate({ target: [R.keywordId, R.checkedOn], set: { ...row, createdAt: new Date() } });
      saved++;
    } catch (e) {
      console.error(`[seo] ranking check ${t.taskId} gave nothing: ${(e as Error).message}`);
    }
    await siteDb.delete(T).where(eq(T.taskId, t.taskId));
  }
  return saved;
}

/** The worker's weekly run for one project: once a week from Monday 06:00 (UAE), or the first day after that with a budget and credit. */
export async function weeklyRankCheck(p: SeoProject): Promise<number> {
  if (!p.autoChecks || p.archivedAt) return 0;
  const s = await getDfs();
  const week = mondayOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || p.lastRankWeek === week) return 0;
  // mark the week first: a failing run is not retried every minute (the error shows in SEO › Settings)
  await patchProject(p.id, { lastRankWeek: week });
  try {
    return (await orderRanks(p)).ordered;
  } catch (e) {
    if (e instanceof NoCredit) await patchProject(p.id, { lastRankWeek: p.lastRankWeek }); // tomorrow again
    throw e;
  }
}

/** Searches competitors rank for in the project's country (top 20) that we neither rank for nor plan; saved for the Competitors page. */
export async function competitorGap(p: SeoProject): Promise<DfsGapRow[]> {
  if (!p.competitors.length) throw new Error("Add competitor domains in the project's settings.");
  if (!marketOf(p.market).labs) throw new Error(`DataForSEO has no list of who ranks for what in ${marketOf(p.market).name}. Choose another main country in the project's settings.`);
  const mine = parseRanked(await call(p.id, "ranked", "/dataforseo_labs/google/ranked_keywords/live", rankedBody(p.domain, 1000, [], p.market)));
  const planned = await siteDb
    .select({ keyword: sql<string>`lower(${K.keyword})` })
    .from(K)
    .where(eq(K.projectId, p.id));
  const terms = p.terms.length ? p.terms : p.store ? OUR_TERMS : [];
  const ours = new Set([...mine.map((m) => m.keyword), ...planned.map((p) => p.keyword)]);
  const byDomain = new Map<string, ReturnType<typeof parseRanked>>();
  for (const d of p.competitors) {
    const body = rankedBody(d, 500, terms, p.market);
    if (!(await hasRoom("ranked", body))) break;
    byDomain.set(d, parseRanked(await call(p.id, "ranked", "/dataforseo_labs/google/ranked_keywords/live", body)));
  }
  const rows = gapRows(byDomain, ours, 500, (k) => fitsProject(p, k));
  await patchProject(p.id, { gap: { at: new Date().toISOString(), rows } });
  return rows;
}

/** Adds chosen gap searches to the plan as ideas (cluster "Competitor gap"); ones already planned are skipped. */
export async function addGapIdeas(p: SeoProject, keywords: string[]): Promise<number> {
  const rows = (p.gap?.rows ?? []).filter((r) => keywords.includes(r.keyword));
  if (!rows.length) return 0;
  const added = await siteDb
    .insert(K)
    .values(
      rows.map((r) => ({
        projectId: p.id,
        keyword: r.keyword,
        market: p.market,
        cluster: "Competitor gap",
        intent: "commercial" as const,
        priority: 2,
        volume: r.volume,
        difficulty: r.difficulty ?? null,
        source: "dataforseo" as const,
        status: "idea" as const,
        notes: `Ranked by ${r.competitors.map((c) => `${c.domain} #${c.position}`).join(", ")}`.slice(0, 500),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: K.id });
  return added.length;
}

export interface RankRow {
  keywordId: number;
  keyword: string;
  market: string;
  checkedOn: string;
  position: number | null;
  previous: number | null;
  url: string;
  top: { position: number; domain: string; url: string }[];
  questions: { question: string; domain: string; url: string }[];
  features: string[];
  aiOverview: { cited: boolean; domains: string[] } | null;
  volume: number | null;
}

/**
 * The latest check of every tracked keyword with the one before it, and how often each domain sits in the top ten.
 * `market` narrows it to one country's keywords.
 */
export async function rankOverview(p: SeoProject, market?: string): Promise<{ rows: RankRow[]; share: ReturnType<typeof shareOfTop>; lastDay: string | null; markets: string[] }> {
  const all = (await siteDb
    .select({ keywordId: R.keywordId, keyword: K.keyword, market: K.market, volume: K.volume, checkedOn: R.checkedOn, position: R.position, url: R.url, top: R.top, questions: R.questions, features: R.features, aiOverview: R.aiOverview })
    .from(R)
    .innerJoin(K, eq(K.id, R.keywordId))
    .where(and(eq(K.projectId, p.id), sql`${R.checkedOn} >= (current_date - interval '120 days')`))
    .orderBy(desc(R.checkedOn))).filter((r) => !isUnreadable(r.top));
  const markets = [...new Set(all.map((r) => r.market))].sort();
  const rows = market ? all.filter((r) => r.market === market) : all;
  // newest first: the first row of a keyword is its latest check, the second the one before (null = not in the top 30)
  const latest = new Map<number, RankRow>();
  const hasPrevious = new Set<number>();
  for (const r of rows) {
    const cur = latest.get(r.keywordId);
    if (!cur) latest.set(r.keywordId, { ...r, previous: null });
    else if (!hasPrevious.has(r.keywordId)) {
      cur.previous = r.position;
      hasPrevious.add(r.keywordId);
    }
  }
  const list = [...latest.values()];
  list.sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.keyword.localeCompare(b.keyword));
  return { rows: list, share: shareOfTop(list, p.domain), lastDay: rows[0]?.checkedOn ?? null, markets };
}
