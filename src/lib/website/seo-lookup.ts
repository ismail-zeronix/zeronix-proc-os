import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { askDfs, type Asker } from "./backlinks";
import { costOf, ideasBody, marketName, marketOf, referringBody, type DfsResponse } from "./dataforseo-core";
import { buyerSignal, intentOf, parseIdeas, parseReferring, type ReferringRow } from "./dataforseo-extra";
import { linkSummaryBody, parseLinkSummary, type LinkSummary } from "./seo-audit-core";
import { bestLinksBody, parseLinks, type LinkRow } from "./seo-links-core";
import {
  fromIdea,
  isFresh,
  LINKS_PER_SITE,
  matchingBody,
  overviewBody,
  parseMatching,
  parseOverview,
  parseRelated,
  parseResults,
  parseSiteKeywords,
  parseSitePages,
  planIntent,
  relatedBody,
  resultsBody,
  siteKeywordsBody,
  sitePagesBody,
  type KeywordInfo,
  type KeywordLookup,
  type SiteLookup,
} from "./seo-lookup-core";
import type { SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * SEO › Look up a site and Keyword research (pure parts in seo-lookup-core.ts). An answer is saved and used again for a
 * week, whoever asks and from whichever project; after that it still shows, with its date, until somebody asks again.
 */

const L = siteSchema.siteSeoLookups;
const K = siteSchema.siteKeywords;

export type LinksLookup = {
  summary: LinkSummary;
  sites: ReferringRow[];
  links: Pick<LinkRow, "domainFrom" | "urlFrom" | "urlTo" | "title" | "anchor" | "dofollow" | "rel" | "domainRank" | "spam" | "firstSeen">[];
};
interface Answers {
  site: SiteLookup;
  links: LinksLookup;
  keyword: KeywordLookup;
  /** Free related searches from Bing (bing.ts). */
  bing: KeywordLookup;
}
export type LookupKind = keyof Answers;
export interface Saved<K extends LookupKind> {
  id: number;
  target: string;
  market: string;
  at: Date;
  /** Under a week old: asking again costs nothing and changes nothing. */
  fresh: boolean;
  data: Answers[K];
}

// ---------- asking ----------

/** Adds up what each question really cost. */
function counting(a: Asker): Asker & { cost: () => number } {
  let usd = 0;
  return {
    ...a,
    ask: async (...q) => {
      const res = await a.ask(...q);
      usd += costOf(res);
      return res;
    },
    cost: () => usd,
  };
}

/** Optional part: a failure leaves it empty instead of losing what was already paid for. */
const optional = <T>(what: string, ask: Promise<DfsResponse>, parse: (r: DfsResponse) => T, none: T): Promise<T> =>
  ask.then(parse).catch((e: Error) => {
    console.error(`[seo] lookup, ${what}:`, e.message);
    return none;
  });

/** What another website gets from Google in one country: totals, its best searches and its best pages. */
export async function askSite(domain: string, market: string, { ask }: Asker): Promise<SiteLookup> {
  const numbers = parseOverview(await ask("labs", "/dataforseo_labs/google/domain_rank_overview/live", overviewBody(domain, market)));
  // nothing ranks: the other two would cost money to say the same
  if (!numbers.keywords) return { numbers, keywords: [], pages: [] };
  const keywords = parseSiteKeywords(await ask("labs", "/dataforseo_labs/google/ranked_keywords/live", siteKeywordsBody(domain, market)));
  const pages = await optional("pages", ask("labs", "/dataforseo_labs/google/relevant_pages/live", sitePagesBody(domain, market)), parseSitePages, []);
  return { numbers, keywords, pages };
}

export async function askSiteLinks(domain: string, { ask }: Asker): Promise<LinksLookup> {
  const summary = parseLinkSummary(await ask("backlinks", "/backlinks/summary/live", linkSummaryBody(domain)));
  if (!summary.backlinks) return { summary, sites: [], links: [] };
  const sites = parseReferring(await ask("backlinks", "/backlinks/referring_domains/live", referringBody(domain, LINKS_PER_SITE)));
  const links = await optional("links", ask("backlinks", "/backlinks/backlinks/live", bestLinksBody(domain, LINKS_PER_SITE)), (r) => parseLinks(r, domain).rows, [] as LinkRow[]);
  return {
    summary,
    sites,
    links: links.map(({ domainFrom, urlFrom, urlTo, title, anchor, dofollow, rel, domainRank, spam, firstSeen }) => ({ domainFrom, urlFrom, urlTo, title, anchor, dofollow, rel, domainRank, spam, firstSeen })),
  };
}

/** One keyword in one country: its numbers, longer and related searches, and Google's page one now. */
export async function askKeyword(keyword: string, market: string, today: string, { ask }: Asker): Promise<KeywordLookup> {
  let seed: KeywordInfo | null = null;
  let matching: KeywordInfo[] = [];
  let related: KeywordInfo[] = [];
  if (marketOf(market).labs) {
    const m = parseMatching(await ask("labs", "/dataforseo_labs/google/keyword_suggestions/live", matchingBody(keyword, market)), keyword);
    const r = await optional("related searches", ask("labs", "/dataforseo_labs/google/related_keywords/live", relatedBody(keyword, market)), (x) => parseRelated(x, keyword), { seed: null, rows: [] });
    const known = new Set(m.rows.map((x) => x.keyword));
    seed = m.seed ?? r.seed;
    matching = m.rows;
    related = r.rows.filter((x) => !known.has(x.keyword));
  } else {
    // Google Ads' ideas: those with all the words are longer versions, the rest are related
    const rows = parseIdeas(await ask("ideas", "/keywords_data/google_ads/keywords_for_keywords/live", ideasBody([keyword], market))).map((x) => fromIdea(x, today.slice(0, 7)));
    const words = keyword.split(" ");
    const longer = (x: KeywordInfo) => words.every((w) => ` ${x.keyword} `.includes(` ${w} `));
    seed = rows.find((x) => x.keyword === keyword) ?? null;
    const others = rows.filter((x) => x.keyword !== keyword);
    matching = others.filter(longer).slice(0, 300);
    related = others.filter((x) => !longer(x)).slice(0, 300);
  }
  const page = await optional("page one", ask("results", "/serp/google/organic/live/advanced", resultsBody(keyword, market)), parseResults, { results: [], asked: [], features: [] });
  return { seed, matching, related, ...page };
}

// ---------- saving and reading ----------

export async function savedLookup<T extends LookupKind>(kind: T, target: string, market = ""): Promise<Saved<T> | null> {
  const [r] = await siteDb.select().from(L).where(and(eq(L.kind, kind), eq(L.target, target), eq(L.market, market)));
  return r ? { id: r.id, target: r.target, market: r.market, at: r.createdAt, fresh: isFresh(r.createdAt), data: r.data as unknown as Answers[T] } : null;
}

export async function saveLookup<T extends LookupKind>(kind: T, target: string, market: string, data: Answers[T], costUsd: number): Promise<number> {
  const row = { data: data as unknown as Record<string, unknown>, costUsd, createdAt: new Date() };
  const [r] = await siteDb
    .insert(L)
    .values({ kind, target, market, ...row })
    .onConflictDoUpdate({ target: [L.kind, L.target, L.market], set: row })
    .returning({ id: L.id });
  return r.id;
}

/** Asks and saves; the pages show what was saved. Only called when there is no answer from the last week. */
export async function runLookup(p: SeoProject, kind: Exclude<LookupKind, "bing">, target: string, market: string, asker: Asker = askDfs(p.id)): Promise<void> {
  const a = counting(asker);
  if (kind === "site") {
    if (!marketOf(market).labs) throw new Error(`DataForSEO has no list of who ranks for what in ${marketName(market)}.`);
    await saveLookup("site", target, market, await askSite(target, market, a), a.cost());
  } else if (kind === "links") await saveLookup("links", target, "", await askSiteLinks(target, a), a.cost());
  else await saveLookup("keyword", target, market, await askKeyword(target, market, dubaiDay(), a), a.cost());
}

/** The last lookups of a kind, newest first, to open again for free. */
export async function recentLookups(kind: LookupKind, limit = 12): Promise<{ target: string; market: string; at: Date }[]> {
  return siteDb.select({ target: L.target, market: L.market, at: L.createdAt }).from(L).where(eq(L.kind, kind)).orderBy(desc(L.createdAt)).limit(limit);
}

/** A saved lookup by its number, for a file. */
export async function lookupById(id: number): Promise<{ kind: LookupKind; target: string; market: string; data: unknown } | null> {
  const [r] = await siteDb.select().from(L).where(eq(L.id, id));
  return r ? { kind: r.kind, target: r.target, market: r.market, data: r.data } : null;
}

// ---------- into the plan ----------

/** Puts chosen searches of a saved lookup into the SEO plan as ideas, with the numbers already paid for. Ones already planned stay as they are. */
export async function planFromLookup(p: SeoProject, id: number, keywords: string[]): Promise<number> {
  const saved = await lookupById(id);
  if (!saved || saved.kind === "links") throw new Error("This lookup is no longer saved. Look it up again.");
  const d = saved.data as SiteLookup | KeywordLookup;
  const all: KeywordInfo[] = "matching" in d ? [...(d.seed ? [d.seed] : []), ...d.matching, ...d.related] : d.keywords;
  const want = new Set(keywords);
  const rows = [...new Map(all.filter((k) => want.has(k.keyword)).map((k) => [k.keyword, k])).values()];
  if (!rows.length) return 0;
  const added = await siteDb
    .insert(K)
    .values(
      rows.map((k) => ({
        projectId: p.id,
        keyword: k.keyword,
        market: saved.market,
        cluster: (saved.kind === "site" ? `From ${saved.target}` : saved.target).slice(0, 120),
        intent: planIntent(k.intent) ?? intentOf(k.keyword),
        priority: buyerSignal(k.keyword) === "buyer" ? 1 : 2,
        volume: saved.kind === "bing" ? null : k.volume, // Bing's searches, not Google's: Get volumes fills it
        difficulty: k.difficulty,
        source: saved.kind === "bing" ? ("research" as const) : ("dataforseo" as const),
        status: "idea" as const,
        notes: [saved.kind === "bing" && k.volume ? `${k.volume} searches a month on Bing` : "", k.cpcUsd ? `CPC $${k.cpcUsd.toFixed(2)}` : "", "position" in k ? `${saved.target} is #${k.position}` : ""].filter(Boolean).join(" · "),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: K.id });
  return added.length;
}

/** The plan's searches in one country, lower case, to show which ones are in it. */
export async function plannedIn(p: SeoProject, market: string): Promise<Set<string>> {
  const rows = await siteDb
    .select({ k: sql<string>`lower(${K.keyword})` })
    .from(K)
    .where(and(eq(K.projectId, p.id), eq(K.market, market)));
  return new Set(rows.map((r) => r.k));
}
