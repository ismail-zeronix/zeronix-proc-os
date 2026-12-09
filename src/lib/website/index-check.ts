import "server-only";
import { eq } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { ourHost } from "./dataforseo";
import { getGsc, searchToken } from "./gsc";
import { pathOf } from "./gsc-core";
import { parseInspection } from "./seo-audit-core";
import { publicSitemap } from "./site-posts";

/**
 * Is each page in Google? Search Console's URL Inspection (free, 2,000 a day) asked for every page of the sitemap, a
 * few a minute by the worker, again after a week. Shown in Website › SEO › Searches › In Google.
 */

const X = siteSchema.sitePageIndex;
const KEY = "index_check";
const PER_TICK = 8;
const AGAIN_MS = 7 * 86400_000;
const g = globalThis as unknown as { __siteMapPaths?: { at: number; paths: string[] } };

/** Every page offered to Google: the site's own sitemap.xml, or the portal's page list when the site does not answer. */
export async function sitemapPaths(): Promise<string[]> {
  if (g.__siteMapPaths && Date.now() - g.__siteMapPaths.at < 3600_000) return g.__siteMapPaths.paths;
  const xml = await fetch(`${process.env.SITE_INTERNAL_URL || `https://${ourHost()}`}/sitemap.xml`, { signal: AbortSignal.timeout(10_000), cache: "no-store" })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  const found = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => pathOf(m[1]));
  if (!found.length) return (await publicSitemap()).entries.filter((e) => !e.noindex).map((e) => e.path);
  const paths = [...new Set(found)];
  g.__siteMapPaths = { at: Date.now(), paths };
  return paths;
}

async function setError(error: string) {
  const S = siteSchema.siteSettings;
  const value = { error, at: new Date().toISOString() };
  await siteDb.insert(S).values({ key: KEY, value }).onConflictDoUpdate({ target: S.key, set: { value, updatedAt: new Date() } });
}

/** One worker step: the next few pages never asked about, or asked over a week ago. Throws when Google refuses. */
export async function indexTick(): Promise<number> {
  const cfg = await getGsc();
  if (!cfg?.credentials) return 0;
  const known = await siteDb.select({ path: X.path, at: X.checkedAt }).from(X);
  const fresh = new Set(known.filter((r) => Date.now() - r.at.getTime() < AGAIN_MS).map((r) => r.path));
  const todo = (await sitemapPaths()).filter((p) => !fresh.has(p)).slice(0, PER_TICK);
  if (!todo.length) return 0;
  try {
    const token = await searchToken(cfg);
    for (const path of todo) {
      const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionUrl: `https://${ourHost()}${path}`, siteUrl: cfg.property }),
        signal: AbortSignal.timeout(30_000),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) throw new Error(`Google's index check said: ${data.error?.message ?? res.status}`);
      const row = { ...parseInspection(data), checkedAt: new Date() };
      await siteDb.insert(X).values({ path, ...row }).onConflictDoUpdate({ target: X.path, set: row });
    }
    await setError("");
  } catch (e) {
    await setError((e as Error).message.slice(0, 300));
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
export async function indexOverview(): Promise<{ rows: IndexRow[]; error: string }> {
  const [paths, known, [err]] = await Promise.all([
    sitemapPaths(),
    siteDb.select().from(X),
    siteDb.select().from(siteSchema.siteSettings).where(eq(siteSchema.siteSettings.key, KEY)),
  ]);
  const by = new Map(known.map((k) => [k.path, k]));
  const order = (r: IndexRow) => (r.indexed === false ? 0 : r.indexed === null ? 1 : 2);
  const rows = paths.map((path): IndexRow => {
    const k = by.get(path);
    return { path, indexed: k?.indexed ?? null, coverage: k?.coverage ?? "Not asked yet", lastCrawl: k?.lastCrawl ?? null };
  });
  return { rows: rows.sort((a, b) => order(a) - order(b) || a.path.localeCompare(b.path)), error: String((err?.value as { error?: string } | undefined)?.error ?? "") };
}
