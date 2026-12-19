/**
 * SEO › Overview and Site check, the pure parts (tests/website-seo-audit.test.ts): reading DataForSEO's site
 * crawl, Lighthouse speed test, link profile and Google Business Profile, Google's URL Inspection answer, and turning
 * all of it into a short "what to do next" list.
 * Docs: docs.dataforseo.com/v3 (on_page/task_post, on_page/summary, on_page/pages, on_page/lighthouse/live/json,
 * backlinks/summary/live, business_data/google/my_business_info/live).
 */
import { hostOf, taskResult, where, type DfsResponse } from "./dataforseo-core";
import { seoPath } from "./seo-projects-core";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);

// ---------- site crawl ----------

/** Pages read per crawl at most (USD 0.00015 each). */
export const CRAWL_PAGES = 600;
export const crawlBody = (domain: string) => [{ target: domain, max_crawl_pages: CRAWL_PAGES, crawl_delay: 1000 }];
export const crawlPagesBody = (id: string) => [{ id, limit: 1000 }];

export type Severity = "error" | "warning" | "notice";

/** The crawl checks worth acting on, with the fix. Everything else DataForSEO reports is noise for this site. */
export const CRAWL_ISSUES: Record<string, { label: string; fix: string; severity: Severity }> = {
  is_4xx_code: { label: "Page not found (404)", fix: "Remove the links to it, or bring the page back.", severity: "error" },
  is_5xx_code: { label: "Server error", fix: "Tell a developer: the page fails to load.", severity: "error" },
  broken_links: { label: "Has broken links", fix: "Fix or remove the links on this page that lead nowhere.", severity: "error" },
  no_title: { label: "No title", fix: "Fill the SEO title.", severity: "error" },
  duplicate_title: { label: "Same title as another page", fix: "Give each page its own SEO title.", severity: "error" },
  duplicate_content: { label: "Same text as another page", fix: "Rewrite one of them, or unpublish it.", severity: "error" },
  canonical_to_broken: { label: "Canonical points to a broken page", fix: "Tell a developer.", severity: "error" },
  no_h1_tag: { label: "No main heading", fix: "Add an H1 heading.", severity: "warning" },
  no_description: { label: "No description", fix: "Fill the SEO description.", severity: "warning" },
  duplicate_description: { label: "Same description as another page", fix: "Write a description for this page only.", severity: "warning" },
  title_too_long: { label: "Title too long", fix: "Keep it under 60 characters.", severity: "warning" },
  title_too_short: { label: "Title too short", fix: "Add the product, place or brand people search.", severity: "warning" },
  broken_resources: { label: "Picture or file missing", fix: "Upload the picture again.", severity: "warning" },
  no_image_alt: { label: "Picture without a description", fix: "Add alt text to the pictures.", severity: "warning" },
  redirect_chain: { label: "Several redirects in a row", fix: "Link straight to the final page.", severity: "warning" },
  canonical_to_redirect: { label: "Canonical points to a moved page", fix: "Tell a developer.", severity: "warning" },
  high_loading_time: { label: "Slow to load", fix: "Over 3 seconds: fewer or smaller pictures.", severity: "warning" },
  has_micromarkup_errors: { label: "Structured data has errors", fix: "Tell a developer: rich results may be lost.", severity: "warning" },
  https_to_http_links: { label: "Links to insecure (http) pages", fix: "Change the links to https.", severity: "warning" },
  is_orphan_page: { label: "No page links to it", fix: "Link to it from a category, guide or menu.", severity: "warning" },
  has_links_to_redirects: { label: "Links to moved pages", fix: "Update the links to the new address.", severity: "notice" },
  low_content_rate: { label: "Little text", fix: "Add useful text: who it suits, specs in plain words, questions.", severity: "notice" },
};
/** These sit on the page itself in the answer, not under `checks`. */
const ON_ITEM = ["broken_links", "broken_resources", "duplicate_title", "duplicate_description", "duplicate_content"];
const RANK: Record<Severity, number> = { error: 0, warning: 1, notice: 2 };

export interface CrawlPage {
  path: string;
  status: number;
  title: string;
  words: number;
  score: number | null;
  issues: string[];
}

