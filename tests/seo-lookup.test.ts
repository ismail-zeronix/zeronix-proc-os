import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DfsResponse } from "@/lib/website/dataforseo-core";
import { ease, fromIdea, isFresh, isQuestion, keywordInfo, parseMatching, parseOverview, parseRelated, parseResults, parseSiteKeywords, parseSitePages } from "@/lib/website/seo-lookup-core";

vi.mock("server-only", () => ({}));

/** SEO › Look up a site and Keyword research, against DataForSEO's documented answers. */

const answer = (result: unknown, cost = 0.01): DfsResponse => ({ status_code: 20000, cost, tasks: [{ status_code: 20000, result: [result] }] });

/** A keyword as in docs.dataforseo.com/v3/dataforseo_labs/google/keyword_suggestions/live. */
const word = (keyword: string, volume: number | null, more: Record<string, unknown> = {}) => ({
  se_type: "google",
  keyword,
  location_code: 2784,
  language_code: "en",
  keyword_info: {
    competition: 0.42,
    competition_level: "MEDIUM",
    cpc: 5.98,
    search_volume: volume,
    monthly_searches: [
      { year: 2026, month: 11, search_volume: 450 },
      { year: 2026, month: 10, search_volume: 368 },
    ],
  },
  keyword_properties: { keyword_difficulty: 23, detected_language: "en" },
  search_intent_info: { main_intent: "commercial", foreign_intent: null },
  avg_backlinks_info: { backlinks: 6835.7, referring_domains: 110.3, referring_main_domains: 95.6 },
  ...more,
});
const metrics = { organic: { pos_1: 11, pos_2_3: 28, pos_4_10: 100, pos_11_20: 135, etv: 3055.74, count: 1788, estimated_paid_traffic_cost: 15078.99, is_new: 661, is_up: 757, is_down: 418, is_lost: 547 } };

describe("a keyword", () => {
  it("is read the same way everywhere", () => {
    expect(keywordInfo(word("MikroTik Router", 720))).toEqual({
      keyword: "mikrotik router",
      volume: 720,
      difficulty: 23,
      cpcUsd: 5.98,
      competition: 42,
      intent: "commercial",
      linksNeeded: 96,
      trend: [
        { month: "2026-10", volume: 368 },
        { month: "2026-11", volume: 450 },
      ],
    });
    expect(keywordInfo({ keyword: "x", keyword_info: null })).toMatchObject({ volume: null, difficulty: null, trend: [] });
    expect(keywordInfo(null)).toBeNull();
  });

  it("from Google Ads gets its months by counting back", () => {
    const k = fromIdea({ keyword: "router oman", volume: 50, competition: "LOW", competitionIndex: 12, cpcUsd: 1.5, highBidUsd: null, trend: [10, 20, 30] }, "2026-01");
    expect(k).toMatchObject({ competition: 12, difficulty: null, trend: [{ month: "2025-10", volume: 10 }, { month: "2025-11", volume: 20 }, { month: "2025-12", volume: 30 }] });
  });

  it("is put in words", () => {
    expect([ease(12), ease(45), ease(80), ease(null)]).toEqual(["Easy", "Medium", "Hard", ""]);
    expect(["how to reset mikrotik", "what is poe", "cisco vs mikrotik", "mikrotik router price", "wireless canopy"].map(isQuestion)).toEqual([true, true, true, false, false]);
    expect([isFresh(new Date(Date.now() - 6 * 86400_000)), isFresh(new Date(Date.now() - 8 * 86400_000))]).toEqual([true, false]);
  });
});

