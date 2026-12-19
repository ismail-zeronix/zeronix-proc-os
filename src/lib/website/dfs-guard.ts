import "server-only";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { monthOf, NoCredit, type DfsKind, type DfsResponse, type DfsSettings } from "./dataforseo-core";
import { KEEP_HOURS, refusal, type SpendNow } from "./dfs-guard-core";
import { dubaiDay } from "./traffic";

/**
 * The DataForSEO spending guard. Every paid request goes through here (dataforseo.ts `call`):
 * - the same question within KEEP_HOURS is answered from the last answer, for nothing;
 * - the money is put aside before the request leaves, one request at a time, so two at the same moment cannot both take
 *   the last of the budget;
 * - the month's budget, the day's limit and the requests per hour each stop it;
 * - every request is written down with what it cost (site_seo_calls), for SEO › Settings › DataForSEO.
 */

const C = siteSchema.siteSeoCalls;
const S = siteSchema.siteSettings;

/** The guard said no. Like an empty account, nothing else will work for now: callers stop, and weekly checks try again tomorrow. */
export class LimitReached extends NoCredit {
  constructor(message: string) {
    super();
    this.message = message;
  }
}

export const fingerprint = (path: string, body: unknown) => createHash("sha256").update(`${path}\n${JSON.stringify(body ?? null)}`).digest("hex").slice(0, 40);

/** A request that never reported back (a restart) keeps its money aside this long. */
const RUNNING_MS = 10 * 60_000;

type Db = Pick<typeof siteDb, "select">;

/** What is spent and promised right now. */
export async function spendNow(db: Db = siteDb): Promise<SpendNow> {
  const day = dubaiDay();
  const recent = new Date(Date.now() - RUNNING_MS);
  // one after the other: inside a transaction there is one connection
  const [set] = await db.select({ v: S.value }).from(S).where(eq(S.key, "dataforseo"));
  const [now] = await db
    .select({
      today: sql<number>`coalesce(sum(case when ${C.status} = 'running' then ${C.estimateUsd} else ${C.costUsd} end) filter (where ${C.day} = ${day}), 0)::float8`,
      running: sql<number>`coalesce(sum(${C.estimateUsd}) filter (where ${C.status} = 'running' and ${C.createdAt} > ${recent.toISOString()}::timestamptz), 0)::float8`,
      hour: sql<number>`(count(*) filter (where ${C.status} <> 'reused' and ${C.createdAt} > now() - interval '1 hour'))::int`,
    })
    .from(C)
    .where(gte(C.createdAt, new Date(Date.now() - 2 * 86400_000)));
  const s = (set?.v ?? {}) as Partial<DfsSettings>;
  const spent = s.spend?.month === monthOf(day) ? s.spend.usd : 0;
  return { budgetUsd: s.budgetUsd ?? 0, dailyUsd: s.dailyUsd ?? DAILY_DEFAULT, monthUsd: spent + now.running, todayUsd: now.today, hourCalls: now.hour };
}
/** Until somebody sets one: enough for a full round of every automatic check of two websites. */
export const DAILY_DEFAULT = 2;

/** The answer to the same question, when it is recent enough to use again; noted as reused. */
export async function keptAnswer(projectId: number | null, kind: DfsKind, path: string, key: string): Promise<DfsResponse | null> {
  const hours = KEEP_HOURS[kind];
  if (!hours) return null;
  const [r] = await siteDb
    .select({ answer: C.answer, cost: C.costUsd })
    .from(C)
    .where(and(eq(C.key, key), eq(C.status, "done"), sql`${C.answer} <> ''`, gte(C.createdAt, new Date(Date.now() - hours * 3600_000))))
    .orderBy(desc(C.createdAt))
    .limit(1);
  if (!r) return null;
  const res = JSON.parse(gunzipSync(Buffer.from(r.answer, "base64")).toString("utf8")) as DfsResponse;
  await siteDb.insert(C).values({ projectId, kind, path, key, day: dubaiDay(), status: "reused", estimateUsd: r.cost });
  return { ...res, cost: 0, tasks: res.tasks?.map((t) => ({ ...t, cost: 0 })) };
}

/** Puts the money for one request aside, or throws LimitReached. */
export async function reserve(projectId: number | null, kind: DfsKind, path: string, key: string, estimate: number): Promise<number> {
  return siteDb.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('dataforseo-guard'))`);
    const no = refusal(await spendNow(tx), estimate);
    if (no) throw new LimitReached(no);
    const [r] = await tx.insert(C).values({ projectId, kind, path, key, day: dubaiDay(), status: "running", estimateUsd: estimate }).returning({ id: C.id });
    return r.id;
  });
}

/** Writes down what a request cost, and keeps a good answer that may be used again. */
export async function settle(id: number, kind: DfsKind, costUsd: number, res: DfsResponse | null): Promise<void> {
  const good = res?.status_code === 20000 && Boolean(res.tasks?.length) && res.tasks!.every((t) => t.status_code === 20000);
  const answer = good && KEEP_HOURS[kind] ? gzipSync(JSON.stringify(res)).toString("base64") : "";
  await siteDb.update(C).set({ status: good || costUsd > 0 ? "done" : "failed", costUsd, answer }).where(eq(C.id, id));
}

/** Once a day: answers too old to use again go, and so does the list after 13 months. */
export async function pruneCalls(): Promise<void> {
  const longest = Math.max(...Object.values(KEEP_HOURS));
  await siteDb.update(C).set({ answer: "" }).where(and(lt(C.createdAt, new Date(Date.now() - longest * 3600_000)), sql`${C.answer} <> ''`));
  await siteDb.delete(C).where(lt(C.createdAt, new Date(Date.now() - 396 * 86400_000)));
}

/** This month by kind, dearest first: requests, what they cost, and what using answers again saved. */
export async function spendByKind(): Promise<{ kind: DfsKind; calls: number; usd: number; reused: number; saved: number }[]> {
  return siteDb
    .select({
      kind: sql<DfsKind>`${C.kind}`,
      calls: sql<number>`(count(*) filter (where ${C.status} <> 'reused'))::int`,
      usd: sql<number>`coalesce(sum(${C.costUsd}), 0)::float8`,
      reused: sql<number>`(count(*) filter (where ${C.status} = 'reused'))::int`,
      saved: sql<number>`coalesce(sum(${C.estimateUsd}) filter (where ${C.status} = 'reused'), 0)::float8`,
    })
    .from(C)
    .where(gte(C.day, `${monthOf(dubaiDay())}-01`))
    .groupBy(C.kind)
    .orderBy(desc(sql`3`), desc(sql`2`));
}