/** on_page/summary: how far the crawl is. */
export function crawlState(res: DfsResponse): { finished: boolean; crawled: number; score: number | null } {
  const r = rec(taskResult(res)[0]);
  const score = num(rec(r.page_metrics).onpage_score);
  return { finished: r.crawl_progress === "finished", crawled: num(rec(r.crawl_status).pages_crawled) ?? 0, score: score === null ? null : Math.round(score) };
}

const PAGE_TYPES = new Set(["html", "broken", "redirect"]);

/** on_page/pages: each page with its problems, the worst pages first. */
export function parseCrawlPages(res: DfsResponse): CrawlPage[] {
  const pages = list(rec(taskResult(res)[0]).items).flatMap((x) => {
    const url = str(x.url);
    if (!/^https?:/.test(url) || !PAGE_TYPES.has(str(x.resource_type))) return [];
    const u = new URL(url);
    const checks = rec(x.checks);
    const issues = Object.keys(CRAWL_ISSUES).filter((k) => (ON_ITEM.includes(k) ? x[k] === true : checks[k] === true));
    const meta = rec(x.meta);
    const score = num(x.onpage_score);
    return [{ path: `${u.pathname}${u.search}`.slice(0, 300), status: num(x.status_code) ?? 0, title: str(meta.title).slice(0, 200), words: num(rec(meta.content).plain_text_word_count) ?? 0, score: score === null ? null : Math.round(score), issues }];
  });
  const worst = (p: CrawlPage) => Math.min(9, ...p.issues.map((i) => RANK[CRAWL_ISSUES[i].severity]));
  return pages.sort((a, b) => worst(a) - worst(b) || b.issues.length - a.issues.length || a.path.localeCompare(b.path));
}

/** Pages per problem, most serious first. */
export function issueCounts(pages: Pick<CrawlPage, "issues">[]): { key: string; count: number; label: string; fix: string; severity: Severity }[] {
  const m = new Map<string, number>();
  for (const p of pages) for (const i of p.issues) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m.entries()]
    .filter(([key]) => CRAWL_ISSUES[key])
    .map(([key, count]) => ({ key, count, ...CRAWL_ISSUES[key] }))
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.count - a.count);
}

export const hasError = (p: Pick<CrawlPage, "issues">) => p.issues.some((i) => CRAWL_ISSUES[i]?.severity === "error");

// ---------- speed ----------

export const speedBody = (url: string) => [{ url, for_mobile: true, categories: ["performance", "seo", "accessibility", "best_practices"] }];

export interface SpeedResult {
  performance: number | null;
  seo: number | null;
  accessibility: number | null;
  /** Seconds until the main content shows. */
  lcp: number | null;
  /** How much the layout jumps (under 0.1 is good). */
  cls: number | null;
  /** Milliseconds the page was frozen while loading. */
  tbt: number | null;
  /** Milliseconds until the server answered. */
  ttfb: number | null;
}

/** lighthouse/live/json: a phone on a slow connection, as Google measures it. */
export function parseSpeed(res: DfsResponse): SpeedResult {
  const r = rec(taskResult(res)[0]);
  const cat = (k: string) => {
    const s = num(rec(rec(r.categories)[k]).score);
    return s === null ? null : Math.round(s * 100);
  };
  const audit = (k: string) => num(rec(rec(r.audits)[k]).numericValue);
  const ms = (v: number | null) => (v === null ? null : Math.round(v));
  const lcp = audit("largest-contentful-paint");
  const cls = audit("cumulative-layout-shift");
  return {
    performance: cat("performance"),
    seo: cat("seo"),
    accessibility: cat("accessibility"),
    lcp: lcp === null ? null : Math.round(lcp / 100) / 10,
    cls: cls === null ? null : Math.round(cls * 1000) / 1000,
    tbt: ms(audit("total-blocking-time")),
    ttfb: ms(audit("server-response-time")),
  };
}

// ---------- link profile and Google Business Profile ----------

export const linkSummaryBody = (domain: string) => [{ target: domain, backlinks_status_type: "live", include_subdomains: true, exclude_internal_backlinks: true, rank_scale: "one_hundred" }];

export interface LinkSummary {
  /** How strong the whole site is, 0-100. */
  rank: number;
  backlinks: number;
  sites: number;
  spam: number;
  broken: number;
}

