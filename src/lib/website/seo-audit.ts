import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { call, getDfs, ourHost, patchDfs } from "./dataforseo";
import { monthOf, NoCredit, postedIds, taskResult } from "./dataforseo-core";
import { pageStats } from "./gsc";
import {
  crawlBody,
  crawlPagesBody,
  crawlState,
  linkSummaryBody,
  parseCrawlPages,
  parseLinkSummary,
  parseProfile,
  parseSpeed,
  profileBody,
  speedBody,
  type CrawlPage,
  type LinkSummary,
  type ProfileResult,
  type SpeedResult,
} from "./seo-audit-core";
import { dubaiDay } from "./traffic";

/**
 * Website › SEO › Site check (pure parts in seo-audit-core.ts): a crawl of the whole site, the phone speed of the most
 * seen pages, who links to us, and the Google Business Profile. Runs by button or once a month; the worker collects
 * the crawl and runs the speed tests. Every paid call goes through dataforseo.ts `call`, so the monthly budget holds.
 */

const A = siteSchema.siteSeoAudits;
type Kind = "crawl" | "speed" | "links" | "profile";

const running = (kind: Kind) =>
  siteDb
    .select()
    .from(A)
    .where(and(eq(A.kind, kind), eq(A.status, "running")));
const finish = (id: number, patch: Partial<typeof A.$inferInsert>) =>
  siteDb
    .update(A)
    .set({ status: "done", finishedAt: new Date(), ...patch })
    .where(eq(A.id, id));
const fail = (id: number, e: unknown) => finish(id, { status: "failed", error: (e as Error).message.slice(0, 300) });

/** Orders a crawl of the site; false when one is already running. */
export async function startCrawl(): Promise<boolean> {
  if ((await running("crawl")).length) return false;
  const host = ourHost();
  const res = await call("crawl", "/on_page/task_post", crawlBody(host));
  const [taskId] = postedIds(res);
  if (!taskId) {
    taskResult(res); // throws DataForSEO's own message
    throw new Error("DataForSEO did not start the crawl. Try again.");
  }
  await siteDb.insert(A).values({ kind: "crawl", target: host, taskId });
  return true;
}

/** Queues a phone speed test of the home page, the laptops list and the pages Google shows most (6 in all). */
export async function startSpeed(): Promise<number> {
  if ((await running("speed")).length) return 0;
  const seen = (await pageStats()).sort((a, b) => b.impressions - a.impressions).map((p) => p.page);
  const paths = [...new Set(["/", "/products/laptops", ...seen])].slice(0, 6);
  await siteDb.insert(A).values(paths.map((target) => ({ kind: "speed" as const, target })));
  return paths.length;
}

export async function checkLinks(): Promise<LinkSummary> {
  const host = ourHost();
  const data = parseLinkSummary(await call("backlinks", "/backlinks/summary/live", linkSummaryBody(host)));
  await siteDb.insert(A).values({ kind: "links", target: host, status: "done", data: { ...data }, finishedAt: new Date() });
  return data;
}

export async function checkProfile(name: string): Promise<ProfileResult> {
  const data = parseProfile(await call("profile", "/business_data/google/my_business_info/live", profileBody(name)), ourHost());
  await siteDb.insert(A).values({ kind: "profile", target: name, status: "done", data: { ...data }, finishedAt: new Date() });
  return data;
}

/** The worker, every minute: collects a finished crawl (free) and runs queued speed tests one by one. */
export async function runAuditQueue(): Promise<void> {
  for (const c of await running("crawl")) {
    try {
      const state = crawlState(await call("free", `/on_page/summary/${c.taskId}`, undefined));
      if (state.finished) {
        const pages = parseCrawlPages(await call("free", "/on_page/pages", crawlPagesBody(c.taskId)));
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
  for (const s of await running("speed")) {
    try {
      const data = parseSpeed(await call("speed", "/on_page/lighthouse/live/json", speedBody(`https://${ourHost()}${s.target}`)));
      await finish(s.id, { score: data.performance, data: { ...data } });
    } catch (e) {
      await fail(s.id, e);
    }
  }
}

/** Once a month, when DataForSEO is connected with a budget: crawl, speed and link profile (under USD 0.20). */
export async function monthlyAudit(): Promise<boolean> {
  const s = await getDfs();
  const month = monthOf(dubaiDay());
  if (!s?.login || !s.password || !(s.budgetUsd > 0) || s.lastAuditMonth === month) return false;
  await patchDfs({ lastAuditMonth: month }); // marked first: a failing run is not retried every minute
  try {
    await startCrawl();
    await startSpeed();
    await checkLinks();
  } catch (e) {
    if (e instanceof NoCredit) await patchDfs({ lastAuditMonth: s.lastAuditMonth }); // tomorrow again
    throw e;
  }
  return true;
}

// ---------- reading ----------

/**
 * The newest finished result of each kind, what is still running, and the last failure (a week back at most). A newer
 * success of the same kind clears its failure.
 */
export async function auditOverview() {
  const newest = (kind: Kind, n = 1) =>
    siteDb
      .select()
      .from(A)
      .where(and(eq(A.kind, kind), eq(A.status, "done")))
      .orderBy(desc(A.createdAt))
      .limit(n);
  const [crawls, links, profiles, speeds, open, failed] = await Promise.all([
    newest("crawl"),
    newest("links", 2),
    newest("profile"),
    newest("speed", 30),
    siteDb.select({ kind: A.kind, data: A.data }).from(A).where(eq(A.status, "running")),
    siteDb.select({ kind: A.kind, error: A.error, at: A.createdAt }).from(A).where(eq(A.status, "failed")).orderBy(desc(A.createdAt)).limit(1),
  ]);
  const speed = new Map<string, { path: string; at: Date; result: SpeedResult }>();
  for (const r of speeds) if (!speed.has(r.target)) speed.set(r.target, { path: r.target, at: r.createdAt, result: r.data as unknown as SpeedResult });
  const crawling = open.find((o) => o.kind === "crawl");
  const last = failed[0];
  const since = { crawl: crawls[0], links: links[0], profile: profiles[0], speed: speeds[0] };
  return {
    crawl: crawls[0] ? { at: crawls[0].createdAt, score: crawls[0].score, pages: (crawls[0].data.pages as CrawlPage[] | undefined) ?? [] } : null,
    links: links[0] ? { at: links[0].createdAt, result: links[0].data as unknown as LinkSummary, before: links[1] ? (links[1].data as unknown as LinkSummary) : null } : null,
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
