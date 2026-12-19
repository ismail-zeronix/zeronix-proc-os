import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { keywordsFromCsv } from "./keyword-csv";
import { postPath } from "./post-parse";
import type { SeoProject } from "./seo-projects";

/**
 * A project's SEO plan (SEO › Keywords): keywords grouped in clusters, each aimed at one page and given a date. On the
 * shop's own site a keyword whose target page is a published post counts as published, whatever its own status says; the
 * posts, industries and categories of another site are not known here, so those only have page addresses.
 */

const K = siteSchema.siteKeywords;

/** Imports a CSV (our research file or a Keyword Planner export). An existing keyword is updated, not duplicated. */
export async function importKeywords(p: SeoProject, text: string): Promise<{ added: number; updated: number; skipped: number }> {
  const { rows, skipped } = keywordsFromCsv(text);
  if (!rows.length) return { added: 0, updated: 0, skipped };
  const [industries, categories, posts] = p.store
    ? await Promise.all([
        siteDb.select({ id: siteSchema.siteIndustries.id, slug: siteSchema.siteIndustries.slug }).from(siteSchema.siteIndustries),
        siteDb.select({ id: siteSchema.siteCategories.id, slug: siteSchema.siteCategories.slug }).from(siteSchema.siteCategories),
        siteDb.select({ id: siteSchema.sitePosts.id, slug: siteSchema.sitePosts.slug, type: siteSchema.sitePosts.type }).from(siteSchema.sitePosts),
      ])
    : [[], [], []];
  const existing = new Map(
    (
      await siteDb
        .select({ id: K.id, keyword: K.keyword, market: K.market })
        .from(K)
        .where(and(eq(K.projectId, p.id), inArray(sql`lower(${K.keyword})`, rows.map((r) => r.keyword))))
    ).map((r) => [`${r.keyword.toLowerCase()}|${r.market}`, r.id]),
  );
  let added = 0;
  let updated = 0;
  await siteDb.transaction(async (tx) => {
    for (const r of rows) {
      const post = posts.find((x) => postPath(x.type, x.slug) === r.target);
      const values = {
        projectId: p.id,
        keyword: r.keyword,
        market: r.market,
        cluster: r.cluster,
        intent: r.intent,
        industryId: industries.find((x) => x.slug === r.industry)?.id ?? null,
        categoryId: categories.find((x) => x.slug === r.category)?.id ?? null,
        priority: r.priority,
        volume: r.volume,
        difficulty: r.difficulty,
        source: "csv" as const,
        targetPostId: post?.id ?? null,
        targetPath: r.target,
        status: r.status,
        plannedFor: r.plannedFor,
        notes: r.notes,
        updatedAt: new Date(),
      };
      const id = existing.get(`${r.keyword}|${r.market}`);
      if (id) {
        await tx.update(K).set(values).where(eq(K.id, id));
        updated++;
      } else {
        await tx.insert(K).values(values);
        added++;
      }
    }
  });
  return { added, updated, skipped };
}

export type KeywordStatus = "idea" | "planned" | "writing" | "draft" | "published";

export interface KeywordView {
  id: number;
  keyword: string;
  market: string;
  cluster: string;
  intent: string;
  industry: string | null;
  priority: number;
  volume: number | null;
  difficulty: number | null;
  targetPath: string;
  targetTitle: string | null;
  /** The post's own state wins: a published target page makes the keyword published. */
  status: KeywordStatus;
  plannedFor: string | null;
  /** Chosen for the weekly ranking check: yes, no, or null = the automatic rule. */
  tracked: boolean | null;
  notes: string;
}

export async function listKeywords(project: SeoProject): Promise<KeywordView[]> {
  const P = siteSchema.sitePosts;
  const rows = await siteDb
    .select({ k: K, industry: siteSchema.siteIndustries.name, postTitle: P.title, postStatus: P.status, postSlug: P.slug, postType: P.type })
    .from(K)
    .leftJoin(siteSchema.siteIndustries, eq(siteSchema.siteIndustries.id, K.industryId))
    .leftJoin(P, eq(P.id, K.targetPostId))
    .where(eq(K.projectId, project.id))
    .orderBy(asc(K.priority), asc(K.cluster), asc(K.keyword));
  // a target path may name a post uploaded after the import: match it by path too
  const loose = rows.filter((r) => project.store && !r.k.targetPostId && r.k.targetPath).map((r) => r.k.targetPath.split("/").pop()!);
  const late = loose.length ? await siteDb.select({ slug: P.slug, type: P.type, title: P.title, status: P.status }).from(P).where(inArray(P.slug, loose)) : [];
  return rows.map(({ k, industry, postTitle, postStatus }) => {
    const post = postTitle ? { title: postTitle, status: postStatus } : late.find((p) => postPath(p.type, p.slug) === k.targetPath);
    const status: KeywordStatus = post?.status === "published" ? "published" : post && k.status !== "published" && ["idea", "planned", "writing"].includes(k.status) ? "draft" : k.status;
    return {
      id: k.id,
      keyword: k.keyword,
      market: k.market,
      cluster: k.cluster || "Not grouped",
      intent: k.intent,
      industry,
      priority: k.priority,
      volume: k.volume,
      difficulty: k.difficulty,
      targetPath: k.targetPath,
      targetTitle: post?.title ?? null,
      status,
      plannedFor: k.plannedFor,
      tracked: k.tracked,
      notes: k.notes,
    };
  });
}

export async function setKeywordStatus(p: SeoProject, id: number, status: KeywordStatus, plannedFor: string | null) {
  await siteDb.update(K).set({ status, plannedFor, updatedAt: new Date() }).where(and(eq(K.projectId, p.id), eq(K.id, id)));
}

/** Puts a keyword in the weekly Google ranking check, or takes it out. */
export async function setKeywordTracked(p: SeoProject, id: number, tracked: boolean) {
  await siteDb.update(K).set({ tracked, updatedAt: new Date() }).where(and(eq(K.projectId, p.id), eq(K.id, id)));
}

/** Adds searches Google already shows us for, aimed at the page it shows; ones already planned are skipped. */
export async function addSearches(p: SeoProject, list: { query: string; page: string }[]): Promise<number> {
  if (!list.length) return 0;
  const added = await siteDb
    .insert(K)
    .values(list.map((x) => ({ projectId: p.id, market: p.market, keyword: x.query.toLowerCase(), cluster: "From Google searches", priority: 2, source: "gsc" as const, status: "planned" as const, targetPath: x.page })))
    .onConflictDoNothing()
    .returning({ id: K.id });
  return added.length;
}

export async function deleteKeyword(p: SeoProject, id: number) {
  await siteDb.delete(K).where(and(eq(K.projectId, p.id), eq(K.id, id)));
}
