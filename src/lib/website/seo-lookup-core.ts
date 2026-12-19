import { hostOf, isGoto, marketOf, resultHost, taskResult, where, type DfsResponse } from "./dataforseo-core";
import type { IdeaRow } from "./dataforseo-extra";

/**
 * SEO › Look up a site and Keyword research, the parts with no database (tests/seo-lookup.test.ts): what is asked from
 * DataForSEO and how its answers are read.
 * Docs: docs.dataforseo.com/v3 (dataforseo_labs/google/domain_rank_overview, ranked_keywords, relevant_pages,
 * keyword_suggestions and related_keywords, all /live, and serp/google/organic/live/advanced).
 */

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);

/** A saved answer is used again for this long before the same question is paid for again. */
export const LOOKUP_DAYS = 7;
export const isFresh = (at: Date, now = Date.now()) => now - at.getTime() < LOOKUP_DAYS * 86400_000;

// ---------- one keyword ----------

export interface KeywordInfo {
  keyword: string;
  /** Searches a month. */
  volume: number | null;
  /** How hard page one is, 0-100. */
  difficulty: number | null;
  cpcUsd: number | null;
  /** How many advertisers bid on it, 0-100. */
  competition: number | null;
  /** What the searcher wants: informational, commercial, transactional, navigational; "" = not known. */
  intent: string;
  /** How many sites link to the average page on page one. */
  linksNeeded: number | null;
  /** The last 12 months, oldest first. */
  trend: { month: string; volume: number }[];
}

/** A keyword as every Labs answer describes it. */
export function keywordInfo(v: unknown): KeywordInfo | null {
  const x = rec(v);
  const keyword = str(x.keyword).toLowerCase().trim();
  if (!keyword) return null;
  const info = rec(x.keyword_info);
  const competition = num(info.competition);
  const links = num(rec(x.avg_backlinks_info).referring_main_domains);
  return {
    keyword,
    volume: num(info.search_volume),
    difficulty: num(rec(x.keyword_properties).keyword_difficulty),
    cpcUsd: num(info.cpc),
    competition: competition === null ? null : Math.round(competition * 100),
    intent: str(rec(x.search_intent_info).main_intent),
    linksNeeded: links === null ? null : Math.round(links),
    trend: list(info.monthly_searches)
      .map((m) => ({ month: `${num(m.year) ?? 0}-${String(num(m.month) ?? 0).padStart(2, "0")}`, volume: num(m.search_volume) ?? 0 }))
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12),
  };
}

/** A Google Ads idea in the same shape: the countries Labs does not cover have no difficulty or intent. */
export const fromIdea = (r: IdeaRow, month: string): KeywordInfo => ({
  keyword: r.keyword,
  volume: r.volume,
  difficulty: null,
  cpcUsd: r.cpcUsd,
  competition: r.competitionIndex,
  intent: "",
  linksNeeded: null,
  trend: r.trend.map((volume, i) => ({ month: monthBefore(month, r.trend.length - i), volume })),
});
function monthBefore(month: string, n: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
}

const easeOf = (d: number) => (d < 30 ? "Easy" : d < 60 ? "Medium" : "Hard");
/** "Easy" under 30, "Medium" under 60, else "Hard"; "" when not known. */
export const ease = (difficulty: number | null) => (difficulty === null ? "" : easeOf(difficulty));

const QUESTION = /^(how|what|why|which|where|when|who|can|is|are|does|do|should|will)\b|\b(vs|versus|difference|meaning)\b/;
/** A search written as a question, or comparing things: subjects for guides. */
export const isQuestion = (keyword: string) => QUESTION.test(keyword.toLowerCase());

/** The SEO plan's intent from DataForSEO's, when it has one. */
export const planIntent = (intent: string) => (["commercial", "transactional", "informational", "navigational"] as const).find((i) => i === intent) ?? null;

// ---------- another website ----------

export const KEYWORDS_PER_SITE = 200;
export const PAGES_PER_SITE = 50;
export const LINKS_PER_SITE = 100;

export const overviewBody = (domain: string, market: string) => [{ target: domain, ...where(market) }];
/** The searches that bring it the most visits first. */
export const siteKeywordsBody = (domain: string, market: string) => [{ target: domain, ...where(market), item_types: ["organic"], limit: KEYWORDS_PER_SITE, order_by: ["ranked_serp_element.serp_item.etv,desc"] }];
export const sitePagesBody = (domain: string, market: string) => [{ target: domain, ...where(market), item_types: ["organic"], limit: PAGES_PER_SITE, order_by: ["metrics.organic.etv,desc"] }];

export interface SiteNumbers {
  /** Visits a month from Google, estimated from its positions. */
  visits: number;
  /** What those visits would cost as ads, USD a month. */
  worthUsd: number;
  keywords: number;
  top3: number;
  top10: number;
  /** Against the check before: searches won, up, down and lost. */
  fresh: number;
  up: number;
  down: number;
  lost: number;
}
export interface SiteKeyword extends KeywordInfo {
  position: number;
  url: string;
  visits: number;
}
export interface SitePage {
  url: string;
  visits: number;
  keywords: number;
  top10: number;
}
export interface SiteLookup {
  numbers: SiteNumbers;
  keywords: SiteKeyword[];
  pages: SitePage[];
}

const top10Of = (m: Record<string, unknown>) => (num(m.pos_1) ?? 0) + (num(m.pos_2_3) ?? 0) + (num(m.pos_4_10) ?? 0);

