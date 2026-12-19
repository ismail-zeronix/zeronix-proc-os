import { describe, expect, it } from "vitest";
import { autoTracked, isOurs, isTracked, isUnreadable, NoCredit, OUR_TERMS, parseSerp, postedIds, rankedBody, stillWaiting, taskResult, type DfsResponse } from "@/lib/website/dataforseo-core";
import { competingPages, crawlState, findings, issueCounts, looksAutomated, parseCrawlPages, parseInspection, parseLinkSummary, parseProfile, parseSpeed, type AuditFacts } from "@/lib/website/seo-audit-core";

/** The SEO app: the ranking check from DataForSEO's standard queue, the site check and the "what to do next" list. */

const ok = (result: unknown[]): DfsResponse => ({ status_code: 20000, cost: 0, tasks: [{ status_code: 20000, result }] });
const goto = (n: number) => `https://google.com/goto?url=CAES${n}`;

describe("ranking check", () => {
  it("reads a wrapped Google link from its breadcrumb", () => {
    const r = parseSerp(
      ok([
        {
          items: [
            { type: "organic", rank_group: 1, domain: "irix.ae", url: "https://irix.ae/laptops" },
            { type: "organic", rank_group: 2, domain: "google.com", url: goto(1), breadcrumb: "https://zeronixtech.com › products" },
            { type: "organic", rank_group: 3, domain: "google.com", url: goto(2), breadcrumb: "Shop now" },
          ],
        },
      ]),
      "zeronixtech.com",
    );
    expect(r.position).toBe(2);
    expect(r.top.map((t) => t.domain)).toEqual(["irix.ae", "zeronixtech.com", ""]);
  });

  it("does not save a page where Google hid every link as 'not ranking'", () => {
    const hidden = ok([{ items: [{ type: "organic", rank_group: 1, domain: "google.com", url: goto(1) }] }]);
    expect(() => parseSerp(hidden, "zeronixtech.com")).toThrow("hid every link");
    expect(isUnreadable([{ domain: "google.com" }, { domain: "google.com" }])).toBe(true);
    expect(isUnreadable([{ domain: "google.com" }, { domain: "irix.ae" }])).toBe(false);
    expect(isUnreadable([])).toBe(false);
  });

  it("collects the questions and the AI Overview's sources", () => {
    const r = parseSerp(
      ok([
        {
          items: [
            { type: "ai_overview", references: [{ domain: "www.zeronixtech.com", url: "https://www.zeronixtech.com/guides/x" }], items: [{ references: [{ domain: "irix.ae", url: "https://irix.ae" }] }] },
            { type: "people_also_ask", items: [{ title: "Where can I buy laptops in bulk?", expanded_element: [{ domain: "irix.ae", url: "https://irix.ae/bulk" }] }, { title: "" }] },
            { type: "local_pack" },
          ],
        },
      ]),
      "zeronixtech.com",
    );
    expect(r.position).toBeNull();
    expect(r.aiOverview).toEqual({ cited: true, domains: ["zeronixtech.com", "irix.ae"] });
    expect(r.questions).toEqual([{ question: "Where can I buy laptops in bulk?", domain: "irix.ae", url: "https://irix.ae/bulk" }]);
    expect(r.features).toEqual(["ai_overview", "people_also_ask", "local_pack"]);
  });

  it("knows ordered, waiting and unpaid tasks apart", () => {
    expect(postedIds({ status_code: 20000, tasks: [{ id: "a", status_code: 20100 }, { id: "b", status_code: 40501 }] })).toEqual(["a", null]);
    expect(() => postedIds({ status_code: 20000, tasks: [{ status_code: 40200 }] })).toThrow(NoCredit);
    expect(() => taskResult({ status_code: 20000, tasks: [{ status_code: 40210 }] })).toThrow(NoCredit);
    expect(stillWaiting({ status_code: 20000, tasks: [{ status_code: 40602 }] })).toBe(true);
    expect(stillWaiting(ok([]))).toBe(false);
  });

  it("tracks planned and live keywords and searched ideas, unless the team chose otherwise", () => {
    const k = { status: "idea", priority: 1, volume: 10, tracked: null };
    expect(isTracked(k)).toBe(false); // "bulk broken laptops", 10 a month
    expect(isTracked({ ...k, volume: 70 })).toBe(true);
    expect(isTracked({ ...k, tracked: true })).toBe(true);
    expect(isTracked({ status: "published", priority: 3, volume: 0, tracked: false })).toBe(false);
    expect(autoTracked({ status: "planned", priority: 2, volume: 0 })).toBe(true);
    expect(autoTracked({ status: "planned", priority: 3, volume: 90 })).toBe(false);
  });

  it("keeps the competitor gap to things we sell", () => {
    for (const k of ["laptop price dubai", "hp laptop", "gaming pc", "cisco ip phone", "monitor", "mikrotik router", "cctv camera"]) expect(isOurs(k), k).toBe(true);
    for (const k of ["samsung s26 ultra", "playstation", "charlotte tilbury", "desk chair office", "coffee table", "laptop repair dubai", "used laptops", "fan", "casio watch"]) expect(isOurs(k), k).toBe(false);
    // DataForSEO refuses a regex over 1,000 characters
    expect(OUR_TERMS.join("|").length).toBeLessThan(990);
    expect(rankedBody("irix.ae", 500, OUR_TERMS)[0].filters).toHaveLength(3);
    expect(rankedBody("irix.ae")[0].filters).toHaveLength(1);
  });
});

