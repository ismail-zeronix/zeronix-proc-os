import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { linkReads } from "./backlinks";
import { trackedKeywords } from "./dataforseo";
import { chunk, marketOf, rankedBody, referringBody, ESTIMATE_USD } from "./dataforseo-core";
import { AI_ENGINES } from "./dataforseo-extra";
import { listPrompts } from "./dataforseo-tools";
import { spendNow } from "./dfs-guard";
import { AGAIN_DAYS, agoLabel, ASK_FROM_USD, estimateOf, refusal, type JobPrice, type PaidJob } from "./dfs-guard-core";
import type { SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/** What a bulk button of the SEO app is about to cost, and when it last ran: shown before anything is paid. */

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

async function lastAudit(p: SeoProject, kind: "crawl" | "speed"): Promise<Date | null> {
  const A = siteSchema.siteSeoAudits;
  const [r] = await siteDb.select({ at: sql<string | null>`max(${A.createdAt})` }).from(A).where(and(eq(A.projectId, p.id), eq(A.kind, kind), inArray(A.status, ["running", "done"])));
  return r?.at ? new Date(r.at) : null;
}

/** USD at most, in words, and when it was last done. */
async function jobOf(p: SeoProject, job: PaidJob): Promise<{ usd: number; detail: string; last: Date | null }> {
  if (job === "links") {
    const read = await linkReads(p);
    const rows = Math.min(5000, Math.max(300, read?.result.backlinks ?? 1000));
    return { usd: 0.1 + Math.ceil(rows / 1000) * 0.021 + rows * 0.00003, detail: `every link to ${p.domain}`, last: read?.at ?? null };
  }
  if (job === "gap") return { usd: estimateOf("ranked", rankedBody(p.domain, 1000, [], p.market)) + p.competitors.length * estimateOf("ranked", rankedBody("x", 500, [], p.market)), detail: `what ${count(p.competitors.length, "competitor")} and we rank for`, last: p.gap ? new Date(p.gap.at) : null };
  if (job === "linkgap") {
    const n = Math.min(8, p.competitors.length);
    return { usd: n * estimateOf("backlinks", referringBody("x")) + estimateOf("backlinks", referringBody("x", 1000)), detail: `who links to ${count(n, "competitor")} and to us`, last: p.linksAt };
  }
  if (job === "ranks") {
    const R = siteSchema.siteKeywordRanks;
    const ids = (await trackedKeywords(p)).map((k) => k.id);
    const [r] = ids.length ? await siteDb.select({ day: sql<string | null>`max(${R.checkedOn})::text` }).from(R).where(inArray(R.keywordId, ids)) : [];
    return { usd: ids.length * ESTIMATE_USD.serp, detail: `Google positions of ${count(ids.length, "keyword")}`, last: r?.day ? new Date(`${r.day}T08:00:00Z`) : null };
  }
  if (job === "volumes") {
    const K = siteSchema.siteKeywords;
    const rows = await siteDb.select({ market: K.market, n: sql<number>`count(*)::int`, none: sql<number>`(count(*) filter (where ${K.volume} is null))::int` }).from(K).where(and(eq(K.projectId, p.id), or(isNull(K.volume), isNull(K.difficulty)))).groupBy(K.market);
    const asked = rows.map((r) => ({ ...r, n: marketOf(r.market).labs ? r.n : r.none })).filter((r) => r.n > 0);
    const usd = asked.reduce((s, r) => s + Math.ceil(r.n / 1000) * ESTIMATE_USD.volume + (marketOf(r.market).labs ? chunk(Array.from({ length: r.n }), 1000).length * 0.01 + r.n * 0.0001 : 0), 0);
    return { usd, detail: `searches and difficulty of ${count(asked.reduce((s, r) => s + r.n, 0), "keyword")} in ${count(asked.length, "country", "countries")}`, last: null };
  }
  if (job === "ai") {
    const C = siteSchema.siteAiChecks;
    const prompts = (await listPrompts(p)).filter((q) => q.active);
    const ids = prompts.map((q) => q.id);
    const [r] = ids.length ? await siteDb.select({ day: sql<string | null>`max(${C.checkedOn})::text`, usd: sql<number | null>`(avg(${C.costUsd}) filter (where ${C.costUsd} > 0))::float8` }).from(C).where(and(inArray(C.promptId, ids), eq(C.error, ""))) : [];
    const n = prompts.length * AI_ENGINES.length;
    return { usd: n * (r?.usd ?? 0.03), detail: `${count(prompts.length, "question")} to ${AI_ENGINES.length} AI assistants (${count(n, "answer")})`, last: r?.day ? new Date(`${r.day}T08:00:00Z`) : null };
  }
  if (job === "crawl") return { usd: ESTIMATE_USD.crawl, detail: `every page of ${p.domain}`, last: await lastAudit(p, "crawl") };
  return { usd: ESTIMATE_USD.speed * 6, detail: "a phone speed test of 6 pages", last: await lastAudit(p, "speed") };
}

/** The price of a bulk job. Throws when the limits would stop it anyway. */
export async function priceOf(p: SeoProject, job: PaidJob): Promise<JobPrice> {
  const [{ usd, detail, last }, s] = await Promise.all([jobOf(p, job), spendNow()]);
  const no = refusal(s, usd);
  if (no) throw new Error(no);
  const days = last ? Math.round((Date.parse(dubaiDay()) - Date.parse(dubaiDay(last))) / 86400_000) : null;
  const again = days !== null && days < AGAIN_DAYS[job] ? agoLabel(days) : null;
  return { usd, detail, again, todayUsd: s.todayUsd, dailyUsd: s.dailyUsd, monthUsd: s.monthUsd, budgetUsd: s.budgetUsd, ask: usd >= ASK_FROM_USD || again !== null };
}