describe("another website", () => {
  it("has totals, or zeros when nothing ranks", () => {
    expect(parseOverview(answer({ items: [{ metrics }] }))).toEqual({ visits: 3056, worthUsd: 15079, keywords: 1788, top3: 39, top10: 139, fresh: 661, up: 757, down: 418, lost: 547 });
    expect(parseOverview(answer({ items: null }))).toMatchObject({ visits: 0, keywords: 0 });
  });

  it("has searches, each once with its best position, and pages", () => {
    const ranked = (keyword: string, rank: number, etv: number) => ({ keyword_data: word(keyword, 100), ranked_serp_element: { serp_item: { type: "organic", rank_group: rank, rank_absolute: rank + 2, url: `https://irix.ae/${rank}`, etv } } });
    expect(parseSiteKeywords(answer({ items: [ranked("laptop dubai", 9, 12.4), ranked("laptop dubai", 4, 30.2), ranked("monitor", 1, 99.9)] }))).toMatchObject([
      { keyword: "laptop dubai", position: 4, url: "https://irix.ae/4", visits: 30, volume: 100 },
      { keyword: "monitor", position: 1, visits: 100 },
    ]);
    expect(parseSitePages(answer({ items: [{ page_address: "https://irix.ae/laptops", metrics }, { page_address: null }] }))).toEqual([{ url: "https://irix.ae/laptops", visits: 3056, keywords: 1788, top10: 139 }]);
  });
});

describe("keyword research", () => {
  it("lists longer and related searches without the keyword itself", () => {
    const m = parseMatching(answer({ seed_keyword: "router", seed_keyword_data: word("router", 900), items: [word("wifi router", 300), word("5g router", 500), word("router", 900), word("wifi router", 300)] }), "router");
    expect(m.seed?.volume).toBe(900);
    expect(m.rows.map((r) => r.keyword)).toEqual(["5g router", "wifi router"]);
    // a seed nobody searches comes back as null
    expect(parseMatching(answer({ seed_keyword: "qwx", seed_keyword_data: null, items: null }), "qwx")).toEqual({ seed: null, rows: [] });
    expect(parseRelated(answer({ items: [{ keyword_data: word("router", 900), depth: 0 }, { keyword_data: word("mesh wifi", 80), depth: 1 }] }), "router")).toMatchObject({ seed: { keyword: "router" }, rows: [{ keyword: "mesh wifi" }] });
  });

  it("reads page one, also where Google hides the address", () => {
    const r = parseResults(
      answer({
        items: [
          { type: "ai_overview", items: [] },
          { type: "organic", rank_group: 1, rank_absolute: 2, domain: "www.microless.com", url: "https://www.microless.com/r", title: "Routers" },
          { type: "organic", rank_group: 2, rank_absolute: 3, domain: "google.com", url: "https://www.google.com/goto?url=abc", breadcrumb: "https://irix.ae › routers", title: "Irix" },
          { type: "people_also_ask", items: [{ type: "people_also_ask_element", title: "Is MikroTik good?", expanded_element: [{ domain: "reddit.com", url: "https://reddit.com/x" }] }] },
        ],
      }),
    );
    expect(r.results).toEqual([
      { position: 1, domain: "microless.com", url: "https://www.microless.com/r", title: "Routers" },
      { position: 2, domain: "irix.ae", url: "", title: "Irix" },
    ]);
    expect(r.asked).toEqual([{ question: "Is MikroTik good?", domain: "reddit.com", url: "https://reddit.com/x" }]);
    expect(r.features).toEqual(["ai_overview", "people_also_ask"]);
  });
});

/** Answers by the end of the address. */
const sample = (answers: Record<string, DfsResponse>) => {
  const asked: string[] = [];
  return {
    asked,
    asker: {
      room: async () => true,
      ask: async (_kind: string, path: string) => {
        asked.push(path);
        const key = Object.keys(answers).find((k) => path.includes(k));
        if (!key) throw new Error("This task is not available");
        return answers[key];
      },
    },
  };
};

describe("asking", () => {
  it("does not pay for the searches of a website that has none", async () => {
    const { askSite } = await import("@/lib/website/seo-lookup");
    const { asker, asked } = sample({ domain_rank_overview: answer({ items: [] }) });
    expect(await askSite("new.example", "AE", asker)).toMatchObject({ keywords: [], pages: [] });
    expect(asked).toHaveLength(1);
  });

  it("uses Google Ads in a country Labs does not cover, and keeps going when one part fails", async () => {
    const { askKeyword } = await import("@/lib/website/seo-lookup");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const idea = (keyword: string, search_volume: number) => ({ keyword, search_volume, competition: "LOW", competition_index: 10, cpc: 1, monthly_searches: [] });
    const { asker, asked } = sample({ keywords_for_keywords: { status_code: 20000, cost: 0.09, tasks: [{ status_code: 20000, result: [idea("router", 100), idea("wifi router", 90), idea("mesh wifi", 20)] }] } });
    const r = await askKeyword("router", "OM", "2026-12-19", asker);
    expect(r).toMatchObject({ seed: { volume: 100 }, matching: [{ keyword: "wifi router" }], related: [{ keyword: "mesh wifi" }], results: [] });
    expect(asked).toEqual(["/keywords_data/google_ads/keywords_for_keywords/live", "/serp/google/organic/live/advanced"]);
    quiet.mockRestore();
  });
});

