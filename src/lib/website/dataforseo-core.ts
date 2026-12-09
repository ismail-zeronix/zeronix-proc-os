/**
 * DataForSEO for Website › SEO (website/SEO-STRATEGY.md step 7): real UAE search volumes, a weekly Google ranking check
 * of the planned keywords, and the searches competitors rank for that we do not. This file is pure (request bodies,
 * response parsing, the spending guard) so tests/website-seo.test.ts covers it; dataforseo.ts does the calls.
 *
 * Docs: docs.dataforseo.com/v3 (serp/google/organic/task_post and task_get/advanced, keywords_data/google_ads/search_volume/live,
 * dataforseo_labs/google/bulk_keyword_difficulty/live, dataforseo_labs/google/ranked_keywords/live, appendix/user_data).
 */

export const DFS_BASE = "https://api.dataforseo.com/v3";

/** Google results as seen from the United Arab Emirates (country code 2000 + ISO 784), in English. */
export const UAE = { location_code: 2784, language_code: "en" } as const;

/**
 * The countries we measure Google in: the UAE, the Gulf and the export markets that buy IT from Dubai
 * (website/content/reports/Dubai IT export markets and SEO.md). DataForSEO's country code is 2000 + the ISO numeric
 * code. `labs`: DataForSEO Labs (keyword difficulty, ranked keywords) covers it; Google Ads volumes and ideas cover all.
 * Iran, Russia, Belarus, Syria and North Korea are left out on purpose (sanctions).
 */
export const MARKETS = [
  { code: "AE", name: "UAE", iso: 784, labs: true },
  { code: "SA", name: "Saudi Arabia", iso: 682, labs: true },
  { code: "OM", name: "Oman", iso: 512, labs: false },
  { code: "IQ", name: "Iraq", iso: 368, labs: false },
  { code: "KE", name: "Kenya", iso: 404, labs: true },
  { code: "NG", name: "Nigeria", iso: 566, labs: true },
  { code: "ET", name: "Ethiopia", iso: 231, labs: false },
  { code: "UG", name: "Uganda", iso: 800, labs: false },
  { code: "TZ", name: "Tanzania", iso: 834, labs: false },
  { code: "SO", name: "Somalia", iso: 706, labs: false },
  { code: "GH", name: "Ghana", iso: 288, labs: true },
  { code: "ZW", name: "Zimbabwe", iso: 716, labs: false },
  { code: "RW", name: "Rwanda", iso: 646, labs: false },
  { code: "DJ", name: "Djibouti", iso: 262, labs: false },
  { code: "CD", name: "DR Congo", iso: 180, labs: false },
  { code: "AO", name: "Angola", iso: 24, labs: false },
] as const;
export type MarketCode = (typeof MARKETS)[number]["code"];
export const MARKET_CODES = MARKETS.map((m) => m.code) as [MarketCode, ...MarketCode[]];

export const marketOf = (code: string) => MARKETS.find((m) => m.code === code.toUpperCase()) ?? MARKETS[0];
export const marketName = (code: string) => marketOf(code).name;
/** DataForSEO location and language for a market (unknown codes fall back to the UAE). */
export const where = (code: string) => ({ location_code: 2000 + marketOf(code).iso, language_code: "en" });

/** How deep a ranking check reads Google: the top 30 covers page one plus the "almost there" band (positions 8–30). */
export const SERP_DEPTH = 30;

/**
 * Upper estimates per call in USD, used only to refuse a call that could push the month over the budget. What a call
 * really cost comes back in the response (`cost`) and is what gets added to the month's spending.
 */
export const ESTIMATE_USD = { volume: 0.1, difficulty: 0.05, serp: 0.003, ranked: 0.06, ideas: 0.1, backlinks: 0.06, ai: 0.15, crawl: 0.1, speed: 0.006, profile: 0.006, free: 0 } as const;
export type DfsKind = keyof typeof ESTIMATE_USD;

/** The UAE sellers of the same products (website/SEO-STRATEGY.md section 2); editable in Website › Settings. */
export const DEFAULT_COMPETITORS = ["uae.microless.com", "axhubs.com", "irix.ae", "lastbestprice.com", "promisestores.com", "costtocost.ae", "aldhahab.ae", "arabgamers.ae"];