export function parseLinkSummary(res: DfsResponse): LinkSummary {
  const r = rec(taskResult(res)[0]);
  return { rank: num(r.rank) ?? 0, backlinks: num(r.backlinks) ?? 0, sites: num(r.referring_main_domains) ?? num(r.referring_domains) ?? 0, spam: num(r.backlinks_spam_score) ?? 0, broken: num(r.broken_backlinks) ?? 0 };
}

export const profileBody = (name: string, market = "AE") => [{ keyword: name, ...where(market) }];

export interface ProfileResult {
  found: boolean;
  name: string;
  category: string;
  address: string;
  phone: string;
  url: string;
  rating: number | null;
  reviews: number;
  claimed: boolean;
  hours: boolean;
  photos: number;
  /** What to fix on the profile. */
  todo: string[];
}

/** my_business_info: what Google Maps shows for the business, and what is missing. */
export function parseProfile(res: DfsResponse, ourHost: string): ProfileResult {
  const i = list(rec(taskResult(res)[0]).items)[0];
  if (!i)
    return {
      found: false, name: "", category: "", address: "", phone: "", url: "", rating: null, reviews: 0, claimed: false, hours: false, photos: 0,
      todo: ["Google shows no business under this name. Check the spelling, or create a profile at business.google.com with the office address and verify it."],
    };
  const rating = rec(i.rating);
  const p = {
    found: true,
    name: str(i.title),
    category: str(i.category),
    address: str(i.address),
    phone: str(i.phone),
    url: str(i.url),
    rating: num(rating.value),
    reviews: num(rating.votes_count) ?? 0,
    claimed: i.is_claimed === true,
    hours: Object.keys(rec(rec(rec(i.work_time).work_hours).timetable)).length > 0,
    photos: num(i.total_photos) ?? 0,
  };
  const todo = [
    p.claimed ? "" : "Claim and verify the profile.",
    !p.url ? "Add the website link." : hostOf(p.url) === hostOf(ourHost) ? "" : `The website link goes to ${hostOf(p.url)}, not ${hostOf(ourHost)}.`,
    p.phone ? "" : "Add the phone number.",
    p.hours ? "" : "Add opening hours.",
    p.reviews >= 10 ? "" : `Ask every customer for a review after delivery (${p.reviews} now, aim for 10 or more).`,
    p.photos >= 5 ? "" : "Add at least 5 photos: office, stock, deliveries.",
  ].filter(Boolean);
  return { ...p, todo };
}

// ---------- Google index ----------

/** urlInspection/index:inspect: is the page in Google, in Google's own words. */
export function parseInspection(data: unknown): { indexed: boolean; coverage: string; lastCrawl: Date | null } {
  const r = rec(rec(rec(data).inspectionResult).indexStatusResult);
  const at = Date.parse(str(r.lastCrawlTime));
  return { indexed: r.verdict === "PASS", coverage: (str(r.coverageState) || "Unknown").slice(0, 200), lastCrawl: Number.isFinite(at) && at > 0 ? new Date(at) : null };
}

// ---------- searches ----------

export interface QueryLike {
  clicks: number;
  impressions: number;
  position: number;
  mobile: number;
}

/**
 * Seen often, only on desktop, past page one and never clicked: more likely rank-checking tools than buyers. (In
 * November 2026 four in five of our views were "<product> system <emirate>" patterns like this.)
 */
export const looksAutomated = (q: QueryLike) => q.impressions >= 10 && q.clicks === 0 && q.mobile === 0 && q.position > 10;

export interface CompetingRow {
  query: string;
  impressions: number;
  pages: { page: string; impressions: number; position: number }[];
}

/** Searches where Google switches between several of our pages (each seen 3+ times), most seen first. */
export function competingPages(rows: { query: string; page: string; impressions: number; position: number }[]): CompetingRow[] {
  const m = new Map<string, CompetingRow>();
  for (const r of rows) {
    if (r.impressions < 3) continue;
    const c = m.get(r.query) ?? { query: r.query, impressions: 0, pages: [] };
    c.impressions += r.impressions;
    c.pages.push({ page: r.page, impressions: r.impressions, position: r.position });
    m.set(r.query, c);
  }
  return [...m.values()]
    .filter((c) => c.pages.length > 1)
    .map((c) => ({ ...c, pages: c.pages.sort((a, b) => b.impressions - a.impressions) }))
    .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query));
}

// ---------- what to do next ----------

export interface Finding {
  severity: Severity;
  title: string;
  detail: string;
  href: string;
}