describe.skipIf(!process.env.SITE_DATABASE_URL)("saved lookups", () => {
  const tag = `lookup ${Date.now()}`;
  const domain = `lookup-${Date.now()}.example`;
  let id = 0;
  const project = async () => (await (await import("@/lib/website/seo-projects")).getProject(id))!;

  beforeAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    [{ id }] = await siteDb.insert(siteSchema.siteSeoProjects).values({ domain, name: tag }).returning({ id: siteSchema.siteSeoProjects.id });
  });
  afterAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    await siteDb.delete(siteSchema.siteSeoLookups).where(eq(siteSchema.siteSeoLookups.target, tag));
    await siteDb.delete(siteSchema.siteKeywords).where(eq(siteSchema.siteKeywords.projectId, id));
    await siteDb.delete(siteSchema.siteSeoProjects).where(eq(siteSchema.siteSeoProjects.id, id));
  });

  it("are kept with their cost, replaced by a newer one, and feed the plan", async () => {
    const { runLookup, savedLookup, recentLookups, planFromLookup, plannedIn, lookupById } = await import("@/lib/website/seo-lookup");
    const p = await project();
    const ask = (volume: number) => sample({ keyword_suggestions: answer({ seed_keyword_data: word(tag, volume), items: [word(`buy ${tag}`, 70), word(`${tag} price`, 60)] }, 0.048), related_keywords: answer({ items: [{ keyword_data: word(`buy ${tag}`, 70) }, { keyword_data: word(`other ${tag}`, 5) }] }, 0.03), "serp/google": answer({ items: [] }, 0.002) }).asker;
    expect(await savedLookup("keyword", tag, "AE")).toBeNull();
    await runLookup(p, "keyword", tag, "AE", ask(100));
    await runLookup(p, "keyword", tag, "AE", ask(200));
    const saved = (await savedLookup("keyword", tag, "AE"))!;
    expect(saved).toMatchObject({ fresh: true, market: "AE", data: { seed: { volume: 200 }, related: [{ keyword: `other ${tag}` }] } }); // each search is listed once
    expect(await savedLookup("keyword", tag, "SA")).toBeNull();
    expect((await recentLookups("keyword", 1))[0].target).toBe(tag);
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    const [row] = await siteDb.select({ cost: siteSchema.siteSeoLookups.costUsd }).from(siteSchema.siteSeoLookups).where(eq(siteSchema.siteSeoLookups.id, saved.id));
    expect(row.cost).toBeCloseTo(0.08, 5);

    // only searches of that lookup go into the plan, once
    expect(await planFromLookup(p, saved.id, [`buy ${tag}`, tag, "never looked up"])).toBe(2);
    expect(await planFromLookup(p, saved.id, [tag])).toBe(0);
    expect(await plannedIn(p, "AE")).toEqual(new Set([tag, `buy ${tag}`]));
    expect((await plannedIn(p, "SA")).size).toBe(0);
    expect(await lookupById(saved.id)).toMatchObject({ kind: "keyword", target: tag });
    await expect(planFromLookup(p, 2147483000, [tag])).rejects.toThrow("no longer saved");
  });

  it("refuse a country without data before anything is paid", async () => {
    const { runLookup } = await import("@/lib/website/seo-lookup");
    const { asker, asked } = sample({});
    await expect(runLookup(await project(), "site", "irix.ae", "OM", asker)).rejects.toThrow("Oman");
    expect(asked).toHaveLength(0);
  });
});