export interface DfsGapRow {
  keyword: string;
  volume: number | null;
  /** Each competitor that ranks for it, best first. */
  competitors: { domain: string; position: number }[];
  /** 0-100, how hard page one is (missing in results saved before 2026-12-08). */
  difficulty?: number | null;
}

export interface DfsSettings {
  login: string;
  /** Encrypted (lib/crypto); never sent to the browser. */
  password: string;
  /** Monthly cap in USD; 0 = no calls at all. */
  budgetUsd: number;
  competitors: string[];
  /** Spending in the current calendar month (UAE), reset when the month changes. */
  spend: { month: string; usd: number };
  /** The Monday (UAE day) of the last weekly ranking check. */
  lastRankWeek: string | null;
  lastError: string;
  /** The last competitor-gap result, so the page shows it without paying for it again. */
  gap: { at: string; rows: DfsGapRow[] } | null;
  /** The month ("2026-11") of the last monthly AI answers check, and when the link gap last ran. */
  lastAiMonth: string | null;
  linksAt: string | null;
  /** The month of the last automatic site check (crawl, speed, links). */
  lastAuditMonth: string | null;
}

export const DFS_DEFAULTS: DfsSettings = {
  login: "",
  password: "",
  budgetUsd: 10,
  competitors: DEFAULT_COMPETITORS,
  spend: { month: "", usd: 0 },
  lastRankWeek: null,
  lastError: "",
  gap: null,
  lastAiMonth: null,
  linksAt: null,
  lastAuditMonth: null,
};

export const monthOf = (day: string) => day.slice(0, 7);

/** The Monday of the week a UAE day falls in ("2026-11-11" → "2026-11-09"). */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export const spentIn = (s: Pick<DfsSettings, "spend">, month: string) => (s.spend?.month === month ? s.spend.usd : 0);

/** Whether `calls` calls of this kind fit in what is left of the month's budget; free calls (testing the login, collecting results already paid for) always do. */
export function budgetAllows(s: Pick<DfsSettings, "spend" | "budgetUsd">, month: string, kind: DfsKind, calls = 1): boolean {
  if (ESTIMATE_USD[kind] === 0) return true;
  if (!(s.budgetUsd > 0)) return false;
  return spentIn(s, month) + ESTIMATE_USD[kind] * calls <= s.budgetUsd + 1e-9;
}

/** Google Ads takes keywords of at most 80 characters and 10 words, without symbols; null when nothing usable is left. */
export function cleanKeyword(k: string): string | null {
  const s = k
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.&'+-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || s.length > 80 || s.split(" ").length > 10) return null;
  return s;
}

/** "https://www.irix.ae/x" or "WWW.IRIX.AE" → "irix.ae". */
export function hostOf(u: string): string {
  const s = u.trim().toLowerCase();
  try {
    return new URL(s.includes("://") ? s : `https://${s}`).hostname.replace(/^www\./, "");
  } catch {
    return s.replace(/^www\./, "");
  }
}

/** One domain per line or separated by spaces/commas, cleaned and without duplicates. */
export function parseDomains(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map(hostOf).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)))].slice(0, 15);
}

export const chunk = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

// ---------- request bodies ----------

export const volumeBody = (keywords: string[], market = "AE") => [{ keywords, ...where(market) }];
export const difficultyBody = (keywords: string[], market = "AE") => [{ keywords, ...where(market) }];
/**
 * One ranking check for the standard queue. Since November 2026 Google wraps result links as google.com/goto?url=…: the
 * standard queue resolves all of them (live calls only about half, so every result used to read "google.com").
 * resolve_poisoned_results repairs the fake results Google shows robots; load_async_ai_overview fetches the AI Overview.
 */
export const serpTask = (keyword: string, market = "AE", tag = "") => ({ keyword, ...where(market), depth: SERP_DEPTH, device: "desktop", priority: 1, resolve_goto_urls: true, resolve_poisoned_results: true, load_async_ai_overview: true, tag });
/** Tasks per task_post call (DataForSEO's limit). */
export const SERP_BATCH = 100;

