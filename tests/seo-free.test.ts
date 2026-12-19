import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bingProblem, bingUrl, parseLinkCounts, parseRelatedKeywords, parseSites, parseUrlLinks, siteFor } from "@/lib/website/bing-core";
import { toAiSearchRows } from "@/lib/website/gsc-core";
import { linksFromBing } from "@/lib/website/seo-links-core";

vi.mock("server-only", () => ({}));

/** The free SEO sources: Bing Webmaster Tools, Google's AI numbers from Search Console, and visits from AI assistants. */

describe("Bing", () => {
  it("puts the key and the question in the address", () => {
    expect(bingUrl("GetUrlLinks", "k y", { siteUrl: "https://zeronix.ae/", page: 2 })).toBe("https://ssl.bing.com/webmaster/api.svc/json/GetUrlLinks?siteUrl=https%3A%2F%2Fzeronix.ae%2F&page=2&apikey=k+y");
  });

  it("says what went wrong in plain words", () => {
    expect(bingProblem(400, { ErrorCode: 3, Message: "ERROR!!! InvalidApiKey" })).toMatch(/refused the API key/);
    expect(bingProblem(400, { Message: "ERROR!!! NotAuthorized" })).toMatch(/Add and verify/);
    expect(bingProblem(502, null)).toBe("Bing said: 502");
  });

  it("finds the verified website of a project", () => {
    const sites = parseSites({ d: [{ Url: "https://www.zeronix.ae/", IsVerified: true }, { Url: "https://other.com/", IsVerified: false }, {}] });
    expect(sites).toEqual(["https://www.zeronix.ae/"]);
    expect(siteFor(sites, "zeronix.ae")).toBe("https://www.zeronix.ae/");
    expect(siteFor(sites, "other.com")).toBeNull();
    expect(parseSites({})).toEqual([]);
  });

  it("reads links and leaves out our own", () => {
    expect(parseLinkCounts({ d: { Links: [{ Count: 3, Url: "https://zeronix.ae/" }], TotalPages: 1 } })).toEqual({ pages: [{ url: "https://zeronix.ae/", count: 3 }], total: 1 });
    const r = parseUrlLinks({ d: { Details: [{ AnchorText: "Zeronix", Url: "https://dir.com/a" }, { AnchorText: "home", Url: "https://www.zeronix.ae/x" }, { Url: "javascript:1" }], TotalPages: 1 } });
    expect(r.links).toHaveLength(2);
    const file = linksFromBing(r.links.map((l) => ({ ...l, to: "https://zeronix.ae/contact" })), "zeronix.ae");
    expect(file).toMatchObject({ source: "bing", skipped: 1 });
    expect(file.rows).toHaveLength(1);
    expect(file.rows[0]).toMatchObject({ urlFrom: "https://dir.com/a", pathTo: "/contact", anchor: "Zeronix", dofollow: null });
  });

  it("reads related searches as searches a month, most first", () => {
    const rows = parseRelatedKeywords({ d: [{ Query: "Cisco switch", Impressions: 30 }, { Query: "mikrotik router", Impressions: 0, BroadImpressions: 900 }, { Query: "cisco switch", Impressions: 5 }, { Query: " " }] }, 3);
    expect(rows.map((r) => [r.keyword, r.volume])).toEqual([["mikrotik router", 300], ["cisco switch", 10]]);
  });
});

describe("Google's AI numbers", () => {
  it("keeps our own pages and adds up the same page", () => {
    const row = (page: string, clicks: number, impressions: number) => ({ keys: ["2026-12-01", page, "are", "MOBILE"], clicks, impressions, ctr: 0, position: 0 });
    const rows = toAiSearchRows([row("https://zeronixtech.com/blog/a?x=1", 1, 10), row("https://www.zeronixtech.com/blog/a", 0, 5), row("https://shop.zeronixtech.com/blog/a", 9, 9), row("https://other.com/", 1, 1)], "zeronixtech.com");
    expect(rows.reduce((s, r) => s + r.impressions, 0)).toBe(15);
    expect(rows[0]).toMatchObject({ day: "2026-12-01", country: "ARE", device: "mobile" });
  });
});

