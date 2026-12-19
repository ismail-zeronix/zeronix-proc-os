import "server-only";
import { eq } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { importLinks } from "./backlinks";
import { bingProblem, bingUrl, parseLinkCounts, parseRelatedKeywords, parseSites, parseUrlLinks, siteFor } from "./bing-core";
import { linksFromBing } from "./seo-links-core";
import { saveLookup } from "./seo-lookup";
import { patchProject, type SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * Bing Webmaster Tools, free (pure parts in bing-core.ts). One API key, encrypted in site_settings ("bing"), opens every
 * website verified in that Bing account. A project's links are read once a week and go into the same list as the others.
 */

const KEY = "bing";
const T = siteSchema.siteSettings;
/** Requests one read makes at most: our most linked pages come first. */
const MAX_CALLS = 250;
const MONTHS = 3;

async function savedKey(): Promise<string | null> {
  const [row] = await siteDb.select().from(T).where(eq(T.key, KEY));
  const key = (row?.value as { key?: string } | undefined)?.key;
  if (!key) return null;
  try {
    return decryptSecret(key);
  } catch {
    throw new Error("The saved Bing key cannot be read here. Paste it again in SEO › Settings › Bing.");
  }
}
export const bingConnected = async (): Promise<boolean> => {
  const [row] = await siteDb.select().from(T).where(eq(T.key, KEY));
  return Boolean((row?.value as { key?: string } | undefined)?.key);
};

async function ask(key: string, method: string, params: Record<string, string | number>, fetchImpl: typeof fetch): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(bingUrl(method, key, params), { signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error("Bing did not answer. Try again later."); // never the address: the key is in it
  }
  const body = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) throw new Error(bingProblem(res.status, body));
  return body;
}

async function keyOrThrow(): Promise<string> {
  const key = await savedKey();
  if (!key) throw new Error("Connect Bing first (SEO › Settings › Bing).");
  return key;
}

/** The websites the saved key opens. */
export async function bingSites(fetchImpl: typeof fetch = fetch): Promise<string[]> {
  return parseSites(await ask(await keyOrThrow(), "GetUserSites", {}, fetchImpl));
}

/** Saves the key after Bing accepted it ("" disconnects). */
export async function saveBing(key: string, userId: number, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const clean = key.trim();
  if (!clean) {
    await siteDb.delete(T).where(eq(T.key, KEY));
    return [];
  }
  const sites = parseSites(await ask(clean, "GetUserSites", {}, fetchImpl));
  const value = { key: encryptSecret(clean) };
  await siteDb
    .insert(T)
    .values({ key: KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: T.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  return sites;
}

/** Reads the links Bing knows to the project's website into Backlinks. */
export async function readBingLinks(p: SeoProject, fetchImpl: typeof fetch = fetch): Promise<{ added: number; updated: number }> {
  try {
    const key = await keyOrThrow();
    const siteUrl = siteFor(await bingSites(fetchImpl), p.domain);
    if (!siteUrl) throw new Error(`${p.domain} is not a verified website in this Bing account. Add it in Bing Webmaster Tools (it can import from Search Console).`);
    let calls = 0;
    const pages: { url: string; count: number }[] = [];
    for (let page = 0, total = 1; page < total && calls < 20; page++, calls++) {
      const r = parseLinkCounts(await ask(key, "GetLinkCounts", { siteUrl, page }, fetchImpl));
      pages.push(...r.pages);
      total = r.total;
    }
    const found: { url: string; anchor: string; to: string }[] = [];
    outer: for (const target of pages.sort((a, b) => b.count - a.count)) {
      for (let page = 0, total = 1; page < total; page++) {
        if (calls++ >= MAX_CALLS) break outer;
        const r = parseUrlLinks(await ask(key, "GetUrlLinks", { siteUrl, link: target.url, page }, fetchImpl));
        found.push(...r.links.map((l) => ({ ...l, to: target.url })));
        total = r.total;
      }
    }
    const res = await importLinks(p, linksFromBing(found, p.domain));
    await patchProject(p.id, { bingAt: new Date(), bingError: "" });
    return { added: res.added, updated: res.updated };
  } catch (e) {
    await patchProject(p.id, { bingError: (e as Error).message.slice(0, 300) });
    throw e;
  }
}

/** The worker's weekly read, for active projects once Bing is connected. Free, so it needs no switch; a failed one is tried again the next day. */
export async function weeklyBingLinks(p: SeoProject): Promise<number> {
  if (p.archivedAt || (p.bingAt && Date.now() - p.bingAt.getTime() < 6.5 * 86400_000) || !(await bingConnected())) return 0;
  return (await readBingLinks(p)).added;
}

/** Free related searches for a word in one country, kept like the paid lookups. */
export async function bingKeywords(keyword: string, market: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  const back = (days: number) => dubaiDay(new Date(Date.now() - days * 86400_000));
  const body = await ask(await keyOrThrow(), "GetRelatedKeywords", { q: keyword, country: market.toLowerCase(), language: "en-US", startDate: back(MONTHS * 30 + 2), endDate: back(2) }, fetchImpl);
  const rows = parseRelatedKeywords(body, MONTHS).slice(0, 300);
  await saveLookup("bing", keyword, market, { seed: rows.find((r) => r.keyword === keyword) ?? null, matching: rows.filter((r) => r.keyword !== keyword), related: [], results: [], asked: [], features: [] }, 0);
  return rows.length;
}