/** In the Monday check without anyone choosing: priority 1-2 with a page planned or live, or an idea people really search. */
export const TRACK_IDEA_VOLUME = 50;
export const autoTracked = (k: { status: string; priority: number; volume: number | null }) => k.status === "published" || (k.priority <= 2 && (k.status !== "idea" || (k.volume ?? 0) >= TRACK_IDEA_VOLUME));
export const isTracked = (k: { status: string; priority: number; volume: number | null; tracked: boolean | null }) => k.tracked ?? autoTracked(k);
/** Google Ads keyword ideas for up to 20 seed terms in one country, most searched first. */
export const ideasBody = (seeds: string[], market: string) => [{ keywords: seeds.slice(0, 20), ...where(market), sort_by: "search_volume" }];
/** The strongest sites linking to a domain (live links, internal links left out). */
export const referringBody = (domain: string, limit = 300) => [{ target: domain, limit, order_by: ["rank,desc"], backlinks_status_type: "live", exclude_internal_backlinks: true }];
/** `ours`: only searches about things we sell (OUR_TERMS), so a phone shop's list is not 500 phones. */
export const rankedBody = (domain: string, limit = 500, ours = false) => [
  {
    target: domain,
    ...UAE,
    limit,
    item_types: ["organic"],
    filters: [["ranked_serp_element.serp_item.rank_group", "<=", 20], ...(ours ? ["and", ["keyword_data.keyword", "regex", `(${OUR_TERMS.join("|")})`]] : [])],
    order_by: ["keyword_data.keyword_info.search_volume,desc"],
  },
];

/** Words that make a search ours: what the shop sells or will quote. Kept under 1,000 characters (DataForSEO's regex limit). */
export const OUR_TERMS = [
  "laptop", "notebook", "desktop", "computer", "workstation", "server", "monitor", "all in one pc", "mini pc", "gaming pc", "custom pc", "pc build", "graphics card", "gpu", "nvidia", "rtx",
  "thinkpad", "thinkcentre", "thinkstation", "ideapad", "legion", "elitebook", "probook", "elitedesk", "prodesk", "zbook", "omen", "victus", "latitude", "optiplex", "precision", "poweredge", "proliant", "vostro", "macbook", "mac mini", "imac", "vivobook", "zenbook", "expertbook",
  "router", "network switch", "poe switch", "access point", "firewall", "mikrotik", "ubiquiti", "unifi", "cisco", "grandstream", "cudy", "ip phone", "voip",
  "conferenc", "meeting room", "webcam", "speakerphone", "yealink", "logitech rally", "wireless presentation",
  "docking station", "keyboard", "ssd", "ups ", "nas storage", "printer", "scanner", "cctv", "it supplier", "it equipment", "windows 11", "microsoft 365",
] as const;
const NOT_OURS = /\b(phones?|mobiles?|galaxy|iphone|ipad|tab|tablet|playstation|ps[45]|xbox|nintendo|watch|tv|table|chair|desk|stand|bag|sleeve|repair|used|second hand|broken|jobs?|games?|wallpaper|piano|casio|water|baby)\b/;
const isIpPhone = /\b(ip|voip|desk|cisco|yealink|grandstream) phones?\b/;

/** A competitor's search that fits our catalogue (not phones, consoles, furniture, repairs or used goods). */
export function isOurs(keyword: string): boolean {
  const k = ` ${keyword.toLowerCase()} `;
  return OUR_TERMS.some((t) => k.includes(t)) && (!NOT_OURS.test(k) || isIpPhone.test(k));
}

// ---------- responses ----------

interface DfsTask {
  id?: string;
  status_code?: number;
  status_message?: string;
  cost?: number;
  result?: unknown[] | null;
}
export interface DfsResponse {
  status_code?: number;
  status_message?: string;
  cost?: number;
  tasks?: DfsTask[];
}

/** No-results answers that are not errors: "No Search Results", "No data". */
const EMPTY_OK = new Set([40102, 40401]);

