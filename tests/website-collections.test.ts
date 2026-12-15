import { describe, expect, it } from "vitest";
import {
  BLANK_RULE,
  collectionChecks,
  collectionIndexable,
  collectionRuleSchema,
  previewToken,
  previewTokenOk,
  ruleHasFilter,
  ruleIsJustOneCategory,
  wordCount,
  type CollectionQuality,
} from "@/lib/website/collections-core";
import { collectionMarkdown, markdownRoute } from "../website/src/lib/agent";
import { MARKER, renderPostBody } from "@/lib/website/post-parse";
import { knownFromPaths, pageExists } from "../website/src/lib/known-pages";
import type { SiteCollectionPage } from "../website/src/lib/contract";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

const good: CollectionQuality = {
  name: "AI laptops",
  summary: words(50),
  criteria: "An NPU of 40+ TOPS or an RTX GPU with 8 GB, and 16 GB memory or more.",
  intro: `## How to choose\n\n${words(140)}`,
  faqCount: 3,
  products: 6,
  rule: { ...BLANK_RULE, tags: ["ai-ready"] },
  seo: { title: "AI Laptops in the UAE", description: "x".repeat(130) },
};

describe("collection rule", () => {
  it("accepts a rule and drops repeats and empty values", () => {
    const r = collectionRuleSchema.parse({ ...BLANK_RULE, pick: [3, 3, 5], categories: ["laptops", "", "laptops"], tags: ["AI-Ready", "ai-ready"] });
    expect(r.pick).toEqual([3, 5]);
    expect(r.categories).toEqual(["laptops"]);
    expect(r.tags).toEqual(["ai-ready"]);
  });

  it("refuses a price range upside down and a limit out of range", () => {
    expect(collectionRuleSchema.safeParse({ ...BLANK_RULE, priceMin: 5000, priceMax: 3000 }).success).toBe(false);
    expect(collectionRuleSchema.safeParse({ ...BLANK_RULE, limit: 2 }).success).toBe(false);
    expect(collectionRuleSchema.safeParse({ ...BLANK_RULE, limit: 49 }).success).toBe(false);
  });

  it("knows a rule with only picks from one with filters", () => {
    expect(ruleHasFilter({ ...BLANK_RULE, pick: [1, 2] })).toBe(false);
    expect(ruleHasFilter({ ...BLANK_RULE, priceMax: 3000 })).toBe(true);
    expect(ruleHasFilter({ ...BLANK_RULE, inStockOnly: true })).toBe(true);
  });

  it("flags a rule that would only repeat a category page", () => {
    expect(ruleIsJustOneCategory({ ...BLANK_RULE, categories: ["laptops"] })).toBe(true);
    expect(ruleIsJustOneCategory({ ...BLANK_RULE, categories: ["laptops"], priceMax: 3000 })).toBe(false);
    expect(ruleIsJustOneCategory({ ...BLANK_RULE, categories: ["laptops"], brands: ["hp"] })).toBe(false);
    expect(ruleIsJustOneCategory({ ...BLANK_RULE, categories: ["laptops"], pick: [4] })).toBe(false);
  });
});

describe("collection in search", () => {
  it("counts words without Markdown, links or pictures", () => {
    expect(wordCount("## Pick **the** right [laptop](/x) ![alt](/a.png) - for AI")).toBe(6);
  });

  it("is indexable only with enough products, a summary, criteria and buying advice", () => {
    expect(collectionIndexable(good)).toBe(true);
    expect(collectionIndexable({ ...good, products: 3 })).toBe(false);
    expect(collectionIndexable({ ...good, criteria: " " })).toBe(false);
    expect(collectionIndexable({ ...good, summary: "" })).toBe(false);
    expect(collectionIndexable({ ...good, intro: words(80) })).toBe(false);
    expect(collectionIndexable({ ...good, rule: { ...BLANK_RULE, categories: ["laptops"] } })).toBe(false);
  });

  it("explains in the checks why a page is not in search", () => {
    const checks = collectionChecks({ ...good, products: 2, rule: { ...BLANK_RULE, categories: ["laptops"] } });
    expect(checks.find((c) => c.key === "products")?.level).toBe("warn");
    expect(checks.find((c) => c.key === "duplicate")?.level).toBe("fail");
    expect(checks.find((c) => c.key === "index")?.level).toBe("warn");
    expect(collectionChecks(good).every((c) => c.level === "ok")).toBe(true);
  });
});

