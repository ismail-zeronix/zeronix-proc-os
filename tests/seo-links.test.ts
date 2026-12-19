import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DfsResponse } from "@/lib/website/dataforseo-core";
import { decodeText, historyBody, linkKeys, linksBody, linksFromCsv, parseHistory, parseLinks, pathTo, uniqueLinks } from "@/lib/website/seo-links-core";

vi.mock("server-only", () => ({}));

/** SEO › Backlinks: reading DataForSEO's documented answers and export files, and what a read does to the saved links. */

const answer = (result: unknown, cost = 0.02): DfsResponse => ({ status_code: 20000, cost, tasks: [{ status_code: 20000, result: [result] }] });

/** One link as in docs.dataforseo.com/v3/backlinks/backlinks/live. */
const link = (from: string, to: string, more: Record<string, unknown> = {}) => ({
  type: "backlink",
  domain_from: new URL(from).hostname,
  url_from: from,
  domain_to: new URL(to).hostname,
  url_to: to,
  is_new: false,
  is_lost: false,
  backlink_spam_score: 0,
  rank: 20,
  page_from_rank: 10,
  domain_from_rank: 45,
  domain_from_country: "WW",
  page_from_title: "A page",
  first_seen: "2019-01-21 18:17:01 +00:00",
  prev_seen: "2023-02-10 16:15:27 +00:00",
  last_seen: "2023-04-11 16:16:52 +00:00",
  item_type: "anchor",
  attributes: null,
  dofollow: true,
  alt: null,
  anchor: "Zeronix",
  is_broken: false,
  ...more,
});
const links = (items: unknown[], total = items.length, token = "") => answer({ target: "zeronix.ae", mode: "as_is", total_count: total, items_count: items.length, items, search_after_token: token });

describe("one link", () => {
  it("is the same link however the address is written", () => {
    const a = linkKeys("https://www.Example.com/page/", "https://zeronix.ae/");
    expect(linkKeys("http://example.com/page#top", "http://www.zeronix.ae")).toEqual(a);
    expect(linkKeys("https://example.com/Page", "https://zeronix.ae/").key).not.toBe(a.key); // paths keep their case
    expect(linkKeys("https://example.com/page", "https://zeronix.ae/contact")).toEqual({ fromKey: a.fromKey, key: expect.not.stringMatching(a.key) });
  });

  it("names our page", () => {
    expect(pathTo("https://www.zeronix.ae/contact/", "zeronix.ae")).toBe("/contact");
    expect(pathTo("http://zeronix.ae", "zeronix.ae")).toBe("/");
    expect(pathTo("https://blog.zeronix.ae/a?b=1", "zeronix.ae")).toBe("blog.zeronix.ae/a?b=1");
    expect(pathTo("", "zeronix.ae")).toBe("");
  });
});

describe("DataForSEO answers", () => {
  it("reads the links", () => {
    const r = parseLinks(
      links(
        [
          link("https://www.opencart.com/", "http://www.zeronix.ae/products", { item_type: "image", anchor: null, alt: "Zeronix logo" }),
          link("https://spam.example.net/x", "https://zeronix.ae/", { dofollow: false, attributes: ["nofollow", "noopener", "ugc"], backlink_spam_score: 71, domain_from_country: "us", is_broken: true }),
          { url_from: null },
        ],
        42,
        "next-token",
      ),
      "zeronix.ae",
    );
    expect(r).toMatchObject({ total: 42, read: 3, next: "next-token" });
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ domainFrom: "opencart.com", pathTo: "/products", anchor: "Zeronix logo", type: "image", dofollow: true, rel: "", domainRank: 45, country: "", firstSeen: "2019-01-21", lastSeen: "2023-04-11", lostOn: null });
    expect(r.rows[1]).toMatchObject({ dofollow: false, rel: "nofollow ugc", spam: 71, country: "US", broken: true });
    expect(parseLinks(links([link("https://a.com/1", "https://zeronix.ae/", { is_lost: true })]), "zeronix.ae").rows[0].lostOn).toBe("2023-04-11");
    expect(parseLinks({ status_code: 20000, tasks: [{ status_code: 40401 }] }, "zeronix.ae")).toEqual({ total: 0, read: 0, next: "", rows: [] });
  });

  it("asks for the next part with the token and nothing else changed", () => {
    const [first] = linksBody("zeronix.ae", "live");
    const [next] = linksBody("zeronix.ae", "live", undefined, "tok");
    expect(next).toEqual({ ...first, search_after_token: "tok" });
    expect(first).toMatchObject({ limit: 1000, rank_scale: "one_hundred", backlinks_status_type: "live", exclude_internal_backlinks: true });
  });

  it("keeps a page's best link when it has the same one twice", () => {
    const rows = parseLinks(links([link("https://a.com/1", "https://zeronix.ae/", { dofollow: false }), link("https://a.com/1", "https://zeronix.ae/")]), "zeronix.ae").rows;
    expect(uniqueLinks(rows).map((x) => x.dofollow)).toEqual([true]);
  });

  it("reads the months", () => {
    const item = (date: string, n: number) => ({ type: "backlinks_history", date, rank: 598, backlinks: n, new_backlinks: 5, lost_backlinks: 2, referring_domains: 9, referring_main_domains: 8 });
    expect(parseHistory(answer({ items: [item("2026-11-30 00:00:00 +00:00", 20), item("2026-10-31 00:00:00 +00:00", 17)] }))).toEqual([
      { month: "2026-10", links: 17, sites: 8, fresh: 5, lost: 2 },
      { month: "2026-11", links: 20, sites: 8, fresh: 5, lost: 2 },
    ]);
    expect(historyBody("zeronix.ae", "2026-12-19")[0]).toMatchObject({ date_from: "2025-12-19", date_to: "2026-12-19" });
  });
});

