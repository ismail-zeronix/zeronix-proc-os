import "server-only";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  budgetAllows,
  chunk,
  cleanKeyword,
  costOf,
  DFS_BASE,
  DFS_DEFAULTS,
  difficultyBody,
  gapRows,
  hostOf,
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
  spentIn,
  stillWaiting,
  taskResult,
  volumeBody,
  type DfsGapRow,
  type DfsKind,
  type DfsResponse,
  type DfsSettings,
  ESTIMATE_USD,
} from "./dataforseo-core";
import { listKeywords } from "./keywords";
import { dubaiDay } from "./traffic";

/**
 * DataForSEO calls for Website › SEO (pure parts in dataforseo-core.ts). The login is stored encrypted in site_settings
 * ("dataforseo"). Every call first checks the month's budget and afterwards adds what it really cost, so the monthly
 * cap in Website › Settings holds whatever DataForSEO's prices are. Nothing here runs unless an admin saved a login.
 */

const KEY = "dataforseo";
const K = siteSchema.siteKeywords;
const R = siteSchema.siteKeywordRanks;
const T = siteSchema.siteRankTasks;
/** Ranking checks per run at most, so a large plan cannot empty the budget in one go. */
const MAX_RANK_CHECKS = 200;

/** The live site: a local copy measures zeronixtech.com too, never "localhost". */
export const ourHost = () => {
  const host = hostOf(process.env.SITE_PUBLIC_URL || "");
  return host.includes(".") && !/^[\d.]+$/.test(host) ? host : "zeronixtech.com";
};

export async function getDfs(): Promise<DfsSettings | null> {
  const [row] = await siteDb.select().from(siteSchema.siteSettings).where(eq(siteSchema.siteSettings.key, KEY));
  if (!row) return null;
  const v = row.value as Partial<DfsSettings>;
  return { ...DFS_DEFAULTS, ...v, spend: { ...DFS_DEFAULTS.spend, ...v.spend } };
}

/** Changes only the given fields, so a worker run and a button press at the same moment never undo each other's writes. */
export async function patchDfs(patch: Partial<DfsSettings>, userId: number | null = null) {
  const S = siteSchema.siteSettings;
  await siteDb
    .insert(S)
    .values({ key: KEY, value: { ...DFS_DEFAULTS, ...patch } as unknown as Record<string, unknown>, updatedBy: userId })
    .onConflictDoUpdate({ target: S.key, set: { value: sql`${S.value} || ${JSON.stringify(patch)}::jsonb`, ...(userId ? { updatedBy: userId } : {}), updatedAt: new Date() } });
}

/** Adds what a call really cost to the month (counted in the database: calls may overlap). */
async function spend(month: string, usd: number, lastError: string) {
  const S = siteSchema.siteSettings;
  const before = sql`case when ${S.value}->'spend'->>'month' = ${month}::text then coalesce((${S.value}->'spend'->>'usd')::numeric, 0) else 0 end`;
  await siteDb
    .update(S)
    .set({ value: sql`${S.value} || jsonb_build_object('lastError', ${lastError}::text, 'spend', jsonb_build_object('month', ${month}::text, 'usd', round(${before} + ${Math.max(0, usd)}::numeric, 5)))`, updatedAt: new Date() })
    .where(eq(S.key, KEY));
}

/** Saves the login (a blank password keeps the saved one), the monthly budget and the competitor list. */
export async function saveDfs(input: { login: string; password: string; budgetUsd: number; competitors: string[] }, userId: number): Promise<DfsSettings> {
  const cur = (await getDfs()) ?? DFS_DEFAULTS;
  const password = input.password.trim() ? encryptSecret(input.password.trim()) : cur.password;
  if (!input.login.trim() || !password) throw new Error("Enter the DataForSEO API login and password (dataforseo.com › API Access).");
  const patch = { login: input.login.trim(), password, budgetUsd: input.budgetUsd, competitors: input.competitors, lastError: "" };
  await patchDfs(patch, userId);
  return { ...cur, ...patch };
}

