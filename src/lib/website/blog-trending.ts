import type { SiteTrending } from "./contract";

/**
 * "Trending searches" on the blog (owner 2026-12-06): what people in the UAE typed into Google in the last 28 days and landed on one
 * of our posts or blog pages, each linked to that page. The owner's pins come first; their hidden list and junk (our own
 * name, part numbers, long questions) are left out. Only links to real pages: never to a search results page, which
 * Google treats as spam when indexed. Pure, so it is unit-tested.
 */

export interface BlogSettings {
  /** Shown first, as typed: "label | /path" in Website › Settings › Blog. */
  pins: SiteTrending[];
  /** Searches never shown (lowercase). */
  hidden: string[];
}

export const BLOG_SETTINGS_DEFAULTS: BlogSettings = { pins: [], hidden: [] };

export interface SearchRow {
  query: string;
  page: string;
  impressions: number;
  clicks: number;
}

export const TRENDING_MAX = 8;
const PER_PAGE = 2;
const MIN_IMPRESSIONS = 3;

/** A part number or model code ("b11f3aa", "16-ap1023dx"): a word mixing letters and digits, alone. */
const looksLikeCode = (q: string) => !q.includes(" ") && /\d/.test(q) && /[a-z]/.test(q);

export function pickTrending(rows: SearchRow[], opts: { pages: Set<string>; settings: BlogSettings; brandWords: string[] }): SiteTrending[] {
  const hidden = new Set(opts.settings.hidden.map((h) => h.trim().toLowerCase()).filter(Boolean));
  const brand = opts.brandWords.map((w) => w.toLowerCase()).filter((w) => w.length >= 3);
  const out: SiteTrending[] = [];
  const seen = new Set<string>();
  for (const p of opts.settings.pins) {
    if (out.length >= TRENDING_MAX || !p.label.trim() || !p.href.startsWith("/")) continue;
    out.push({ label: p.label.trim(), href: p.href });
    seen.add(p.label.trim().toLowerCase());
  }

  // the same search on several days, countries and devices: one total per search and page
  const totals = new Map<string, SearchRow>();
  for (const r of rows) {
    const query = r.query.trim().toLowerCase().replace(/\s+/g, " ");
    const page = r.page.replace(/\/$/, "") || "/";
    const key = `${query}\u0000${page}`;
    const t = totals.get(key) ?? { query, page, impressions: 0, clicks: 0 };
    t.impressions += r.impressions;
    t.clicks += r.clicks;
    totals.set(key, t);
  }
  const ranked = [...totals.values()]
    .filter((r) => opts.pages.has(r.page) && r.impressions >= MIN_IMPRESSIONS)
    .filter((r) => r.query.length >= 4 && r.query.split(" ").length <= 6 && !looksLikeCode(r.query))
    .filter((r) => !hidden.has(r.query) && !brand.some((w) => r.query.includes(w)))
    .sort((a, b) => b.clicks * 10 + b.impressions - (a.clicks * 10 + a.impressions) || a.query.localeCompare(b.query));

  const perPage = new Map<string, number>();
  for (const r of ranked) {
    if (out.length >= TRENDING_MAX) break;
    if (seen.has(r.query) || (perPage.get(r.page) ?? 0) >= PER_PAGE) continue;
    perPage.set(r.page, (perPage.get(r.page) ?? 0) + 1);
    seen.add(r.query);
    out.push({ label: r.query, href: r.page });
  }
  return out;
}

/** "label | /path" lines (the settings textarea) → pins; lines without a site path are dropped. */
export function parsePins(text: string): SiteTrending[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter(([label, href]) => label && href?.startsWith("/"))
    .slice(0, TRENDING_MAX)
    .map(([label, href]) => ({ label: label.slice(0, 60), href: href.slice(0, 200) }));
}