describe("preview links", () => {
  const secret = "s".repeat(32);
  it("work for their record and only until they run out", () => {
    const now = Date.UTC(2026, 11, 15, 8);
    const t = previewToken(secret, "collection:4", now);
    expect(previewTokenOk(secret, "collection:4", t, now)).toBe(true);
    expect(previewTokenOk(secret, "collection:5", t, now)).toBe(false);
    expect(previewTokenOk("x".repeat(32), "collection:4", t, now)).toBe(false);
    expect(previewTokenOk(secret, "collection:4", t, now + 31 * 60_000)).toBe(false);
    expect(previewTokenOk(secret, "collection:4", `${t}x`, now)).toBe(false);
    expect(previewTokenOk(secret, "collection:4", null, now)).toBe(false);
    // a short secret (the site is not set up) never lets a draft out
    expect(previewTokenOk("short", "collection:4", previewToken("short", "collection:4", now), now)).toBe(false);
  });
});

describe("collections on the site", () => {
  it("are known pages to the proxy, so a missing one is a true 404", () => {
    const k = knownFromPaths(["/", "/collections", "/collections/ai-laptops"]);
    expect(pageExists("/collections/ai-laptops", k)).toBe(true);
    expect(pageExists("/collections/nope", k)).toBe(false);
    expect(pageExists("/collections", k)).toBe(null);
  });

  it("have a Markdown copy with the short answer and criteria first", () => {
    expect(markdownRoute("/collections/ai-laptops.md")).toEqual({ kind: "collection", slug: "ai-laptops" });
    expect(markdownRoute("/collections")).toEqual({ kind: "collections" });
    const page: SiteCollectionPage = {
      contract: 2,
      slug: "ai-laptops",
      name: "AI laptops",
      heading: "AI laptops in the UAE",
      summary: "Laptops that run AI on the device.",
      criteria: "NPU of 40+ TOPS.",
      count: 1,
      indexable: true,
      image: null,
      updatedAt: "2026-12-15T08:00:00.000Z",
      introHtml: "<p>Choose by memory.</p>",
      faq: [{ q: "Do I need an NPU?", a: "For Copilot+ features, yes." }],
      products: [
        { slug: "hp-x", name: "HP X", brand: "HP", brandSlug: "hp", category: "Laptops", categorySlug: "laptops", image: null, keySpecs: ["Core Ultra 7"], highlights: [], priceMode: "public", price: "4999.00", currency: "AED", mpn: "A1B2", availability: "in_stock" },
      ],
      seo: {},
      categories: [{ slug: "laptops", name: "Laptops", count: 1 }],
      related: [],
    };
    const md = collectionMarkdown(page);
    expect(md.indexOf("Laptops that run AI")).toBeLessThan(md.indexOf("## Products"));
    expect(md).toContain("Why these qualify: NPU of 40+ TOPS.");
    expect(md).toContain("/products/laptops/hp-x");
    expect(md).toContain("Do I need an NPU?");
  });
});

describe("{{collection:slug}} in a post", () => {
  it("leaves a marker the site API splits into a collection block", () => {
    const html = renderPostBody("Intro.\n\n{{collection: ai-laptops }}\n\nMore.");
    const parts = html.split(MARKER);
    expect(parts[1]).toBe("collection");
    expect(decodeURIComponent(parts[2])).toBe("ai-laptops");
  });

  it("keeps an inline mention as text", () => {
    expect(renderPostBody("See {{collection:ai-laptops}} here.")).not.toContain("@@sc:");
  });
});
