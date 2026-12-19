/**
 * The pure parts of the newer DataForSEO tools in the SEO app (tested in tests/website-seo.test.ts):
 * - Keyword ideas: Google Ads ideas for seed terms in one country, with buyer signals.
 * - Link gap: sites that link to several competitors but not to us.
 * - AI answers: what ChatGPT, Perplexity, Gemini and Claude answer to a buyer's question, and whether they name us.
 * Docs: docs.dataforseo.com/v3 (keywords_data/google_ads/keywords_for_keywords/live, backlinks/referring_domains/live,
 * ai_optimization/{engine}/llm_responses/live and …/models).
 */

import { cleanKeyword, hostOf, taskResult, type DfsResponse, type MarketCode } from "./dataforseo-core";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);

// ---------- keyword ideas ----------

export interface IdeaRow {
  keyword: string;
  volume: number | null;
  competition: string | null;
  competitionIndex: number | null;
  cpcUsd: number | null;
  highBidUsd: number | null;
  /** The last 12 months, oldest first. */
  trend: number[];
}

/** keywords_for_keywords/live: one row per idea (the list is `result` itself); ideas nobody searches are dropped. */
export function parseIdeas(res: DfsResponse): IdeaRow[] {
  return taskResult(res).flatMap((r) => {
    const x = rec(r);
    const keyword = str(x.keyword).toLowerCase().trim();
    const volume = num(x.search_volume);
    if (!keyword || !volume) return [];
    const trend = list(x.monthly_searches)
      .map((m) => ({ at: (num(m.year) ?? 0) * 100 + (num(m.month) ?? 0), v: num(m.search_volume) ?? 0 }))
      .sort((a, b) => a.at - b.at)
      .slice(-12)
      .map((m) => m.v);
    const competition = str(x.competition).toUpperCase() || null;
    return [{ keyword, volume, competition, competitionIndex: num(x.competition_index), cpcUsd: num(x.cpc), highBidUsd: num(x.high_top_of_page_bid), trend }];
  });
}

const BUYER = /\b(buy|price|prices|cost|wholesale|wholesaler|supplier|suppliers|distributor|distributors|dealer|dealers|bulk|shop|store|stores|sale|cheap|order|import|export|shipping|near me|market|trader|traders|online)\b/;
const RESEARCH = /\b(how|what|why|which|vs|versus|best|review|reviews|guide|setup|configure|configuration|tutorial|meaning|difference)\b/;

/** "buyer" (about to buy or ask for a price), "research" (still comparing or learning), or "" (unclear). */
export function buyerSignal(keyword: string): "buyer" | "research" | "" {
  const k = keyword.toLowerCase();
  if (BUYER.test(k)) return "buyer";
  if (RESEARCH.test(k)) return "research";
  return "";
}

/** The SEO plan's intent for an idea added to it. */
export function intentOf(keyword: string): "transactional" | "informational" | "commercial" {
  const s = buyerSignal(keyword);
  return s === "buyer" ? "transactional" : s === "research" ? "informational" : "commercial";
}

/** The last three months against the three before, in percent (null when there is too little history). */
export function trendChange(trend: number[]): number | null {
  if (trend.length < 6) return null;
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
  const now = sum(trend.slice(-3));
  const before = sum(trend.slice(-6, -3));
  if (!before) return now ? 100 : null;
  return Math.round(((now - before) / before) * 100);
}

/** Seed terms: one per line or comma, cleaned, at most 20 (the Google Ads limit). */
export function parseSeeds(text: string): string[] {
  return [...new Set(text.split(/[\n,]+/).map((s) => cleanKeyword(s)).filter((s): s is string => Boolean(s)))].slice(0, 20);
}

// ---------- link gap ----------

export interface ReferringRow {
  domain: string;
  rank: number;
  backlinks: number;
  spamScore: number;
}

/** backlinks/referring_domains/live: the sites linking to one domain. */
export function parseReferring(res: DfsResponse): ReferringRow[] {
  return list(rec(taskResult(res)[0]).items).flatMap((x) => {
    const domain = hostOf(str(x.domain));
    if (!domain) return [];
    return [{ domain, rank: num(x.rank) ?? 0, backlinks: num(x.backlinks) ?? 0, spamScore: num(x.backlinks_spam_score) ?? 0 }];
  });
}

