import { describe, expect, it } from "vitest";
import { BLOG_BRANDS, BLOG_CATEGORIES, BLOG_TOPICS, OLD_BLOG_CATEGORIES, blogTerm, blogTermPath, taxonomyProblems, termIndexable } from "@/lib/website/blog-terms";
import { parsePins, pickTrending } from "@/lib/website/blog-trending";
import { postFromMarkdown } from "@/lib/website/post-parse";

describe("blog filters", () => {
  it("has unique slugs in each list", () => {
    for (const list of [BLOG_CATEGORIES, BLOG_TOPICS, BLOG_BRANDS]) expect(new Set(list.map((t) => t.slug)).size).toBe(list.length);
  });

  it("keeps every written intro in the 60–120 word range", () => {
    for (const t of [...BLOG_CATEGORIES, ...BLOG_TOPICS, ...BLOG_BRANDS].filter((x) => x.intro)) {
      const words = t.intro!.split(/\s+/).length;
      expect(words, t.slug).toBeGreaterThanOrEqual(60);
      expect(words, t.slug).toBeLessThanOrEqual(120);
      expect(t.description!.length, t.slug).toBeLessThanOrEqual(160);
    }
  });

  it("indexes a landing page only with 3 posts and an intro, never one that points elsewhere", () => {
    const laptops = blogTerm("topic", "business-laptops")!;
    expect(termIndexable(laptops, 3)).toBe(true);
    expect(termIndexable(laptops, 2)).toBe(false);
    expect(termIndexable(blogTerm("topic", "servers")!, 9)).toBe(false); // no intro yet
    expect(termIndexable(blogTerm("category", "buying-guides")!, 20)).toBe(false); // lives at /guides
    expect(blogTermPath("category", blogTerm("category", "buying-guides")!)).toBe("/guides");
  });

  it("knows catalog brands it has no copy for, as thin pages", () => {
    const asus = blogTerm("brand", "asus", [{ slug: "asus", name: "ASUS" }])!;
    expect(asus.name).toBe("ASUS");
    expect(termIndexable(asus, 10)).toBe(false);
    expect(blogTerm("brand", "nope")).toBeNull();
  });

  it("sends old category addresses to pages that exist", () => {
    for (const to of Object.values(OLD_BLOG_CATEGORIES)) {
      if (to === "/guides") continue;
      const [, , kind, slug] = to.split("/");
      expect(blogTerm(kind as "topic" | "category", slug), to).not.toBeNull();
    }
  });

  it("flags missing or unknown filters", () => {
    expect(taxonomyProblems({ blogCategory: "product-comparisons", topics: ["business-laptops"], brands: ["lenovo", "asus"] }, ["asus"])).toEqual([]);
    expect(taxonomyProblems({ blogCategory: "", topics: [], brands: ["acme"] })).toEqual(["no blog category", "no topic", 'brand "acme" is not known']);
  });

  it("reads the filters from front matter", () => {
    const md = "---\ntitle: ThinkPad vs EliteBook\nblog_category: Product comparisons\ntopics: [Business laptops]\nbrands: Lenovo, HP\ntakeaways:\n  - One\n  - Two\n---\nBody";
    const { input } = postFromMarkdown(md, { industries: [], categories: [], products: [] });
    expect(input).toMatchObject({ blogCategory: "product-comparisons", topics: ["business-laptops"], brands: ["lenovo", "hp"], takeaways: ["One", "Two"] });
  });
});

describe("trending searches", () => {
  const pages = new Set(["/blog/vc", "/guides/quote", "/blog/topic/desktops"]);
  const settings = { pins: [], hidden: [] };
  const row = (query: string, page: string, impressions: number, clicks = 0) => ({ query, page, impressions, clicks });

  it("adds up a search across days and keeps only our blog pages", () => {
    const got = pickTrending([row("vc system sharjah", "/blog/vc", 2), row("vc system sharjah", "/blog/vc", 2), row("vc system dubai", "/video-conferencing/dubai", 50)], { pages, settings, brandWords: ["Zeronix", "Tech"] });
    expect(got).toEqual([{ label: "vc system sharjah", href: "/blog/vc" }]);
  });

  it("leaves out our name, part numbers, long questions and rare searches", () => {
    const got = pickTrending(
      [row("zeronix technology", "/guides/quote", 40), row("b11f3aa", "/guides/quote", 9), row("which laptop should i buy for my small office team", "/guides/quote", 9), row("laptop quote", "/guides/quote", 2), row("business laptop quote", "/guides/quote", 41)],
      { pages, settings, brandWords: ["Zeronix", "Tech"] },
    );
    expect(got.map((t) => t.label)).toEqual(["business laptop quote"]);
  });

  it("puts pins first, hides what the owner hid, and takes at most 2 per page", () => {
    const got = pickTrending([row("a b c", "/blog/vc", 30), row("d e f", "/blog/vc", 20), row("g h i", "/blog/vc", 10), row("hide me", "/blog/vc", 99)], {
      pages,
      settings: { pins: [{ label: "Pinned", href: "/blog/topic/desktops" }], hidden: ["Hide me"] },
      brandWords: [],
    });
    expect(got).toEqual([
      { label: "Pinned", href: "/blog/topic/desktops" },
      { label: "a b c", href: "/blog/vc" },
      { label: "d e f", href: "/blog/vc" },
    ]);
  });

  it("reads pins from 'label | /path' lines and drops anything off the site", () => {
    expect(parsePins("ThinkPad vs EliteBook | /blog/x\nbad line\nOff site | https://example.com\n")).toEqual([{ label: "ThinkPad vs EliteBook", href: "/blog/x" }]);
  });
});
