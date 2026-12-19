import "server-only";
import { and, between, desc, eq, gte, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { AI_SEARCH_FROM, parseServiceAccount, signedAssertion, toAiSearchRows, toSearchRows, type GscApiRow, type ServiceAccount } from "./gsc-core";
import { getProject, patchProject, type SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * Google Search Console import (W.9). One Google login (a service account, its key encrypted in site_settings "gsc") opens
 * every property it was added to; each SEO project has its own property, and its rows go to site_search_daily under that
 * project. The worker imports the last days every morning; a newly connected property first gets 16 months of history.
 */

const KEY = "gsc";
const S = siteSchema.siteSearchDaily;

export interface GoogleLogin {
  clientEmail: string;
  /** Encrypted (lib/crypto); never sent to the browser. */
  credentials: string;
}

export async function getGoogle(): Promise<GoogleLogin | null> {
  const [row] = await siteDb.select().from(siteSchema.siteSettings).where(eq(siteSchema.siteSettings.key, KEY));
  const v = row?.value as Partial<GoogleLogin> | undefined;
  return v?.credentials ? { clientEmail: v.clientEmail ?? "", credentials: v.credentials } : null;
}

/** Whether the project's Google numbers come in: the shared login is saved and the project has a property. */
export const googleReady = async (p: SeoProject) => Boolean(p.gscProperty && (await getGoogle()));

/** Saves the shared service account key (encrypted) after Google accepted it. */
export async function saveGoogle(keyJson: string, userId: number, fetchImpl: typeof fetch = fetch): Promise<GoogleLogin> {
  const sa = parseServiceAccount(keyJson);
  await accessToken(sa, fetchImpl);
  const value = { clientEmail: sa.client_email, credentials: encryptSecret(JSON.stringify(sa)) };
  await siteDb
    .insert(siteSchema.siteSettings)
    .values({ key: KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: siteSchema.siteSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  return value;
}

async function accessToken(sa: ServiceAccount, fetchImpl: typeof fetch): Promise<string> {
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion(sa) }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new Error(`Google refused the key: ${data.error_description ?? res.status}`);
  return data.access_token;
}

/** A read-only access token for the saved login (also used by index-check.ts). */
export async function searchToken(fetchImpl: typeof fetch = fetch): Promise<string> {
  const g = await getGoogle();
  if (!g) throw new Error("Connect Google first (SEO › Settings › Google).");
  let key: ServiceAccount;
  try {
    key = JSON.parse(decryptSecret(g.credentials)) as ServiceAccount;
  } catch {
    // another AUTH_SECRET than the one it was saved with (a copy of the live database)
    throw new Error("The saved Google key cannot be read here. Paste it again in SEO › Settings › Google.");
  }
  return accessToken(key, fetchImpl);
}

/** Every Search Console property the login may read (Google's sites.list). */
export async function listProperties(fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const res = await fetchImpl("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: `Bearer ${await searchToken(fetchImpl)}` }, signal: AbortSignal.timeout(15_000) });
  const data = (await res.json().catch(() => ({}))) as { siteEntry?: { siteUrl?: string; permissionLevel?: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`Search Console said: ${data.error?.message ?? res.status}`);
  return (data.siteEntry ?? []).flatMap((s) => (s.siteUrl && s.permissionLevel !== "siteUnverifiedUser" ? [s.siteUrl] : [])).sort();
}

/** One Search Analytics query, paged until Google has no more rows. */
async function query(token: string, property: string, start: string, end: string, fetchImpl: typeof fetch, ai = false): Promise<GscApiRow[]> {
  const what = ai ? { type: "web", scope: "generativeAi", dimensions: ["date", "page", "country", "device"] } : { dimensions: ["date", "page", "query", "country", "device"] };
  const all: GscApiRow[] = [];
  for (let startRow = 0; ; startRow += 25_000) {
    const res = await fetchImpl(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: start, endDate: end, ...what, rowLimit: 25_000, startRow, dataState: "final" }),
      signal: AbortSignal.timeout(60_000),
    });
    const data = (await res.json().catch(() => ({}))) as { rows?: GscApiRow[]; error?: { message?: string } };
    if (!res.ok) throw new Error(res.status === 403 ? `The Google login has no access to ${property}. Add its email (shown in SEO › Settings › Google) as a user of the property in Search Console.` : `Search Console said: ${data.error?.message ?? res.status}`);
    all.push(...(data.rows ?? []));
    if ((data.rows?.length ?? 0) < 25_000 || startRow > 500_000) return all;
  }
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** Imports `from`..`to` for one project (replacing its rows of those days). Returns the rows stored. */
export async function importSearch(p: SeoProject, from: string, to: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  if (!p.gscProperty) throw new Error("Choose the project's Search Console property first.");
  try {
    const rows = toSearchRows(await query(await searchToken(fetchImpl), p.gscProperty, from, to, fetchImpl), p.domain);
    await siteDb.transaction(async (tx) => {
      // the property may have been changed while Google answered: these rows would be another website's
      const [now] = await tx.select({ property: siteSchema.siteSeoProjects.gscProperty }).from(siteSchema.siteSeoProjects).where(eq(siteSchema.siteSeoProjects.id, p.id)).for("update");
      if (now?.property !== p.gscProperty) throw new Error("The Search Console property was changed during the import.");
      await tx.delete(S).where(and(eq(S.projectId, p.id), between(S.day, from, to)));
      for (let i = 0; i < rows.length; i += 2000) await tx.insert(S).values(rows.slice(i, i + 2000).map((r) => ({ projectId: p.id, ...r })));
    });
    await patchProject(p.id, { gscImportedAt: new Date(), gscError: "" });
    return rows.length;
  } catch (e) {
    await patchProject(p.id, { gscError: (e as Error).message.slice(0, 300) });
    throw e;
  }
}

/**
 * Google's AI Overviews and AI Mode, `from`..yesterday (replacing those days): free, with the same login. The first time
 * everything since Google began counting. Its own failure never stops the ordinary import.
 */
export async function importAiSearch(p: SeoProject, fetchImpl: typeof fetch = fetch): Promise<number> {
  const today = dubaiDay();
  const from = p.aiSearchAt ? addDays(today, -5) : AI_SEARCH_FROM;
  const to = addDays(today, -1);
  const G = siteSchema.siteAiSearchDaily;
  const rows = toAiSearchRows(await query(await searchToken(fetchImpl), p.gscProperty, from, to, fetchImpl, true), p.domain);
  await siteDb.transaction(async (tx) => {
    const [now] = await tx.select({ property: siteSchema.siteSeoProjects.gscProperty }).from(siteSchema.siteSeoProjects).where(eq(siteSchema.siteSeoProjects.id, p.id)).for("update");
    if (now?.property !== p.gscProperty) throw new Error("The Search Console property was changed during the import.");
    await tx.delete(G).where(and(eq(G.projectId, p.id), between(G.day, from, to)));
    for (let i = 0; i < rows.length; i += 2000) await tx.insert(G).values(rows.slice(i, i + 2000).map((r) => ({ projectId: p.id, ...r })));
    await tx.update(siteSchema.siteSeoProjects).set({ aiSearchAt: new Date() }).where(eq(siteSchema.siteSeoProjects.id, p.id));
  });
  return rows.length;
}

/** Worker: on first connection, 16 months a month at a time; then every day the last 4 days (Google lags ~2 days). */
export async function dailySearchImport(p: SeoProject): Promise<number> {
  if (!p.gscProperty || p.archivedAt || !(await getGoogle())) return 0;
  const today = dubaiDay();
  if (p.gscBackfilled) return importSearch(p, addDays(today, -4), addDays(today, -1));
  let n = 0;
  for (let end = addDays(today, -1); end > addDays(today, -486); end = addDays(end, -30)) n += await importSearch(p, addDays(end, -29), end);
  if ((await getProject(p.id))?.gscProperty === p.gscProperty) await patchProject(p.id, { gscBackfilled: true });
  return n;
}

// ---------- reading ----------

/** Totals per day, the top queries and the average position, for the Overview. */
export async function searchOverview(p: SeoProject, from: string, to: string) {
  const days = and(eq(S.projectId, p.id), between(S.day, from, to));
  const [daily, top, totals] = await Promise.all([
    siteDb
      .select({ day: S.day, clicks: sql<number>`sum(${S.clicks})::int`, impressions: sql<number>`sum(${S.impressions})::int` })
      .from(S)
      .where(days)
      .groupBy(S.day),
    siteDb
      .select({ query: S.query, clicks: sql<number>`sum(${S.clicks})::int`, impressions: sql<number>`sum(${S.impressions})::int`, position: sql<number>`(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0))::real` })
      .from(S)
      .where(days)
      .groupBy(S.query)
      .orderBy(desc(sql`2`), desc(sql`3`))
      .limit(10),
    siteDb
      .select({ clicks: sql<number>`coalesce(sum(${S.clicks}), 0)::int`, impressions: sql<number>`coalesce(sum(${S.impressions}), 0)::int`, position: sql<number>`(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0))::real` })
      .from(S)
      .where(days),
  ]);
  return { daily, top, totals: totals[0] };
}

/** Last 28 days per query: average position, clicks and impressions (SEO page, keyword positions and opportunities). */
export async function queryStats(p: SeoProject, since = dubaiDay(new Date(Date.now() - 28 * 86400_000))) {
  return siteDb
    .select({
      query: S.query,
      page: sql<string>`(array_agg(${S.page} order by ${S.impressions} desc))[1]`,
      clicks: sql<number>`sum(${S.clicks})::int`,
      impressions: sql<number>`sum(${S.impressions})::int`,
      position: sql<number>`coalesce(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0), 0)::real`,
      /** Impressions on phones and tablets: none at all hints at rank-checking tools (looksAutomated). */
      mobile: sql<number>`coalesce(sum(${S.impressions}) filter (where ${S.device} <> 'desktop'), 0)::int`,
    })
    .from(S)
    .where(and(eq(S.projectId, p.id), gte(S.day, since)))
    .groupBy(S.query);
}

/** Last 28 days per search and page, for searches where several of our pages compete. */
export async function queryPages(p: SeoProject, since = dubaiDay(new Date(Date.now() - 28 * 86400_000))) {
  return siteDb
    .select({ query: S.query, page: S.page, impressions: sql<number>`sum(${S.impressions})::int`, position: sql<number>`coalesce(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0), 0)::real` })
    .from(S)
    .where(and(eq(S.projectId, p.id), gte(S.day, since)))
    .groupBy(S.query, S.page);
}

/** Last 28 days per page: clicks, impressions and click-through rate (pages that need a better title). */
export async function pageStats(p: SeoProject, since = dubaiDay(new Date(Date.now() - 28 * 86400_000))) {
  return siteDb
    .select({
      page: S.page,
      clicks: sql<number>`sum(${S.clicks})::int`,
      impressions: sql<number>`sum(${S.impressions})::int`,
      queries: sql<number>`count(distinct ${S.query})::int`,
      position: sql<number>`coalesce(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0), 0)::real`,
    })
    .from(S)
    .where(and(eq(S.projectId, p.id), gte(S.day, since)))
    .groupBy(S.page);
}

/** One page's queries (post editor). */
export async function queriesForPage(p: SeoProject, path: string, since = dubaiDay(new Date(Date.now() - 90 * 86400_000))) {
  return siteDb
    .select({ query: S.query, clicks: sql<number>`sum(${S.clicks})::int`, impressions: sql<number>`sum(${S.impressions})::int`, position: sql<number>`(sum(${S.position} * ${S.impressions}) / nullif(sum(${S.impressions}), 0))::real` })
    .from(S)
    .where(and(eq(S.projectId, p.id), eq(S.page, path), gte(S.day, since)))
    .groupBy(S.query)
    .orderBy(desc(sql`3`))
    .limit(20);
}