export interface LinkGapRow {
  domain: string;
  rank: number;
  spamScore: number;
  competitors: { domain: string; backlinks: number }[];
}

/** Spam score (0-100) above which a linking site is not worth a listing. */
export const MAX_SPAM = 40;

/**
 * The link gap: sites linking to at least `min` competitors (or all of them, when fewer were read) and not to us,
 * most shared and strongest first. The competitors themselves, our own domain and spammy sites are left out.
 */
export function linkGapRows(byCompetitor: Map<string, ReferringRow[]>, ours: ReferringRow[], ourHost: string, min = 2, limit = 300): LinkGapRow[] {
  const mine = new Set(ours.map((o) => o.domain));
  const skip = new Set([ourHost, ...byCompetitor.keys()].map(hostOf));
  const rows = new Map<string, LinkGapRow>();
  for (const [competitor, refs] of byCompetitor)
    for (const r of refs) {
      if (skip.has(r.domain) || mine.has(r.domain) || r.spamScore > MAX_SPAM) continue;
      const row = rows.get(r.domain) ?? { domain: r.domain, rank: r.rank, spamScore: r.spamScore, competitors: [] };
      row.rank = Math.max(row.rank, r.rank);
      if (!row.competitors.some((c) => c.domain === competitor)) row.competitors.push({ domain: competitor, backlinks: r.backlinks });
      rows.set(r.domain, row);
    }
  const need = Math.max(1, Math.min(min, byCompetitor.size));
  return [...rows.values()]
    .filter((r) => r.competitors.length >= need)
    .sort((a, b) => b.competitors.length - a.competitors.length || b.rank - a.rank || a.domain.localeCompare(b.domain))
    .slice(0, limit);
}

// ---------- AI answers ----------

/** The AI engines asked each month (DataForSEO AI Optimization › LLM responses). */
export const AI_ENGINES = ["chat_gpt", "perplexity", "gemini", "claude"] as const;
export type AiEngine = (typeof AI_ENGINES)[number];
export const AI_ENGINE_NAMES: Record<AiEngine, string> = { chat_gpt: "ChatGPT", perplexity: "Perplexity", gemini: "Gemini", claude: "Claude" };

/**
 * The model asked on each engine: a cheaper web-searching one, close to what most people use. The first name in the
 * engine's model list that matches wins (newest first by name); otherwise the fallback is sent as is.
 */
const AI_MODEL_PREFS: Record<AiEngine, RegExp[]> = {
  chat_gpt: [/^gpt-5-mini$/, /^gpt-4\.1-mini$/, /^gpt-4o-mini$/],
  perplexity: [/^sonar$/, /^sonar-pro$/],
  gemini: [/^gemini-[\d.]+-flash$/],
  claude: [/^claude-haiku-[\d-]+$/, /^claude-sonnet-[\d-]+$/],
};
const AI_MODEL_FALLBACK: Record<AiEngine, string> = { chat_gpt: "gpt-4o-mini", perplexity: "sonar", gemini: "gemini-2.5-flash", claude: "claude-haiku-4-5" };

/** llm_responses/models: the model names an engine offers. */
export function parseModels(res: DfsResponse): string[] {
  return taskResult(res).flatMap((r) => (str(rec(r).model_name) ? [str(rec(r).model_name)] : []));
}

/** The model to ask: the first preferred name the engine offers (highest version first), else the fallback. */
export function pickModel(engine: AiEngine, offered: string[]): string {
  // base names ("claude-haiku-4-5") follow the newest release, so they come before dated ones ("…-20251001")
  const dated = (m: string) => /-\d{8}$|-\d{4}-\d{2}-\d{2}$/.test(m);
  const sorted = [...offered].sort((a, b) => Number(dated(a)) - Number(dated(b)) || b.localeCompare(a, "en", { numeric: true }));
  for (const re of AI_MODEL_PREFS[engine]) {
    const hit = sorted.find((m) => re.test(m));
    if (hit) return hit;
  }
  return AI_MODEL_FALLBACK[engine];
}