export interface AuditFacts {
  domain: string;
  /** The name AI answers should mention. */
  brand: string;
  connected: boolean;
  budgetUsd: number;
  lastError: string;
  aiAnswers: number;
  aiFailed: number;
  aiNamed: number;
  /** The project has a Search Console property. */
  gsc: boolean;
  impressions: number;
  automated: number;
  nearPageOne: number;
  competing: number;
  indexChecked: number;
  notIndexed: number;
  emptyCategories: string[];
  /** Pages with errors in the last crawl; null = never crawled. */
  crawlErrors: number | null;
  linkingSites: number | null;
  slowPages: number;
  profileTodo: string[];
}

/** The Overview's list, most serious first. Only says what the data shows. */
export function findings(f: AuditFacts): Finding[] {
  const out: Finding[] = [];
  const seo = (page: string, view = "") => seoPath(f.domain, page, { view });
  const add = (on: boolean, severity: Severity, title: string, detail: string, href: string) => {
    if (on) out.push({ severity, title, detail, href });
  };
  const settings = "/seo/settings/dataforseo";
  add(!f.connected, "error", "DataForSEO is not connected", "Rankings, site checks and AI answers need it.", settings);
  add(f.connected && !(f.budgetUsd > 0), "error", "The DataForSEO budget is $0", "Credit in the account is not used until a monthly budget is set here. USD 10 covers everything on this page.", settings);
  add(Boolean(f.lastError), "error", "The last DataForSEO call failed", f.lastError, settings);
  add(!f.gsc, "error", "Search Console is not connected", "Without it there are no real Google numbers.", seo("settings"));
  add(Boolean(f.crawlErrors), "error", `${f.crawlErrors} ${f.crawlErrors === 1 ? "page" : "pages"} with errors`, "Broken pages, broken links or copied titles found by the last site crawl.", seo("site-check"));
  add(f.notIndexed > 0, "error", `${f.notIndexed} of ${f.indexChecked} checked pages are not in Google`, "A page Google has not indexed cannot be found. Link to the best ones from guides and categories, and request indexing for them in Search Console.", seo("google", "index"));
  add(f.emptyCategories.length > 0, "error", `${f.emptyCategories.length} published categories have no products`, `${f.emptyCategories.slice(0, 6).join(", ")}${f.emptyCategories.length > 6 ? "…" : ""}. Empty pages are kept out of Google, so nobody finds us for them.`, "/website/categories");
  add(f.linkingSites !== null && f.linkingSites < 30, "error", `Only ${f.linkingSites} ${f.linkingSites === 1 ? "site links" : "sites link"} to us`, "Links from other sites decide who reaches page one. Work through the sites to contact: directories, partners, suppliers.", seo("backlinks", "contact"));
  add(f.nearPageOne > 0, "warning", `${f.nearPageOne} searches almost on page one`, "Positions 8-30: improve the page and link to it from others.", seo("google", "near"));
  add(f.competing > 0, "warning", `${f.competing} searches where our own pages compete`, "Google switches between several of our pages. Pick one page per search and link the others to it.", seo("google", "competing"));
  add(f.impressions >= 100 && f.automated / f.impressions > 0.3, "warning", `${Math.round((f.automated / Math.max(1, f.impressions)) * 100)}% of our Google views look automated`, "Desktop only, past page one and never clicked: more likely rank-checking tools than buyers. Check the search volume before writing more pages for them.", seo("google"));
  add(f.aiFailed > 0 && f.aiAnswers === 0, "warning", "The AI answers check has not worked yet", "Every question failed. With credit and a budget in place, press Ask AI now.", seo("ai-answers", "questions"));
  add(f.aiAnswers > 0 && f.aiNamed === 0, "warning", `No AI assistant names ${f.brand} yet`, "Get listed on the sites their answers rely on.", seo("ai-answers", "sites"));
  add(f.slowPages > 0, "warning", `${f.slowPages} slow ${f.slowPages === 1 ? "page" : "pages"} on a phone`, "The main content takes over 2.5 seconds.", seo("site-check", "speed"));
  add(f.profileTodo.length > 0, "warning", "The Google Business Profile needs work", f.profileTodo[0] ?? "", seo("site-check", "profile"));
  add(f.connected && f.crawlErrors === null, "notice", "The site has not been crawled yet", "Press Crawl the site (under USD 0.10).", seo("site-check"));
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
