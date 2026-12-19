import { ESTIMATE_USD, type DfsKind } from "./dataforseo-core";

/**
 * The DataForSEO spending guard, the parts with no database (tests/seo-guard.test.ts): what a request will cost at most,
 * how long its answer is used again for free, and when a button asks first. Client-safe.
 */

/** Paid requests per hour over all projects. A month's normal work needs far fewer: more means something repeats itself. */
export const MAX_CALLS_PER_HOUR = 200;
/** A button that may cost this much asks first, with the price. */
export const ASK_FROM_USD = 0.2;

/**
 * Hours an answer is used again when exactly the same thing is asked, because it cannot have changed much. Kinds not
 * named here order work (rankings, crawls) or measure right now (speed), so they are always asked.
 */
export const KEEP_HOURS: Partial<Record<DfsKind, number>> = { volume: 24 * 30, difficulty: 24 * 30, ideas: 24 * 14, ranked: 24 * 6, labs: 24 * 6, results: 24, backlinks: 20, ai: 20, profile: 20 };

export const KIND_LABEL: Record<DfsKind, string> = {
  volume: "Search volumes",
  difficulty: "Keyword difficulty",
  serp: "Ranking checks",
  ranked: "Competitor keywords",
  labs: "Site and keyword lookups",
  results: "Page one of Google",
  ideas: "Keyword ideas",
  backlinks: "Backlinks",
  ai: "AI answers",
  crawl: "Site crawl",
  speed: "Speed tests",
  profile: "Google Maps profile",
  free: "Free",
};

const tasks = (body: unknown): Record<string, unknown>[] => (Array.isArray(body) ? (body as Record<string, unknown>[]) : body ? [body as Record<string, unknown>] : []);
const rows = (t: Record<string, unknown>, none: number) => (Array.isArray(t.keywords) ? t.keywords.length : typeof t.limit === "number" ? t.limit : none);

/** The most a request can cost in USD. Links and Labs are priced per request and per row, the rest per request. */
export function estimateOf(kind: DfsKind, body?: unknown): number {
  if (kind === "free") return 0;
  const all = tasks(body);
  if (!all.length) return ESTIMATE_USD[kind];
  return all.reduce((usd, t) => {
    if (kind === "backlinks") return usd + 0.021 + rows(t, 100) * 0.00003;
    if (kind === "labs" || kind === "ranked" || kind === "difficulty") return usd + 0.01 + rows(t, 10) * 0.0001;
    return usd + ESTIMATE_USD[kind];
  }, 0);
}

export interface SpendNow {
  budgetUsd: number;
  dailyUsd: number;
  /** Spent or promised to requests still running. */
  monthUsd: number;
  todayUsd: number;
  hourCalls: number;
}
const usd = (v: number) => v.toFixed(2);

/** Why a request may not go out now, in words for the person; null = it may. */
export function refusal(s: SpendNow, estimate: number): string | null {
  if (estimate <= 0) return null;
  if (!(s.budgetUsd > 0)) return "DataForSEO is switched off: the monthly budget is 0. Set it in SEO › Settings.";
  if (s.monthUsd + estimate > s.budgetUsd + 1e-9) return `This month's DataForSEO budget is used up (USD ${usd(s.monthUsd)} of ${usd(s.budgetUsd)}; this needs up to ${usd(estimate)}). Raise it in SEO › Settings.`;
  if (s.todayUsd + estimate > s.dailyUsd + 1e-9) return `Today's DataForSEO limit is reached (USD ${usd(s.todayUsd)} of ${usd(s.dailyUsd)}; this needs up to ${usd(estimate)}). It starts again tomorrow, or raise the daily limit in SEO › Settings.`;
  if (s.hourCalls >= MAX_CALLS_PER_HOUR) return `${MAX_CALLS_PER_HOUR} paid DataForSEO requests went out in the last hour, so the budget guard stopped the rest. Try again in an hour.`;
  return null;
}

/** What the bulk buttons do, for the question before them. */
export const PAID_JOBS = ["volumes", "ranks", "gap", "linkgap", "links", "ai", "crawl", "speed"] as const;
export type PaidJob = (typeof PAID_JOBS)[number];
/** Days within which doing it again tells next to nothing new. */
export const AGAIN_DAYS: Record<PaidJob, number> = { volumes: 0, ranks: 3, gap: 14, linkgap: 14, links: 3, ai: 14, crawl: 1, speed: 0 };

export interface JobPrice {
  usd: number;
  /** "28 questions to AI assistants" */
  detail: string;
  /** "4 days ago" when it ran within AGAIN_DAYS. */
  again: string | null;
  todayUsd: number;
  dailyUsd: number;
  monthUsd: number;
  budgetUsd: number;
  /** The button asks first. */
  ask: boolean;
}

/** "today", "yesterday", "4 days ago" */
export const agoLabel = (days: number) => (days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);