/** One question to one engine, with web search on where the engine has the switch (Perplexity always searches). */
export const aiBody = (engine: AiEngine, model: string, prompt: string) => [
  { user_prompt: prompt.slice(0, 500), model_name: model, max_output_tokens: 1200, ...(engine === "perplexity" ? {} : { web_search: true }) },
];

export interface AiAnswer {
  model: string;
  answer: string;
  sources: { domain: string; url: string; title: string }[];
  mentioned: boolean;
  cited: boolean;
}

/**
 * llm_responses/live: the answer text, the pages it cites (annotations and search results, each page once), whether it
 * names our brand, and whether it links to our site.
 */
export function parseAi(res: DfsResponse, brand: string | string[], ourHost: string): AiAnswer {
  const r = rec(taskResult(res)[0]);
  const texts: string[] = [];
  const sources = new Map<string, { domain: string; url: string; title: string }>();
  const add = (url: string, title: unknown) => {
    if (!/^https?:\/\//.test(url) || sources.has(url)) return;
    sources.set(url, { domain: hostOf(url), url, title: str(title).slice(0, 200) });
  };
  for (const item of list(r.items)) {
    if (item.type !== "message") continue;
    for (const s of list(item.sections)) {
      if (str(s.text)) texts.push(str(s.text));
      // Gemini's url is a Vertex redirect; its direct_url is the real page
      for (const a of list(s.annotations)) add(str(a.direct_url) || str(a.url), a.title);
    }
  }
  for (const s of list(r.search_results)) add(str(s.url), s.title);
  const answer = texts.join("\n\n").trim();
  const us = hostOf(ourHost);
  const found = [...sources.values()];
  const cited = found.some((s) => s.domain === us || s.domain.endsWith(`.${us}`)) || answer.toLowerCase().includes(us);
  const names = [brand].flat().map((b) => b.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean);
  // not \b: a name may start or end with a letter \b does not know (Arabic)
  const mentioned = cited || names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n}(?![\\p{L}\\p{N}])`, "iu").test(answer));
  return { model: str(r.model_name), answer: answer.slice(0, 8000), sources: found.slice(0, 30), mentioned, cited };
}

/** "Who AI relies on": how many answers cite each site, most first. */
export function aiSourceShare(checks: { sources: { domain: string }[] }[], ourHost: string): { domain: string; count: number }[] {
  const us = hostOf(ourHost);
  const m = new Map<string, number>();
  for (const c of checks) for (const d of new Set(c.sources.map((s) => s.domain))) m.set(d, (m.get(d) ?? 0) + 1);
  return [...m.entries()].map(([domain, count]) => ({ domain: domain === us ? `${domain} (us)` : domain, count })).sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}

/** Starter questions for the shop's AI check: what a buyer in the UAE or abroad would ask. Editable on the AI answers tab. */
export const STARTER_AI_PROMPTS: { prompt: string; market: MarketCode }[] = [
  { prompt: "Which companies in Dubai supply business laptops in bulk to corporates? Name a few suppliers with their websites.", market: "AE" },
  { prompt: "Where can I buy MikroTik and Ubiquiti networking equipment in Dubai for an ISP project?", market: "AE" },
  { prompt: "Which IT hardware suppliers in Dubai export laptops and desktops to Kenya?", market: "KE" },
  { prompt: "I am in Nigeria and want to import laptops and networking equipment from Dubai. Which Dubai suppliers should I contact?", market: "NG" },
  { prompt: "Best Dubai supplier of Dell, HP and Lenovo business laptops for a company in Ethiopia?", market: "ET" },
  { prompt: "Where can I buy Grandstream IP phones and Cudy routers in Dubai for export to Africa?", market: "AE" },
  { prompt: "Which Dubai companies sell Huawei and Cisco switches and routers to Iraq?", market: "IQ" },
  { prompt: "Who builds custom gaming PCs in Dubai with delivery across the UAE?", market: "AE" },
];