/** One call: budget check, POST (or GET), real cost added to the month. Errors are kept for the settings page. */
export async function call(kind: DfsKind, path: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<DfsResponse> {
  const s = await getDfs();
  if (!s?.login || !s.password) throw new Error("Connect DataForSEO first (Website › Settings).");
  const month = monthOf(dubaiDay());
  if (!budgetAllows(s, month, kind)) throw new Error(`This month's DataForSEO budget is used up (USD ${spentIn(s, month).toFixed(2)} of ${s.budgetUsd.toFixed(2)}). Raise it in Website › Settings.`);
  const auth = Buffer.from(`${s.login}:${decryptSecret(s.password)}`).toString("base64");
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
    if (kind !== "free") await patchDfs({ lastError: (e as Error).message });
    throw e;
  }
  // "no credit" comes back inside the task of an otherwise fine answer
  const task = res.tasks?.[0];
  const problem = res.status_code !== 20000 ? (res.status_message ?? "The request failed") : [40200, 40210].includes(task?.status_code ?? 0) ? new NoCredit().message : "";
  // a free call reports the price of the task it collects, which was counted when the task was ordered
  if (kind !== "free") await spend(month, costOf(res), problem);
  return res;
}

/** Test: the account balance (costs nothing). */
export async function testDfs(): Promise<{ balance: number | null }> {
  const res = await call("free", "/appendix/user_data", undefined);
  if (res.status_code === 20000 && (await getDfs())?.lastError) await patchDfs({ lastError: "" });
  const money = (taskResult(res)[0] as { money?: { balance?: number } } | undefined)?.money;
  return { balance: typeof money?.balance === "number" ? money.balance : null };
}

/**
 * Monthly searches and difficulty (0–100) for every keyword in the plan that has none yet, each in its own country.
 * Google Ads covers every market; DataForSEO Labs difficulty only some (MARKETS[].labs), so the rest get volumes only.
 */
export async function fillVolumes(): Promise<{ updated: number; asked: number }> {
  const rows = await siteDb.select({ id: K.id, keyword: K.keyword, market: K.market, volume: K.volume }).from(K).where(or(isNull(K.volume), isNull(K.difficulty)));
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
      const volumes = parseVolumes(await call("volume", "/keywords_data/google_ads/search_volume/live", volumeBody(part, market)));
      // difficulty is a bonus: a market Labs turns down keeps its volumes
      const difficulty = marketOf(market).labs
        ? await call("difficulty", "/dataforseo_labs/google/bulk_keyword_difficulty/live", difficultyBody(part, market))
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

/** The keywords in the weekly check (isTracked), most important first. */
export async function trackedKeywords() {
  return (await listKeywords())
    .filter(isTracked)
    .sort((a, b) => a.priority - b.priority || (b.volume ?? -1) - (a.volume ?? -1))
    .slice(0, MAX_RANK_CHECKS);
}

/**
 * Orders today's Google check of the tracked keywords, each in its own country, from the standard queue (100 per call).
 * A keyword already checked or ordered today is not paid for twice. Stops cleanly at the month's budget. The worker
 * collects the answers (collectRanks).
 */
export async function orderRanks(): Promise<{ ordered: number; stopped: boolean }> {
  const day = dubaiDay();
  const [waiting, done] = await Promise.all([
    siteDb.select({ id: T.keywordId }).from(T),
    siteDb.select({ id: R.keywordId, top: R.top }).from(R).where(eq(R.checkedOn, day)),
  ]);
  const skip = new Set([...waiting.map((w) => w.id), ...done.filter((d) => !isUnreadable(d.top)).map((d) => d.id)]);
  const todo = (await trackedKeywords()).flatMap((k) => {
    const q = cleanKeyword(k.keyword);
    return q && !skip.has(k.id) ? [{ id: k.id, q, market: k.market }] : [];
  });
  let ordered = 0;
  for (const part of chunk(todo, SERP_BATCH)) {
    const s = await getDfs();
    const room = s ? Math.floor((s.budgetUsd - spentIn(s, monthOf(day))) / ESTIMATE_USD.serp + 1e-6) : 0;
    const now = part.slice(0, Math.max(0, room));
    if (now.length) {
      const ids = postedIds(await call("serp", "/serp/google/organic/task_post", now.map((k) => serpTask(k.q, k.market, String(k.id)))));
      const rows = now.flatMap((k, i) => (ids[i] ? [{ taskId: ids[i], keywordId: k.id, checkedOn: day }] : []));
      if (rows.length) await siteDb.insert(T).values(rows).onConflictDoNothing();
      ordered += rows.length;
    }
    if (now.length < part.length) return { ordered, stopped: true };
  }
  return { ordered, stopped: false };
}

/** Ranking checks ordered and not back yet. */
export async function ranksWaiting(): Promise<number> {
  const [r] = await siteDb.select({ n: sql<number>`count(*)::int` }).from(T);
  return r?.n ?? 0;
}

/** The worker's collection (every minute, free): up to 40 ordered checks, each asked again every 3 minutes until it is ready. */
export async function collectRanks(): Promise<number> {
  const open = await siteDb
    .select()
    .from(T)
    .where(or(isNull(T.triedAt), lt(T.triedAt, new Date(Date.now() - 3 * 60_000))))
    .orderBy(sql`${T.triedAt} nulls first`)
    .limit(40);
  const host = ourHost();
  let saved = 0;
  for (const t of open) {
    const res = await call("free", `/serp/google/organic/task_get/advanced/${t.taskId}`, undefined);
    if (stillWaiting(res) && Date.now() - t.postedAt.getTime() < 3 * 86400_000) {
      await siteDb.update(T).set({ triedAt: new Date() }).where(eq(T.taskId, t.taskId));
      continue;
    }
    try {
      const row = parseSerp(res, host);
      await siteDb
        .insert(R)
        .values({ keywordId: t.keywordId, checkedOn: t.checkedOn, ...row })
        .onConflictDoUpdate({ target: [R.keywordId, R.checkedOn], set: { ...row, createdAt: new Date() } });
      saved++;
    } catch (e) {
      console.error(`[website] ranking check ${t.taskId} gave nothing: ${(e as Error).message}`);
    }
    await siteDb.delete(T).where(eq(T.taskId, t.taskId));
  }
  return saved;
}

/** The worker's weekly run: once a week from Monday 06:00 (UAE), or the first day after that with a budget and credit. */
export async function weeklyRankCheck(): Promise<number> {
  const s = await getDfs();
  const week = mondayOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || s.lastRankWeek === week) return 0;
  // mark the week first: a failing run is not retried every minute (the error shows in Website › Settings)
  await patchDfs({ lastRankWeek: week });
  try {
    return (await orderRanks()).ordered;
  } catch (e) {
    if (e instanceof NoCredit) await patchDfs({ lastRankWeek: s.lastRankWeek }); // tomorrow again
    throw e;
  }
}

