import "server-only";
import { eq } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { googleReady, searchToken } from "./gsc";
import { pathOf } from "./gsc-core";
import { patchProject, type SeoProject } from "./seo-projects";
import { isOwnHost } from "./seo-projects-core";
import { parseInspection } from "./seo-audit-core";
import { publicSitemap } from "./site-posts";

/**
 * Is each page in Google? Search Console's URL Inspection (free, 2,000 a day) asked for every page of the sitemap, a
 * few a minute by the worker, again after a week. Shown in SEO › Google search › In Google.
 */

const X = siteSchema.sitePageIndex;
const PER_TICK = 8;
const AGAIN_MS = 7 * 86400_000;
const g = globalThis as unknown as { __siteMaps?: Map<number, { at: number; origin: string; paths: string[] }> };

const locs = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const readXml = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");

/** Another website's sitemap.xml. Most shop and WordPress sites answer with a list of sitemaps: those are read too (20 at most). */
async function publicPages(domain: string): Promise<{ origin: string; paths: string[] }> {
  const xml = (await readXml(`https://${domain}/sitemap.xml`)) || (await readXml(`https://www.${domain}/sitemap.xml`));
  const pages = /<sitemapindex/i.test(xml)
    ? (await Promise.all(locs(xml).filter((u) => isOwnHost(u, domain)).slice(0, 20).map(readXml))).flatMap(locs)
    : locs(xml);
  const own = pages.filter((u) => /^https?:/.test(u) && isOwnHost(u, domain));
  return { origin: own.length ? new URL(own[0]).origin : `https://${domain}`, paths: [...new Set(own.map(pathOf))].slice(0, 5000) };
}

/**
 * Every page the project offers to Google, and where the site lives ("https://www.zeronix.ae"). The shop's sitemap is read
 * inside our own network, or taken from the portal's page list when the site does not answer.
 */
export async function sitemapPages(p: SeoProject): Promise<{ origin: string; paths: string[] }> {
  const maps = (g.__siteMaps ??= new Map());
  const had = maps.get(p.id);
  if (had && Date.now() - had.at < 3600_000) return had;
  const origin = `https://${p.domain}`;
  const found = p.store ? { origin, paths: [...new Set(locs(await readXml(`${process.env.SITE_INTERNAL_URL || origin}/sitemap.xml`)).map(pathOf))] } : await publicPages(p.domain);
  if (p.store && !found.paths.length) return { origin, paths: (await publicSitemap()).entries.filter((e) => !e.noindex).map((e) => e.path) };
  // a site without a sitemap is asked again in an hour too: opening the page must not wait for it every time
  maps.set(p.id, { at: Date.now(), ...found });
  return found;
}

/** One worker step for one project: the next few pages never asked about, or asked over a week ago. Throws when Google refuses. */
export async function indexTick(p: SeoProject): Promise<number> {
  if (p.archivedAt || !(await googleReady(p))) return 0;
  const known = await siteDb.select({ path: X.path, at: X.checkedAt }).from(X).where(eq(X.projectId, p.id));
  const fresh = new Set(known.filter((r) => Date.now() - r.at.getTime() < AGAIN_MS).map((r) => r.path));
  const { origin, paths } = await sitemapPages(p);
  const todo = paths.filter((path) => !fresh.has(path)).slice(0, PER_TICK);
  if (!todo.length) return 0;
  try {
    const token = await searchToken();
    for (const path of todo) {
      const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionUrl: `${origin}${path}`, siteUrl: p.gscProperty }),
        signal: AbortSignal.timeout(30_000),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) throw new Error(`Google's index check said: ${data.error?.message ?? res.status}`);
      const row = { ...parseInspection(data), checkedAt: new Date() };
      await siteDb
        .insert(X)
        .values({ projectId: p.id, path, ...row })
        .onConflictDoUpdate({ target: [X.projectId, X.path], set: row });
    }
    if (p.indexError) await patchProject(p.id, { indexError: "" });
  } catch (e) {
    await patchProject(p.id, { indexError: (e as Error).message.slice(0, 300) });
    throw e;
  }
  return todo.length;
}

export interface IndexRow {
  path: string;
  /** null = not asked yet. */
  indexed: boolean | null;
  coverage: string;
  lastCrawl: Date | null;
}

/** Every sitemap page with what Google said: not indexed first, then not asked yet. */
export async function indexOverview(p: SeoProject): Promise<{ rows: IndexRow[]; error: string }> {
  const [{ paths }, known] = await Promise.all([sitemapPages(p), siteDb.select().from(X).where(eq(X.projectId, p.id))]);
  const by = new Map(known.map((k) => [k.path, k]));
  const order = (r: IndexRow) => (r.indexed === false ? 0 : r.indexed === null ? 1 : 2);
  const rows = paths.map((path): IndexRow => {
    const k = by.get(path);
    return { path, indexed: k?.indexed ?? null, coverage: k?.coverage ?? "Not asked yet", lastCrawl: k?.lastCrawl ?? null };
  });
  return { rows: rows.sort((a, b) => order(a) - order(b) || a.path.localeCompare(b.path)), error: p.indexError };
}