describe("site check", () => {
  it("lists pages worst first with the problems worth fixing", () => {
    const item = (url: string, over: Record<string, unknown> = {}) => ({ resource_type: "html", url: `https://zeronixtech.com${url}`, status_code: 200, onpage_score: 96.4, meta: { title: "T", content: { plain_text_word_count: 500 } }, checks: {}, ...over });
    const pages = parseCrawlPages(ok([{ items: [item("/ok"), item("/long", { checks: { title_too_long: true, is_https: true } }), item("/dead", { resource_type: "broken", status_code: 404, checks: { is_4xx_code: true } }), item("/dup?page=2", { duplicate_title: true }), { resource_type: "image", url: "https://zeronixtech.com/a.webp" }] }]));
    expect(pages.map((p) => p.path)).toEqual(["/dead", "/dup?page=2", "/long", "/ok"]);
    expect(pages[2]).toMatchObject({ issues: ["title_too_long"], score: 96, words: 500 });
    expect(issueCounts(pages).map((c) => c.key)).toEqual(["is_4xx_code", "duplicate_title", "title_too_long"]);
    expect(crawlState(ok([{ crawl_progress: "finished", crawl_status: { pages_crawled: 403 }, page_metrics: { onpage_score: 97.2 } }]))).toEqual({ finished: true, crawled: 403, score: 97 });
  });

  it("reads speed, links and the Google profile", () => {
    expect(parseSpeed(ok([{ categories: { performance: { score: 0.78 }, seo: { score: 1 } }, audits: { "largest-contentful-paint": { numericValue: 3312 }, "cumulative-layout-shift": { numericValue: 0 } } }]))).toMatchObject({ performance: 78, seo: 100, lcp: 3.3, cls: 0, tbt: null });
    expect(parseLinkSummary(ok([{ rank: 12, backlinks: 40, referring_main_domains: 9 }]))).toMatchObject({ sites: 9, backlinks: 40 });
    expect(parseProfile(ok([{ items: null }]), "zeronixtech.com")).toMatchObject({ found: false });
    const p = parseProfile(ok([{ items: [{ title: "Zeronix", url: "https://zeronix.ae/", phone: "+971", is_claimed: true, total_photos: 9, rating: { value: 5, votes_count: 3 }, work_time: { work_hours: { timetable: { monday: [] } } } }] }]), "zeronixtech.com");
    expect(p.todo).toEqual(["The website link goes to zeronix.ae, not zeronixtech.com.", "Ask every customer for a review after delivery (3 now, aim for 10 or more)."]);
  });

  it("reads Google's index answer", () => {
    expect(parseInspection({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: "2026-12-01T10:00:00Z" } } })).toMatchObject({ indexed: true, coverage: "Submitted and indexed" });
    expect(parseInspection({ inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" } } })).toEqual({ indexed: false, coverage: "Discovered - currently not indexed", lastCrawl: null });
  });
});

describe("what to do next", () => {
  it("spots automated searches and our own pages competing", () => {
    expect(looksAutomated({ impressions: 30, clicks: 0, position: 28, mobile: 0 })).toBe(true);
    expect(looksAutomated({ impressions: 30, clicks: 0, position: 28, mobile: 2 })).toBe(false);
    expect(looksAutomated({ impressions: 41, clicks: 0, position: 9, mobile: 0 })).toBe(false);
    const r = (query: string, page: string, impressions: number) => ({ query, page, impressions, position: 20 });
    const rows = competingPages([r("vc sharjah", "/a", 5), r("vc sharjah", "/b", 9), r("one page", "/a", 50), r("rare", "/a", 1), r("rare", "/b", 9)]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ query: "vc sharjah", impressions: 14, pages: [{ page: "/b" }, { page: "/a" }] });
  });

  it("puts what blocks everything first and says nothing without a reason", () => {
    const fine: AuditFacts = { domain: "zeronix.ae", brand: "Zeronix", connected: true, budgetUsd: 10, lastError: "", aiAnswers: 4, aiFailed: 0, aiNamed: 1, gsc: true, impressions: 500, automated: 0, nearPageOne: 0, competing: 0, indexChecked: 400, notIndexed: 0, emptyCategories: [], crawlErrors: 0, linkingSites: 60, slowPages: 0, profileTodo: [] };
    expect(findings(fine)).toEqual([]);
    const list = findings({ ...fine, budgetUsd: 0, automated: 400, aiAnswers: 0, aiNamed: 0, aiFailed: 32 });
    expect(list.map((f) => f.severity)).toEqual(["error", "warning", "warning"]);
    expect(list[0].title).toContain("budget is $0");
    expect(list[1].title).toContain("80%");
    // a fix opens inside the same project; the shared login opens the shared settings
    expect(findings({ ...fine, gsc: false, crawlErrors: 2 }).map((f) => f.href)).toEqual(["/seo/zeronix.ae/settings", "/seo/zeronix.ae/site-check"]);
    expect(list[0].href).toBe("/seo/settings/dataforseo");
  });
});