const AHREFS = [
  ["Referring page title", "Referring page URL", "Language", "Domain rating", "UR", "Target URL", "Anchor", "Type", "Nofollow", "UGC", "Sponsored", "First seen", "Last seen", "Lost", "Lost status"],
  ["Dubai IT suppliers", "https://www.directory.ae/it", "en", "52.4", "12", "https://www.zeronix.ae/", "Zeronix Technology", "text", "false", "false", "false", "2025-03-02 10:11:12", "2026-12-01 08:00:00", "", ""],
  ["Old post", "https://blog.example.com/old", "en", "20", "3", "https://zeronix.ae/contact", "", "image", "true", "false", "false", "2024-01-02", "2026-10-01", "2026-10-05", "Link removed"],
  ["Not ours", "https://other.com/", "en", "20", "3", "https://someone-else.com/", "x", "text", "false", "false", "false", "2024-01-02", "2026-10-01", "", ""],
  ["Our own page", "https://shop.zeronix.ae/", "en", "20", "3", "https://zeronix.ae/", "x", "text", "false", "false", "false", "2024-01-02", "2026-10-01", "", ""],
];

describe("export files", () => {
  it("reads an Ahrefs export, in UTF-16 with tabs or UTF-8 with commas", () => {
    const tabs = AHREFS.map((r) => r.map((c) => `"${c}"`).join("\t")).join("\r\n");
    const utf16 = new Uint8Array(2 + tabs.length * 2);
    utf16.set([0xff, 0xfe]);
    for (let i = 0; i < tabs.length; i++) utf16.set([tabs.charCodeAt(i) & 255, tabs.charCodeAt(i) >> 8], 2 + i * 2);
    const commas = new TextEncoder().encode(`\uFEFF${AHREFS.map((r) => r.join(",")).join("\n")}`);
    for (const data of [utf16, commas]) {
      const f = linksFromCsv(decodeText(data.buffer as ArrayBuffer), "zeronix.ae");
      expect(f).toMatchObject({ source: "ahrefs", skipped: 2 });
      expect(f?.rows).toHaveLength(2);
      expect(f?.rows[0]).toMatchObject({ domainFrom: "directory.ae", pathTo: "/", anchor: "Zeronix Technology", type: "anchor", dofollow: true, domainRank: 52, firstSeen: "2025-03-02", lastSeen: "2026-12-01", lostOn: null });
      expect(f?.rows[1]).toMatchObject({ pathTo: "/contact", type: "image", dofollow: false, rel: "nofollow", lostOn: "2026-10-05" });
    }
  });

  it("reads a Search Console export, which names only the linking page", () => {
    const f = linksFromCsv("Linking page,Last crawled\nhttps://www.directory.ae/it,2026-12-10\nhttps://forum.example.org/t/1,2026-12-09\n", "zeronix.ae");
    expect(f).toMatchObject({ source: "gsc", skipped: 0 });
    expect(f?.rows[1]).toMatchObject({ domainFrom: "forum.example.org", urlTo: "", pathTo: "", dofollow: null, firstSeen: null, lastSeen: "2026-12-09" });
  });

  it("refuses another kind of file", () => {
    expect(linksFromCsv("keyword,volume\nlaptop,100\n", "zeronix.ae")).toBeNull();
    expect(linksFromCsv("", "zeronix.ae")).toBeNull();
  });
});

