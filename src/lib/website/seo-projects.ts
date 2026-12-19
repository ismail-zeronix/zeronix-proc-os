import "server-only";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { siteDb, siteDbReachable, siteSchema } from "@/db/site";
import { hostOf, type DfsGapRow } from "./dataforseo-core";
import { cleanDomain, propertyFits } from "./seo-projects-core";

/**
 * The websites of the SEO app, one project each (site_seo_projects). Every SEO function takes the project it works for.
 * What stays shared is the DataForSEO login and its one monthly budget, and the Google login (site_settings).
 */

const P = siteSchema.siteSeoProjects;

/** The shop's own website, also on a local copy (never "localhost"). */
export const storeHost = () => {
  const host = hostOf(process.env.SITE_PUBLIC_URL || "");
  return host.includes(".") && !/^[\d.]+$/.test(host) ? host : "zeronixtech.com";
};

export interface SeoProject {
  id: number;
  domain: string;
  name: string;
  brandWords: string[];
  market: string;
  terms: string[];
  competitors: string[];
  gscProperty: string;
  gscImportedAt: Date | null;
  gscError: string;
  gscBackfilled: boolean;
  indexError: string;
  autoChecks: boolean;
  lastRankWeek: string | null;
  lastAiMonth: string | null;
  lastAuditMonth: string | null;
  lastLinkWeek: string | null;
  linksAt: Date | null;
  aiSearchAt: Date | null;
  bingAt: Date | null;
  bingError: string;
  gap: { at: string; rows: DfsGapRow[] } | null;
  spendMonth: string;
  spendUsd: number;
  archivedAt: Date | null;
  /** The website this portal runs: its posts, categories and products are known here. */
  store: boolean;
}

const view = (r: typeof P.$inferSelect): SeoProject => ({ ...r, store: r.domain === storeHost() });

/** Active projects, oldest first (the shop's own site), or the archived ones. */
export async function listProjects(archived = false): Promise<SeoProject[]> {
  const rows = await siteDb
    .select()
    .from(P)
    .where(archived ? sql`${P.archivedAt} is not null` : isNull(P.archivedAt))
    .orderBy(asc(P.id));
  return rows.map(view);
}

export async function getProject(id: number): Promise<SeoProject | null> {
  const [r] = await siteDb.select().from(P).where(eq(P.id, id));
  return r ? view(r) : null;
}

/** By the domain in the address; archived projects open too (read only in practice: nothing runs for them). One read per request. */
export const projectByDomain = cache(async (domain: string): Promise<SeoProject | null> => {
  const [r] = await siteDb.select().from(P).where(eq(P.domain, domain.toLowerCase()));
  return r ? view(r) : null;
});

/** The shop's own project, for the search numbers on Website's overview and in the post editor. */
export const storeProject = () => projectByDomain(storeHost());

export async function patchProject(id: number, patch: Partial<typeof P.$inferInsert>) {
  await siteDb.update(P).set(patch).where(eq(P.id, id));
}

export interface ProjectInput {
  name: string;
  brandWords: string[];
  market: string;
  terms: string[];
  competitors: string[];
}

/** A new project starts empty, with its own checks off. */
export async function createProject(domain: string, input: ProjectInput): Promise<SeoProject> {
  const clean = cleanDomain(domain);
  if (!clean) throw new Error("Enter the website as zeronix.ae or https://www.zeronix.ae.");
  const [had] = await siteDb.select().from(P).where(eq(P.domain, clean));
  if (had) throw new Error(had.archivedAt ? `${clean} is an archived project. Restore it in its settings.` : `${clean} is already a project.`);
  const [made] = await siteDb.insert(P).values({ domain: clean, ...input }).returning();
  return view(made);
}

/** Connects (or, with "", disconnects) a Search Console property. Another property means other numbers: the saved Google rows go and are read again. */
export async function setProperty(project: SeoProject, property: string): Promise<{ changed: boolean }> {
  const next = property.trim();
  if (next === project.gscProperty) return { changed: false };
  if (next && !propertyFits(next, project.domain)) throw new Error(`That property is for another website, not ${project.domain}.`);
  if (next) {
    const [other] = await siteDb
      .select({ domain: P.domain })
      .from(P)
      .where(and(eq(P.gscProperty, next), ne(P.id, project.id)));
    if (other) throw new Error(`That property belongs to the project ${other.domain}.`);
  }
  await siteDb.transaction(async (tx) => {
    await tx.update(P).set({ gscProperty: next, gscError: "", indexError: "", ...(next ? { gscImportedAt: null, gscBackfilled: false, aiSearchAt: null } : {}) }).where(eq(P.id, project.id));
    if (next) {
      await tx.delete(siteSchema.siteAiSearchDaily).where(eq(siteSchema.siteAiSearchDaily.projectId, project.id));
      await tx.delete(siteSchema.siteSearchDaily).where(eq(siteSchema.siteSearchDaily.projectId, project.id));
      await tx.delete(siteSchema.sitePageIndex).where(eq(siteSchema.sitePageIndex.projectId, project.id));
    }
  });
  return { changed: true };
}

/** Archiving stops every check and import and keeps the data. The shop's own site always stays. */
export async function setArchived(project: SeoProject, archived: boolean) {
  if (archived && project.store) throw new Error("This is the shop's own website; Website and the post editor read its numbers.");
  await patchProject(project.id, { archivedAt: archived ? new Date() : null });
}

/** The worker's loop: every active project in turn; one that fails is logged and never stops the others. */
export async function eachProject(what: string, fn: (p: SeoProject) => Promise<unknown>): Promise<void> {
  for (const p of await listProjects())
    try {
      await fn(p);
    } catch (e) {
      console.error(`[seo] ${what} for ${p.domain} failed:`, (e as Error).message);
    }
}

/** Is the database behind the SEO app up? (pages outside lib/website never open it themselves) */
export const seoDbReachable = siteDbReachable;

/** Where the project's website lives, for links from its lists. */
export const siteUrl = (p: SeoProject) => (p.store && process.env.SITE_PUBLIC_URL) || `https://${p.domain}`;