/** The account has no credit: nothing else will work until it is topped up. */
const NO_CREDIT = new Set([40200, 40210]);
export class NoCredit extends Error {
  constructor() {
    super("The DataForSEO account has no credit left. Top it up at dataforseo.com, then try again.");
  }
}
/** "Task handed" / "task in queue": ordered, not ready yet. */
const WAITING = new Set([40601, 40602, 20100]);
export const stillWaiting = (res: DfsResponse) => res.status_code === 20000 && WAITING.has(res.tasks?.[0]?.status_code ?? 0);

/** task_post: the id of each ordered task, in the order sent; null where DataForSEO refused one. */
export function postedIds(res: DfsResponse): (string | null)[] {
  if (res.status_code === 20000 && res.tasks?.length && res.tasks.every((t) => NO_CREDIT.has(t.status_code ?? 0))) throw new NoCredit();
  if (res.status_code !== 20000) taskResult(res);
  return (res.tasks ?? []).map((t) => (t.status_code === 20100 && t.id ? t.id : null));
}

/** The first task's result list; throws DataForSEO's own message when the call or the task failed. */
export function taskResult(res: DfsResponse): unknown[] {
  if (NO_CREDIT.has(res.status_code ?? 0) || NO_CREDIT.has(res.tasks?.[0]?.status_code ?? 0)) throw new NoCredit();
  if (res.status_code !== 20000) throw new Error(`DataForSEO: ${res.status_message ?? "the request failed"} (${res.status_code ?? "?"})`);
  const t = res.tasks?.[0];
  if (!t) throw new Error("DataForSEO returned no task");
  if (t.status_code && EMPTY_OK.has(t.status_code)) return [];
  if (t.status_code !== 20000) throw new Error(`DataForSEO: ${t.status_message ?? "the task failed"} (${t.status_code ?? "?"})`);
  return Array.isArray(t.result) ? t.result : [];
}

export const costOf = (res: DfsResponse) => (typeof res.cost === "number" && Number.isFinite(res.cost) ? res.cost : 0);

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);

/** search_volume/live: one row per keyword. */
export function parseVolumes(res: DfsResponse): { keyword: string; volume: number | null }[] {
  return taskResult(res).map((r) => ({ keyword: str(rec(r).keyword).toLowerCase(), volume: num(rec(r).search_volume) }));
}

/** bulk_keyword_difficulty/live: result[0].items, 0–100. */
export function parseDifficulty(res: DfsResponse): Map<string, number> {
  const items = (rec(taskResult(res)[0]).items as unknown[] | undefined) ?? [];
  const out = new Map<string, number>();
  for (const it of items) {
    const d = num(rec(it).keyword_difficulty);
    if (d !== null) out.set(str(rec(it).keyword).toLowerCase(), Math.round(d));
  }
  return out;
}

export interface SerpRead {
  /** Our best position, null = not in the top SERP_DEPTH. */
  position: number | null;
  url: string;
  top: { position: number; domain: string; url: string }[];
  questions: { question: string; domain: string; url: string }[];
  features: string[];
  aiOverview: { cited: boolean; domains: string[] } | null;
}

const isGoto = (url: string) => /^https?:\/\/(www\.)?google\.[a-z.]+\/goto\?/i.test(url);