/** Answers by address, in order; `left` calls fit the budget. */
function sample(answers: Record<string, (DfsResponse | Error)[]>, left = 99) {
  const asked: { path: string; body: unknown }[] = [];
  return {
    asked,
    asker: {
      room: async () => asked.length < left,
      ask: async (_kind: string, path: string, body: unknown) => {
        asked.push({ path, body });
        const next = answers[path]?.shift();
        if (!next) throw new Error(`no answer for ${path}`);
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
}
const SUMMARY = "/backlinks/summary/live";
const LINKS = "/backlinks/backlinks/live";
const HISTORY = "/backlinks/history/live";
const summary = (backlinks: number) => answer({ target: "zeronix.ae", rank: 31, backlinks, backlinks_spam_score: 8, broken_backlinks: 1, referring_domains: 3, referring_main_domains: 2 });

describe("reading every link", () => {
  it("goes on until it has them all", async () => {
    const { readLinks } = await import("@/lib/website/backlinks");
    const { asker, asked } = sample({
      [SUMMARY]: [summary(3)],
      [LINKS]: [links([link("https://a.com/1", "https://zeronix.ae/"), link("https://a.com/2", "https://zeronix.ae/")], 3, "tok"), links([link("https://b.com/", "https://zeronix.ae/")], 3, "tok2"), links([link("https://c.com/", "https://zeronix.ae/", { is_lost: true })])],
      [HISTORY]: [answer({ items: [] })],
    });
    const r = await readLinks("zeronix.ae", "2026-12-19", asker);
    expect(r).toMatchObject({ complete: true, stopped: false, summary: { rank: 31, backlinks: 3, sites: 2 } });
    expect([r.live.length, r.lost.length]).toEqual([3, 1]);
    expect(asked.map((a) => a.path)).toEqual([SUMMARY, LINKS, LINKS, LINKS, HISTORY]);
    expect((asked[2].body as { search_after_token: string }[])[0].search_after_token).toBe("tok");
  });

  it("stops at the budget and says so, without calling it complete", async () => {
    const { readLinks } = await import("@/lib/website/backlinks");
    const { asker } = sample({ [SUMMARY]: [summary(3)], [LINKS]: [links([link("https://a.com/1", "https://zeronix.ae/")], 3, "tok")] }, 2);
    expect(await readLinks("zeronix.ae", "2026-12-19", asker)).toMatchObject({ complete: false, stopped: true, live: [{ domainFrom: "a.com" }], lost: [], history: [] });
  });

  it("keeps the links it paid for when a later part fails, and never calls an empty answer complete", async () => {
    const { readLinks } = await import("@/lib/website/backlinks");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = sample({ [SUMMARY]: [summary(3)], [LINKS]: [links([link("https://a.com/1", "https://zeronix.ae/")], 3, "tok"), new Error("timeout")] });
    expect(await readLinks("zeronix.ae", "2026-12-19", broken.asker)).toMatchObject({ complete: false, stopped: true, live: [{}] });
    const empty = sample({ [SUMMARY]: [summary(3)], [LINKS]: [links([], 0), links([])], [HISTORY]: [answer({ items: [] })] });
    expect(await readLinks("zeronix.ae", "2026-12-19", empty.asker)).toMatchObject({ complete: false, live: [] });
    quiet.mockRestore();
  });
});

describe.skipIf(!process.env.SITE_DATABASE_URL)("the saved links of two projects", () => {
  const tag = `links-${Date.now()}`;
  const domains = [`${tag}-a.example`, `${tag}-b.example`];
  let ids: number[] = [];
  const read = (domain: string, live: string[], more: object = {}) => ({
    summary: { rank: 31, backlinks: live.length, sites: live.length, spam: 0, broken: 0 },
    live: parseLinks(links(live.map((f) => link(f, `https://${domain}/`))), domain).rows,
    lost: [],
    history: [],
    complete: true,
    stopped: false,
    ...more,
  });

  beforeAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    ids = (await siteDb.insert(siteSchema.siteSeoProjects).values(domains.map((domain) => ({ domain, name: tag }))).returning({ id: siteSchema.siteSeoProjects.id })).map((r) => r.id);
  });
  afterAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { inArray } = await import("drizzle-orm");
    await siteDb.delete(siteSchema.siteBacklinks).where(inArray(siteSchema.siteBacklinks.projectId, ids));
    await siteDb.delete(siteSchema.siteSeoAudits).where(inArray(siteSchema.siteSeoAudits.projectId, ids));
    await siteDb.delete(siteSchema.siteSeoProjects).where(inArray(siteSchema.siteSeoProjects.id, ids));
  });

  it("adds, updates, loses and finds links again", async () => {
    const { saveLinks, listLinks, linkTotals, linkReads, linkingSites, linkAnchors, linkedPages } = await import("@/lib/website/backlinks");
    const [a, b] = domains.map((domain, i) => ({ id: ids[i], domain }));
    const at = (minute: number) => new Date(Date.now() - 600_000 + minute * 60_000);
    expect(await saveLinks(a, read(a.domain, ["https://x.com/1", "https://x.com/2", "https://y.com/"]), at(1))).toEqual({ links: 3, sites: 2, fresh: 3, lost: 0 });
    expect(await saveLinks(b, read(b.domain, ["https://x.com/1"]), at(1))).toMatchObject({ links: 1, fresh: 1 });

    // an unfinished read never calls a missing link lost
    expect(await saveLinks(a, read(a.domain, ["https://x.com/1"], { complete: false }), at(2))).toEqual({ links: 3, sites: 2, fresh: 0, lost: 0 });
    // a complete one does, and only for its own project
    expect(await saveLinks(a, read(a.domain, ["https://x.com/1", "https://z.com/"]), at(3))).toEqual({ links: 2, sites: 2, fresh: 1, lost: 2 });
    expect((await linkTotals(b)).links).toBe(1);
    expect((await listLinks(a, { state: "lost" })).rows.map((r) => r.urlFrom).sort()).toEqual(["https://x.com/2", "https://y.com/"]);
    // it is back: no longer lost, and not counted twice
    expect(await saveLinks(a, read(a.domain, ["https://x.com/1", "https://z.com/", "https://y.com/"]), at(4))).toEqual({ links: 3, sites: 3, fresh: 0, lost: 0 });
    // DataForSEO's own list of lost links
    const lost = parseLinks(links([link("https://z.com/", `https://${a.domain}/`, { is_lost: true, last_seen: "2026-12-01 00:00:00 +00:00" })]), a.domain).rows;
    expect(await saveLinks(a, read(a.domain, ["https://x.com/1", "https://y.com/"], { lost, complete: false }), at(5))).toMatchObject({ links: 2, lost: 1 });

    expect((await linkReads(a))?.result.rank).toBe(31);
    expect((await linkingSites(a, {})).rows.map((r) => r.domain)).toEqual(["x.com", "y.com"]);
    expect((await linkAnchors(a, {})).rows).toMatchObject([{ anchor: "zeronix", shown: "Zeronix", links: 2, sites: 2 }]);
    expect((await linkedPages(a, {})).rows).toMatchObject([{ path: "/", links: 2, broken: false }]);
    expect((await listLinks(a, { q: "y.com" })).total).toBe(1);
    expect((await listLinks(a, { q: "100%" })).total).toBe(0);
    expect((await listLinks(a, { filter: "nofollow" })).total).toBe(0);
    expect((await listLinks(a, { from: "x.com", to: "/", anchor: "ZERONIX" })).total).toBe(1);
  });

  it("adds what a file has and DataForSEO has not, and never loses it for that", async () => {
    const { saveLinks, importLinks, listLinks } = await import("@/lib/website/backlinks");
    const a = { id: ids[0], domain: domains[0] };
    const csv = (rows: string[]) => linksFromCsv(["Referring page URL,Target URL,Anchor,Domain rating,Nofollow,First seen", ...rows].join("\n"), a.domain)!;
    expect(await importLinks(a, csv([`https://x.com/1,https://${a.domain}/,Other text,90,true,2018-05-05`, `https://ahrefs-only.com/,https://${a.domain}/,Found by Ahrefs,12,false,2026-01-01`]))).toEqual({ added: 1, updated: 1, skipped: 0 });
    const get = async (q: string) => (await listLinks(a, { q })).rows[0];
    // DataForSEO's words and numbers stay; the older first sighting is kept
    expect(await get("x.com/1")).toMatchObject({ anchor: "Zeronix", domainRank: 45, dofollow: true, firstSeen: "2018-05-05", sources: ["dataforseo", "ahrefs"] });
    expect(await get("ahrefs-only.com")).toMatchObject({ anchor: "Found by Ahrefs", domainRank: 12, sources: ["ahrefs"], checkedAt: null });
    await saveLinks(a, read(a.domain, ["https://x.com/1", "https://y.com/"]));
    expect(await get("ahrefs-only.com")).toMatchObject({ lostOn: null });

    // Search Console: nothing to add for a page that is listed, and its own row goes once the link itself is known
    const gsc = linksFromCsv("Linking page,Last crawled\nhttps://www.x.com/1,2026-12-10\nhttps://only-google.com/a,2026-12-10\n", a.domain)!;
    expect(await importLinks(a, gsc)).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect((await get("x.com/1")).sources).toEqual(["dataforseo", "ahrefs", "gsc"]);
    expect(await importLinks(a, gsc)).toEqual({ added: 0, updated: 1, skipped: 1 });
    expect((await get("only-google.com")).urlTo).toBe("");
    await saveLinks(a, read(a.domain, ["https://x.com/1", "https://y.com/", "https://only-google.com/a"]));
    expect((await listLinks(a, { q: "only-google.com" })).rows.map((r) => r.urlTo)).toEqual([`https://${a.domain}/`]);
  });
});