/** domain_rank_overview/live; a website without a ranking search is all zeros. */
export function parseOverview(res: DfsResponse): SiteNumbers {
  const m = rec(rec(list(rec(taskResult(res)[0]).items)[0]?.metrics).organic);
  return {
    visits: Math.round(num(m.etv) ?? 0),
    worthUsd: Math.round(num(m.estimated_paid_traffic_cost) ?? 0),
    keywords: num(m.count) ?? 0,
    top3: (num(m.pos_1) ?? 0) + (num(m.pos_2_3) ?? 0),
    top10: top10Of(m),
    fresh: num(m.is_new) ?? 0,
    up: num(m.is_up) ?? 0,
    down: num(m.is_down) ?? 0,
    lost: num(m.is_lost) ?? 0,
  };
}

/** ranked_keywords/live: what it ranks for, each search once with its best position. */
export function parseSiteKeywords(res: DfsResponse): SiteKeyword[] {
  const out = new Map<string, SiteKeyword>();
  for (const it of list(rec(taskResult(res)[0]).items)) {
    const info = keywordInfo(it.keyword_data);
    const serp = rec(rec(it.ranked_serp_element).serp_item);
    const position = num(serp.rank_group);
    if (!info || position === null) continue;
    const had = out.get(info.keyword);
    if (!had || position < had.position) out.set(info.keyword, { ...info, position, url: str(serp.url), visits: Math.round(num(serp.etv) ?? 0) });
  }
  return [...out.values()];
}

/** relevant_pages/live: its pages with the most visits from Google. */
export function parseSitePages(res: DfsResponse): SitePage[] {
  return list(rec(taskResult(res)[0]).items).flatMap((it) => {
    const url = str(it.page_address);
    const m = rec(rec(it.metrics).organic);
    return url ? [{ url, visits: Math.round(num(m.etv) ?? 0), keywords: num(m.count) ?? 0, top10: top10Of(m) }] : [];
  });
}

// ---------- a keyword ----------

export const MATCHING_LIMIT = 300;
export const RELATED_LIMIT = 150;
/** Longer searches with the same words. */
export const matchingBody = (keyword: string, market: string) => [{ keyword, ...where(market), include_seed_keyword: true, limit: MATCHING_LIMIT, order_by: ["keyword_info.search_volume,desc"] }];
/** What people search next, from Google's "related searches", three steps out. */
export const relatedBody = (keyword: string, market: string) => [{ keyword, ...where(market), depth: 3, limit: RELATED_LIMIT, order_by: ["keyword_data.keyword_info.search_volume,desc"] }];
/** Google's page one now. */
export const resultsBody = (keyword: string, market: string) => [{ keyword, ...where(market), depth: 10, device: "desktop", resolve_goto_urls: true }];

export interface SearchResult {
  position: number;
  domain: string;
  url: string;
  title: string;
}
export interface KeywordLookup {
  /** Its own numbers; null when nobody searches it there. */
  seed: KeywordInfo | null;
  matching: KeywordInfo[];
  related: KeywordInfo[];
  results: SearchResult[];
  /** "People also ask", with the site that answers. */
  asked: { question: string; domain: string; url: string }[];
  /** What else the results page shows: ai_overview, local_pack, shopping… */
  features: string[];
}

const byVolume = (a: KeywordInfo, b: KeywordInfo) => (b.volume ?? -1) - (a.volume ?? -1) || a.keyword.localeCompare(b.keyword);
const once = (rows: (KeywordInfo | null)[]) => [...new Map(rows.flatMap((r) => (r ? [[r.keyword, r] as const] : []))).values()].sort(byVolume);

/** keyword_suggestions/live. */
export function parseMatching(res: DfsResponse, keyword: string): { seed: KeywordInfo | null; rows: KeywordInfo[] } {
  const r = rec(taskResult(res)[0]);
  const all = once(list(r.items).map(keywordInfo));
  const seed = keywordInfo(r.seed_keyword_data) ?? all.find((x) => x.keyword === keyword) ?? null;
  return { seed, rows: all.filter((x) => x.keyword !== keyword) };
}

/** related_keywords/live: each keyword sits one level deeper. */
export function parseRelated(res: DfsResponse, keyword: string): { seed: KeywordInfo | null; rows: KeywordInfo[] } {
  const all = once(list(rec(taskResult(res)[0]).items).map((x) => keywordInfo(x.keyword_data)));
  return { seed: all.find((x) => x.keyword === keyword) ?? null, rows: all.filter((x) => x.keyword !== keyword) };
}

/** organic/live/advanced: page one with titles, the questions and what else is on the page. */
export function parseResults(res: DfsResponse): Pick<KeywordLookup, "results" | "asked" | "features"> {
  const all = list(rec(taskResult(res)[0]).items);
  const link = (v: unknown) => (isGoto(str(v)) ? "" : str(v));
  return {
    results: all
      .filter((i) => i.type === "organic")
      .map((i) => ({ position: num(i.rank_group) ?? 0, domain: resultHost(i), url: link(i.url), title: str(i.title).slice(0, 200) }))
      .filter((r) => r.position > 0)
      .slice(0, 10),
    asked: all
      .filter((i) => i.type === "people_also_ask")
      .flatMap((i) => list(i.items))
      .flatMap((q) => {
        const a = list(q.expanded_element)[0] ?? {};
        const url = link(a.url);
        return str(q.title) ? [{ question: str(q.title).slice(0, 300), domain: url ? hostOf(str(a.domain) || url) : "", url }] : [];
      }),
    features: [...new Set(all.map((i) => str(i.type)))].filter((t) => t && t !== "organic"),
  };
}

/** What a lookup costs about, USD, for the button. */
export const COST = { site: 0.07, links: 0.08, keyword: (market: string) => (marketOf(market).labs ? 0.08 : 0.1) };
