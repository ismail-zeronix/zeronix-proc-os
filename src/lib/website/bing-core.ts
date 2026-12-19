import { hostOf } from "./dataforseo-core";
import type { KeywordInfo } from "./seo-lookup-core";

/**
 * Bing Webmaster Tools, the parts with no database (tests/seo-free.test.ts). Free: links to our own verified websites with
 * their texts, and searches related to a word. JSON over HTTP with one API key for every website of the account.
 * Docs: learn.microsoft.com/bingwebmaster (api-protocols, IWebmasterApi). Answers come as {"d": …}.
 */

const rec = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export const bingUrl = (method: string, key: string, params: Record<string, string | number> = {}) =>
  `https://ssl.bing.com/webmaster/api.svc/json/${method}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), apikey: key })}`;

/** Bing's own words for what went wrong. */
export function bingProblem(status: number, body: unknown): string {
  const b = rec(body);
  const m = str(b.Message).replace(/^ERROR!*\s*/i, "");
  if (/InvalidApiKey/i.test(m)) return "Bing refused the API key. Copy it again from Bing Webmaster Tools › Settings › API access.";
  if (/NotAuthorized|UserNotFound/i.test(m)) return "This Bing account may not read that website. Add and verify it in Bing Webmaster Tools first.";
  if (/Throttle/i.test(m)) return "Bing asks to slow down. Try again later.";
  return `Bing said: ${m || status}`;
}

/** The account's verified websites, as Bing writes their address. */
export const parseSites = (body: unknown): string[] => list(rec(body).d).flatMap((s) => (s.IsVerified === true && str(s.Url) ? [str(s.Url)] : []));
export const siteFor = (sites: string[], domain: string): string | null => sites.find((s) => hostOf(s) === domain) ?? null;

/** Our pages that have links, and how many answers there are. */
export const parseLinkCounts = (body: unknown): { pages: { url: string; count: number }[]; total: number } => {
  const d = rec(rec(body).d);
  return { pages: list(d.Links).flatMap((l) => (str(l.Url) ? [{ url: str(l.Url), count: num(l.Count) }] : [])), total: num(d.TotalPages) };
};
export const parseUrlLinks = (body: unknown): { links: { url: string; anchor: string }[]; total: number } => {
  const d = rec(rec(body).d);
  return { links: list(d.Details).flatMap((l) => (/^https?:\/\//i.test(str(l.Url)) ? [{ url: str(l.Url), anchor: str(l.AnchorText) }] : [])), total: num(d.TotalPages) };
};

/** Related searches over `months` months: searches a month on Bing, most first. */
export function parseRelatedKeywords(body: unknown, months: number): KeywordInfo[] {
  const seen = new Map<string, KeywordInfo>();
  for (const k of list(rec(body).d)) {
    const keyword = str(k.Query).trim().toLowerCase();
    if (!keyword || seen.has(keyword)) continue;
    seen.set(keyword, { keyword, volume: Math.round((num(k.Impressions) || num(k.BroadImpressions)) / months), difficulty: null, cpcUsd: null, competition: null, intent: "", linksNeeded: null, trend: [] });
  }
  return [...seen.values()].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
}