/** Searches competitors rank for in the UAE (top 20) that we neither rank for nor plan; saved for the SEO page. */
export async function competitorGap(): Promise<DfsGapRow[]> {
  const s = await getDfs();
  if (!s?.competitors.length) throw new Error("Add competitor domains in Website › Settings › DataForSEO.");
  const host = ourHost();
  const mine = parseRanked(await call("ranked", "/dataforseo_labs/google/ranked_keywords/live", rankedBody(host, 1000)));
  const planned = await siteDb.select({ keyword: sql<string>`lower(${K.keyword})` }).from(K);
  const ours = new Set([...mine.map((m) => m.keyword), ...planned.map((p) => p.keyword)]);
  const byDomain = new Map<string, ReturnType<typeof parseRanked>>();
  for (const d of s.competitors) {
    const fresh = await getDfs();
    if (!fresh || !budgetAllows(fresh, monthOf(dubaiDay()), "ranked")) break;
    byDomain.set(d, parseRanked(await call("ranked", "/dataforseo_labs/google/ranked_keywords/live", rankedBody(d, 500, true))));
  }
  const rows = gapRows(byDomain, ours);
  await patchDfs({ gap: { at: new Date().toISOString(), rows } });
  return rows;
}

/** Adds chosen gap searches to the plan as ideas (cluster "Competitor gap"); ones already planned are skipped. */
export async function addGapIdeas(keywords: string[]): Promise<number> {
  const s = await getDfs();
  const rows = (s?.gap?.rows ?? []).filter((r) => keywords.includes(r.keyword));
  if (!rows.length) return 0;
  const added = await siteDb
    .insert(K)
    .values(
      rows.map((r) => ({
        keyword: r.keyword,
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
export async function rankOverview(market?: string): Promise<{ rows: RankRow[]; share: ReturnType<typeof shareOfTop>; lastDay: string | null; markets: string[] }> {
  const all = (await siteDb
    .select({ keywordId: R.keywordId, keyword: K.keyword, market: K.market, volume: K.volume, checkedOn: R.checkedOn, position: R.position, url: R.url, top: R.top, questions: R.questions, features: R.features, aiOverview: R.aiOverview })
    .from(R)
    .innerJoin(K, eq(K.id, R.keywordId))
    .where(sql`${R.checkedOn} >= (current_date - interval '120 days')`)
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
  return { rows: list, share: shareOfTop(list, ourHost()), lastDay: rows[0]?.checkedOn ?? null, markets };
}
