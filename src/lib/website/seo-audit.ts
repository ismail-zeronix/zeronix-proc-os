import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { call, getDfs } from "./dataforseo";
import { monthOf, NoCredit, postedIds, taskResult } from "./dataforseo-core";
import { pageStats } from "./gsc";
import {
  crawlBody,
  crawlPagesBody,
  crawlState,
  parseCrawlPages,
  parseProfile,
  parseSpeed,
  profileBody,
  speedBody,
  type CrawlPage,
  type ProfileResult,
  type SpeedResult,
} from "./seo-audit-core";
import { sitemapPages } from "./index-check";
import { getProject, patchProject, type SeoProject } from "./seo-projects";
import { dubaiDay } from "./traffic";

/**
 * SEO › Site check (pure parts in seo-audit-core.ts): a crawl of the whole site, the phone speed of the most
 * seen pages, and the Google Business Profile. Runs by button or once a month; the worker collects the crawl and runs
 * the speed tests. Every paid call goes through dataforseo.ts `call`, so the monthly budget holds. The links to the site
 * have their own file (backlinks.ts).
 */

const A = siteSchema.siteSeoAudits;
const J = siteSchema.siteSeoProjects;
type Kind = "crawl" | "speed" | "profile";

const running = (p: SeoProject, kind: Kind) =>
  siteDb
    .select({ id: A.id })
    .from(A)
    .where(and(eq(A.projectId, p.id), eq(A.kind, kind), eq(A.status, "running")));
/** What waits for the worker, over all active projects. */
const waiting = (kind: Kind) =>
  siteDb
    .select({ id: A.id, projectId: A.projectId, domain: J.domain, target: A.target, taskId: A.taskId, createdAt: A.createdAt })
    .from(A)
    .innerJoin(J, eq(J.id, A.projectId))
    .where(and(eq(A.kind, kind), eq(A.status, "running"), isNull(J.archivedAt)));
const finish = (id: number, patch: Partial<typeof A.$inferInsert>) =>
  siteDb
    .update(A)
    .set({ status: "done", finishedAt: new Date(), ...patch })
    .where(eq(A.id, id));
const fail = (id: number, e: unknown) => finish(id, { status: "failed", error: (e as Error).message.slice(0, 300) });

/** Orders a crawl of the site; false when one is already running. */
export async function startCrawl(p: SeoProject): Promise<boolean> {
  if ((await running(p, "crawl")).length) return false;
  const res = await call(p.id, "crawl", "/on_page/task_post", crawlBody(p.domain));
  const [taskId] = postedIds(res);
  if (!taskId) {
    taskResult(res); // throws DataForSEO's own message
    throw new Error("DataForSEO did not start the crawl. Try again.");
  }
  await siteDb.insert(A).values({ projectId: p.id, kind: "crawl", target: p.domain, taskId });
  return true;
}

/** Queues a phone speed test of the home page, the shop's laptops list and the pages Google shows most (6 in all). */
export async function startSpeed(p: SeoProject): Promise<number> {
  if ((await running(p, "speed")).length) return 0;
  const seen = (await pageStats(p)).sort((a, b) => b.impressions - a.impressions).map((s) => s.page);
  const paths = [...new Set(["/", ...(p.store ? ["/products/laptops"] : []), ...seen])].slice(0, 6);
  await siteDb.insert(A).values(paths.map((target) => ({ projectId: p.id, kind: "speed" as const, target })));
  return paths.length;
}

export async function checkProfile(p: SeoProject, name: string): Promise<ProfileResult> {
  const data = parseProfile(await call(p.id, "profile", "/business_data/google/my_business_info/live", profileBody(name, p.market)), p.domain);
  await siteDb.insert(A).values({ projectId: p.id, kind: "profile", target: name, status: "done", data: { ...data }, finishedAt: new Date() });
  return data;
}