describe.skipIf(!process.env.SITE_DATABASE_URL)("with the website database", () => {
  const tag = `free-${Date.now()}`;
  let id = 0;
  let bingWas: { key: string; value: Record<string, unknown>; updatedBy: number | null } | undefined;
  beforeAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    const S = siteSchema.siteSettings;
    [bingWas] = await siteDb.select({ key: S.key, value: S.value, updatedBy: S.updatedBy }).from(S).where(eq(S.key, "bing"));
    [{ id }] = await siteDb.insert(siteSchema.siteSeoProjects).values({ domain: `${tag}.example`, name: tag }).returning({ id: siteSchema.siteSeoProjects.id });
  });
  afterAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    const s = siteSchema;
    await siteDb.delete(s.siteSettings).where(eq(s.siteSettings.key, "bing"));
    if (bingWas) await siteDb.insert(s.siteSettings).values(bingWas);
    await siteDb.delete(s.siteSeoLookups).where(eq(s.siteSeoLookups.target, tag));
    await siteDb.delete(s.siteAiSearchDaily).where(eq(s.siteAiSearchDaily.projectId, id));
    await siteDb.delete(s.siteEvents).where(eq(s.siteEvents.sessionKey, tag));
    await siteDb.delete(s.siteBacklinks).where(eq(s.siteBacklinks.projectId, id));
    await siteDb.delete(s.siteSeoProjects).where(eq(s.siteSeoProjects.id, id));
  });

  it("connects Bing, reads its links and searches, and never shows the key", async () => {
    const { bingConnected, bingKeywords, readBingLinks, saveBing, weeklyBingLinks } = await import("@/lib/website/bing");
    const { getProject } = await import("@/lib/website/seo-projects");
    const { savedLookup } = await import("@/lib/website/seo-lookup");
    const { listLinks } = await import("@/lib/website/backlinks");
    const home = `https://${tag}.example/`;
    let verified = true;
    const bing = vi.fn(async (url: string) => {
      const u = new URL(url);
      if (u.searchParams.get("apikey") !== "secret-key") return new Response(JSON.stringify({ Message: "ERROR!!! InvalidApiKey" }), { status: 400 });
      const d = u.pathname.endsWith("GetUserSites")
        ? [{ Url: home, IsVerified: verified }]
        : u.pathname.endsWith("GetLinkCounts")
          ? { Links: [{ Url: home, Count: 2 }], TotalPages: 1 }
          : u.pathname.endsWith("GetUrlLinks")
            ? { Details: [{ Url: "https://dir.com/a", AnchorText: "Zeronix" }, { Url: "https://blog.com/", AnchorText: "" }], TotalPages: 1 }
            : [{ Query: `${tag} dubai`, Impressions: 90 }];
      return new Response(JSON.stringify({ d }));
    });
    const f = bing as unknown as typeof fetch;
    await expect(saveBing("wrong", 1, f)).rejects.toThrow(/refused/);
    expect(await saveBing(" secret-key ", 1, f)).toEqual([home]);
    expect(await bingConnected()).toBe(true);
    const p = (await getProject(id))!;
    expect(await readBingLinks(p, f)).toEqual({ added: 2, updated: 0 });
    expect(await readBingLinks(p, f)).toEqual({ added: 0, updated: 2 });
    expect((await listLinks(p, { state: "live" })).rows).toHaveLength(2);
    expect(await weeklyBingLinks((await getProject(id))!)).toBe(0); // read a moment ago: nothing is asked
    expect(await bingKeywords(tag, "AE", f)).toBe(1);
    expect((await savedLookup("bing", tag, "AE"))?.data.matching).toMatchObject([{ keyword: `${tag} dubai`, volume: 30 }]);
    verified = false;
    await expect(readBingLinks(p, f)).rejects.toThrow(/not a verified website/);
    expect((await getProject(id))!.bingError).toMatch(/not a verified website/);
    const down = vi.fn(async () => Promise.reject(new Error("https://ssl.bing.com/?apikey=secret-key"))) as unknown as typeof fetch;
    await expect(readBingLinks(p, down)).rejects.toThrow(/^Bing did not answer/);
    await saveBing("", 1);
    expect(await bingConnected()).toBe(false);
  });

  it("adds up Google's AI numbers for one project only", async () => {
    const { googleAi } = await import("@/lib/website/ai-search");
    const { getProject } = await import("@/lib/website/seo-projects");
    const { siteDb, siteSchema } = await import("@/db/site");
    const { dubaiDay } = await import("@/lib/website/traffic");
    const day = (n: number) => dubaiDay(new Date(Date.now() - n * 86400_000));
    const row = (n: number, page: string, impressions: number, clicks = 0, country = "ARE") => ({ projectId: id, day: day(n), page, country, device: "mobile", impressions, clicks });
    await siteDb.insert(siteSchema.siteAiSearchDaily).values([row(3, "/a", 10, 1), row(4, "/a", 5), row(4, "/b", 2, 0, "KEN"), row(40, "/a", 7), row(80, "/a", 100)]);
    const r = await googleAi((await getProject(id))!);
    expect(r.now).toEqual({ clicks: 1, impressions: 17, pages: 2 });
    expect(r.before).toEqual({ clicks: 0, impressions: 7 });
    expect(r.pages[0]).toEqual({ page: "/a", clicks: 1, impressions: 15 });
    expect(r.countries.map((c) => c.country)).toEqual(["ARE", "KEN"]);
    expect(r.daily).toHaveLength(4);
  });

  it("counts a visit from an AI assistant once, at its first page", async () => {
    const { aiVisits, assistantOf } = await import("@/lib/website/ai-search");
    expect(["https://chatgpt.com/", "www.perplexity.ai", "copilot.microsoft.com", "you.com"].map(assistantOf)).toEqual(["ChatGPT", "Perplexity", "Copilot", "Other AI"]);
    const { siteDb, siteSchema } = await import("@/db/site");
    const before = await aiVisits();
    const at = (s: number) => new Date(Date.now() - 60_000 + s * 1000);
    const base = { sessionKey: tag, source: "ai" as const, country: "Kenya", referrer: "https://chatgpt.com/" };
    await siteDb.insert(siteSchema.siteEvents).values([
      { ...base, type: "pageview", path: `/${tag}`, at: at(1) },
      { ...base, type: "pageview", path: "/contact", at: at(2) },
      { ...base, type: "cta_click", path: "/contact", at: at(3) },
    ] as (typeof siteSchema.siteEvents.$inferInsert)[]);
    const r = await aiVisits();
    expect([r.visits - before.visits, r.acted - before.acted]).toEqual([1, 1]);
    expect(r.pages.find((p) => p.key === `/${tag}`)).toEqual({ key: `/${tag}`, visits: 1, acted: 1 });
  });
});