/** The site a result belongs to. A link Google kept wrapped is read from its breadcrumb ("https://irix.ae › laptops"); "" when that fails too. */
function resultHost(i: Record<string, unknown>): string {
  const url = str(i.url);
  if (!isGoto(url)) return hostOf(str(i.domain) || url);
  const crumb = hostOf(str(i.breadcrumb).split(/[\s›]/)[0] ?? "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(crumb) ? crumb : "";
}

/** A check saved while every link was wrapped (before 2026-12-08): it says nothing about who ranks. */
export const isUnreadable = (top: { domain: string }[]) => top.length > 0 && top.every((t) => t.domain === "google.com" || !t.domain);

/** task_get/advanced: our position, the top ten, "People also ask", and whether the AI Overview links to us. */
export function parseSerp(res: DfsResponse, ourHost: string): SerpRead {
  const all = list(rec(taskResult(res)[0]).items);
  const rows = all
    .filter((i) => i.type === "organic")
    .map((i) => ({ position: num(i.rank_group) ?? 0, domain: resultHost(i), url: isGoto(str(i.url)) ? "" : str(i.url) }))
    .filter((r) => r.position > 0);
  if (isUnreadable(rows)) throw new Error("Google hid every link on this results page");
  const ours = hostOf(ourHost);
  const us = (d: string) => d === ours || d.endsWith(`.${ours}`);
  const mine = rows.find((r) => us(r.domain));
  const questions = all
    .filter((i) => i.type === "people_also_ask")
    .flatMap((i) => list(i.items))
    .flatMap((q) => {
      const a = list(q.expanded_element)[0] ?? {};
      const url = isGoto(str(a.url)) ? "" : str(a.url);
      return str(q.title) ? [{ question: str(q.title).slice(0, 300), domain: url ? hostOf(str(a.domain) || url) : "", url }] : [];
    });
  const ai = all.find((i) => i.type === "ai_overview");
  // references sit on the overview itself and on each of its parts
  const refs = ai ? [...list(ai.references), ...list(ai.items).flatMap((x) => list(x.references))] : [];
  const domains = [...new Set(refs.map((r) => (isGoto(str(r.url)) ? "" : hostOf(str(r.domain) || str(r.url)))).filter(Boolean))];
  return {
    position: mine?.position ?? null,
    url: mine?.url ?? "",
    top: rows.slice(0, 10),
    questions,
    features: [...new Set(all.map((i) => str(i.type)))].filter((t) => t && t !== "organic"),
    aiOverview: ai ? { cited: domains.some(us), domains: domains.slice(0, 15) } : null,
  };
}

/** ranked_keywords/live: the searches one domain ranks for (keyword, monthly volume, position, page). */
export function parseRanked(res: DfsResponse): { keyword: string; volume: number | null; position: number; url: string; difficulty?: number | null }[] {
  const items = (rec(taskResult(res)[0]).items as unknown[] | undefined) ?? [];
  return items.flatMap((it) => {
    const kd = rec(rec(it).keyword_data);
    const serp = rec(rec(rec(it).ranked_serp_element).serp_item);
    const keyword = str(kd.keyword).toLowerCase();
    const position = num(serp.rank_group);
    if (!keyword || position === null) return [];
    return [{ keyword, volume: num(rec(kd.keyword_info).search_volume), position, url: str(serp.url), difficulty: num(rec(kd.keyword_properties).keyword_difficulty) }];
  });
}

/**
 * The competitor gap: searches where at least one competitor is in Google's top 20 for the UAE and we are not (and
 * that are not in our plan yet), most searched first.
 */
export function gapRows(byDomain: Map<string, ReturnType<typeof parseRanked>>, ours: Set<string>, limit = 500): DfsGapRow[] {
  const rows = new Map<string, DfsGapRow>();
  for (const [domain, list] of byDomain)
    for (const r of list) {
      if (ours.has(r.keyword) || !isOurs(r.keyword)) continue;
      const row = rows.get(r.keyword) ?? { keyword: r.keyword, volume: r.volume, difficulty: r.difficulty ?? null, competitors: [] };
      row.volume = row.volume ?? r.volume;
      if (!row.competitors.some((c) => c.domain === domain)) row.competitors.push({ domain, position: r.position });
      rows.set(r.keyword, row);
    }
  return [...rows.values()]
    .map((r) => ({ ...r, competitors: r.competitors.sort((a, b) => a.position - b.position) }))
    .sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || b.competitors.length - a.competitors.length || a.keyword.localeCompare(b.keyword))
    .slice(0, limit);
}

/** "Who ranks above us": how often each domain is in the top ten of our tracked searches, most often first. */
export function shareOfTop(checks: { top: { domain: string }[] }[], ourHost: string): { domain: string; count: number; share: number }[] {
  const total = checks.length;
  if (!total) return [];
  const ours = hostOf(ourHost);
  const m = new Map<string, number>();
  for (const c of checks) for (const d of new Set(c.top.map((t) => t.domain).filter(Boolean))) m.set(d, (m.get(d) ?? 0) + 1);
  return [...m.entries()]
    .map(([domain, count]) => ({ domain: domain === ours ? `${domain} (us)` : domain, count, share: count / total }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}