/** The worker, every minute: collects a finished crawl (free) and runs queued speed tests one by one. */
export async function runAuditQueue(): Promise<void> {
  for (const c of await waiting("crawl")) {
    try {
      const state = crawlState(await call(c.projectId, "free", `/on_page/summary/${c.taskId}`, undefined));
      if (state.finished) {
        const pages = parseCrawlPages(await call(c.projectId, "free", "/on_page/pages", crawlPagesBody(c.taskId)));
        await finish(c.id, { score: state.score, data: { pages } });
      } else
        await siteDb
          .update(A)
          .set({ data: { crawled: state.crawled } })
          .where(eq(A.id, c.id));
    } catch (e) {
      // not listed yet, or a network hiccup: tried again every minute for a day
      if (Date.now() - c.createdAt.getTime() > 86400_000) await fail(c.id, e);
    }
  }
  for (const s of await waiting("speed")) {
    try {
      const project = await getProject(s.projectId);
      const origin = project ? (await sitemapPages(project)).origin : `https://${s.domain}`;
      const data = parseSpeed(await call(s.projectId, "speed", "/on_page/lighthouse/live/json", speedBody(`${origin}${s.target}`)));
      await finish(s.id, { score: data.performance, data: { ...data } });
    } catch (e) {
      await fail(s.id, e);
    }
  }
}

/** Once a month for a project with its checks on, when DataForSEO is connected with a budget: crawl and speed (under USD 0.15). */
export async function monthlyAudit(p: SeoProject): Promise<boolean> {
  if (!p.autoChecks || p.archivedAt) return false;
  const s = await getDfs();
  const month = monthOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || p.lastAuditMonth === month) return false;
  await patchProject(p.id, { lastAuditMonth: month }); // marked first: a failing run is not retried every minute
  try {
    await startCrawl(p);
    await startSpeed(p);
  } catch (e) {
    if (e instanceof NoCredit) await patchProject(p.id, { lastAuditMonth: p.lastAuditMonth }); // tomorrow again
    throw e;
  }
  return true;
}

// ---------- reading ----------

/**
 * The newest finished result of each kind, what is still running, and the last failure (a week back at most). A newer
 * success of the same kind clears its failure.
 */
export async function auditOverview(p: SeoProject) {
  const newest = (kind: Kind, n = 1) =>
    siteDb
      .select()
      .from(A)
      .where(and(eq(A.projectId, p.id), eq(A.kind, kind), eq(A.status, "done")))
      .orderBy(desc(A.createdAt))
      .limit(n);
  const [crawls, profiles, speeds, open, failed] = await Promise.all([
    newest("crawl"),
    newest("profile"),
    newest("speed", 30),
    siteDb.select({ kind: A.kind, data: A.data }).from(A).where(and(eq(A.projectId, p.id), eq(A.status, "running"))),
    siteDb.select({ kind: A.kind, error: A.error, at: A.createdAt }).from(A).where(and(eq(A.projectId, p.id), eq(A.status, "failed"))).orderBy(desc(A.createdAt)).limit(1),
  ]);
  const speed = new Map<string, { path: string; at: Date; result: SpeedResult }>();
  for (const r of speeds) if (!speed.has(r.target)) speed.set(r.target, { path: r.target, at: r.createdAt, result: r.data as unknown as SpeedResult });
  const crawling = open.find((o) => o.kind === "crawl");
  const last = failed[0];
  const since = { crawl: crawls[0], links: undefined, profile: profiles[0], speed: speeds[0] };
  return {
    crawl: crawls[0] ? { at: crawls[0].createdAt, score: crawls[0].score, pages: (crawls[0].data.pages as CrawlPage[] | undefined) ?? [] } : null,
    profile: profiles[0] ? { at: profiles[0].createdAt, name: profiles[0].target, result: profiles[0].data as unknown as ProfileResult } : null,
    speed: [...speed.values()],
    /** Pages read so far by a running crawl, null = none running. */
    crawling: crawling ? Number(crawling.data.crawled ?? 0) : null,
    speedRunning: open.filter((o) => o.kind === "speed").length,
    failed: last && Date.now() - last.at.getTime() < 7 * 86400_000 && !((since[last.kind]?.createdAt ?? 0) > last.at) ? last : null,
  };
}

/** Published categories with nothing published in them or their sub-categories (kept out of Google). */
export async function emptyCategories(): Promise<string[]> {
  const C = siteSchema.siteCategories;
  const P = siteSchema.siteProducts;
  const [cats, full] = await Promise.all([
    siteDb.select({ id: C.id, name: C.name, parentId: C.parentId }).from(C).where(eq(C.status, "published")),
    siteDb.selectDistinct({ id: P.categoryId }).from(P).where(eq(P.status, "published")),
  ]);
  const stocked = new Set(full.map((f) => f.id));
  return cats.filter((c) => !stocked.has(c.id) && !cats.some((x) => x.parentId === c.id && stocked.has(x.id))).map((c) => c.name);
}
