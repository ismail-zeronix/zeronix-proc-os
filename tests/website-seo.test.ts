import { describe, expect, it } from "vitest";
import { budgetAllows, cleanKeyword, gapRows, hostOf, ideasBody, MARKETS, mondayOf, parseDomains, parseRanked, parseSerp, parseVolumes, serpTask, shareOfTop, taskResult, volumeBody, where, type DfsResponse } from "@/lib/website/dataforseo-core";
import { aiBody, aiSourceShare, buyerSignal, intentOf, linkGapRows, parseAi, parseIdeas, parseReferring, parseSeeds, pickModel, trendChange } from "@/lib/website/dataforseo-extra";
import type { SiteMerchantItem, SiteProductPage } from "../website/src/lib/contract";
import { merchantFeed } from "../website/src/lib/merchant-feed";
import { aboutModel, categoryTitle, partRegion, productDescription, productFaq, productTitle, shortName } from "../website/src/lib/product-copy";
import { readableHours, siteJsonLd } from "../website/src/lib/seo";

/** website/SEO-STRATEGY.md: product copy, the Merchant feed, the local-business schema and the DataForSEO helpers. */

const product = (over: Partial<SiteProductPage> = {}): SiteProductPage => ({
  contract: 2,
  slug: "lenovo-thinkpad-x1-carbon-gen-14-aura-edition-21v7006fus",
  name: "Lenovo ThinkPad X1 Carbon Gen 14 Aura Edition, Core Ultra 7 268V, 32GB RAM, 1TB SSD, 14\" 2.8K OLED",
  brand: "Lenovo",
  brandSlug: "lenovo",
  category: "Business laptops",
  categorySlug: "laptops",
  image: { src: "/media/1", alt: "x" },
  keySpecs: ["Core Ultra 7 268V", "32GB", "1TB SSD"],
  highlights: [],
  priceMode: "public",
  price: "8689.00",
  currency: "AED",
  mpn: "21V7006FUS",
  availability: "in_stock",
  series: "ThinkPad X1 Carbon",
  summaryHtml: "",
  images: [],
  specGroups: [
    {
      label: "Performance",
      rows: [
        { key: "processor", label: "Processor", value: "Intel Core Ultra 7 268V" },
        { key: "memory", label: "Memory", value: "32 GB" },
        { key: "storage", label: "Storage", value: "1 TB SSD" },
        { key: "graphics", label: "Graphics", value: "Intel Graphics" },
      ],
    },
  ],
  uaeAvailable: true,
  uae: {},
  sourceUrl: "",
  specsCheckedAt: null,
  pros: [],
  cons: [],
  faq: [],
  bestFor: [{ industrySlug: "legal", industry: "Legal", role: "Partners", label: "" }],
  related: [],
  seo: {},
  ...over,
});

describe("product copy", () => {
  it("keeps the search title under 60 characters with the part number", () => {
    const t = productTitle(product());
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t).toContain("21V7006FUS");
    expect(t).toContain("Price in UAE");
    expect(productTitle(product({ seo: { title: "Own title" } }))).toBe("Own title");
    // no series name (most imported products): the model name is cut at a word so the part number still fits
    expect(productTitle(product({ series: "" }))).toBe("Lenovo ThinkPad X1 Carbon Gen 14 21V7006FUS Price in UAE");
  });

  it("names the model without the spec tail", () => {
    expect(shortName(product())).toBe("Lenovo ThinkPad X1 Carbon Gen 14 Aura Edition");
    expect(shortName({ name: "EliteBook 840 G11, i7", brand: "HP", series: "" })).toBe("HP EliteBook 840 G11");
  });

  it("writes a meta description under 155 characters with the price", () => {
    const d = productDescription(product());
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d).toContain("AED 8,689 incl. VAT");
    expect(productDescription(product({ priceMode: "on_request", price: null }))).toContain("B2B price on request");
  });

  it("tells Middle East from US part numbers", () => {
    expect(partRegion("21V7006FUS")).toBe("us");
    expect(partRegion("A1BC2EA#ABV")).toBe("me");
    expect(partRegion("85D04EA#BH5")).toBe("me");
    expect(partRegion("D4JK5UA#ABA")).toBe("us");
    expect(partRegion("XYZ123")).toBe("");
  });

  it("writes About blocks without inventing a warranty", () => {
    const blocks = aboutModel(product());
    const text = blocks.map((b) => b.text).join(" ");
    expect(blocks.map((b) => b.heading)).toEqual(["Who it suits", "The specs in plain words", "Buying it for a team in the UAE", "Price, delivery and invoice"]);
    expect(text).toContain("US-market configuration");
    expect(text).toContain("partners in legal");
    expect(text).not.toMatch(/Warranty:/);
    expect(text.split(/\s+/).length).toBeGreaterThan(110);
    const withNote = aboutModel(product({ brandWarrantyNote: "1 year Lenovo Middle East warranty", store: { deliveryFee: 0, freeAbove: 0, returnDays: 7 } })).map((b) => b.text).join(" ");
    expect(withNote).toContain("Warranty: 1 year Lenovo Middle East warranty.");
    expect(withNote).toContain("Delivery is free to all seven emirates");
  });

  it("only asks FAQ questions the data can answer, and keeps an editor's FAQ", () => {
    const qs = productFaq(product()).map((f) => f.q);
    expect(qs.some((q) => /warranty/i.test(q))).toBe(false);
    expect(qs.some((q) => /price/i.test(q))).toBe(true);
    expect(productFaq(product({ uae: { warranty: "3 years on-site" } })).some((f) => f.a === "3 years on-site")).toBe(true);
    expect(productFaq(product({ faq: [{ q: "Own?", a: "Yes" }] }))).toEqual([{ q: "Own?", a: "Yes" }]);
  });

  it("never titles a category 'business laptops for business'", () => {
    expect(categoryTitle("Business laptops", ["HP", "Lenovo", "Dell"])).toBe("Business laptops in the UAE: HP, Lenovo, Dell");
    expect(categoryTitle("Business laptops", ["HP", "Lenovo", "Microsoft"])).toBe("Business laptops in the UAE: HP, Lenovo");
    expect(categoryTitle("Monitors", [])).toBe("Monitors for business in the UAE");
    expect(categoryTitle("Business laptops", ["HP", "Lenovo"]).length).toBeLessThanOrEqual(45);
  });
});

describe("Merchant Center feed XML", () => {
  const item = (over: Partial<SiteMerchantItem> = {}): SiteMerchantItem => ({
    id: "hp-x",
    title: "HP EliteBook 840 G11",
    description: "Processor: Intel Core Ultra 7.",
    link: "/products/laptops/hp-x",
    imageLink: "/media/1",
    additionalImageLinks: ["/media/2"],
    availability: "in_stock",
    availabilityDate: "",
    price: "8689.00",
    currency: "AED",
    brand: "HP",
    mpn: "A1B2",
    identifierExists: true,
    productType: "Home > Products > Business laptops",
    googleProductCategory: "328",
    color: "Silver",
    shipping: { country: "AE", price: "0.00", minHandlingDays: 0, maxHandlingDays: 1, minTransitDays: 2, maxTransitDays: 3 },
    ...over,
  });
  const site = { url: "https://zeronixtech.com", name: "Zeronix Tech", tagline: "x" };

  it("writes valid item fields with absolute links and escapes text", () => {
    const xml = merchantFeed([item({ title: 'HP 14" & more' })], site);
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<g:price>8689.00 AED</g:price>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("<g:google_product_category>328</g:google_product_category>");
    expect(xml).toContain("<g:link>https://zeronixtech.com/products/laptops/hp-x</g:link>");
    expect(xml).toContain("<g:additional_image_link>https://zeronixtech.com/media/2</g:additional_image_link>");
    expect(xml).toContain("<g:shipping><g:country>AE</g:country><g:price>0.00 AED</g:price><g:min_handling_time>0</g:min_handling_time>");
    expect(xml).toContain("HP 14&quot; &amp; more");
    expect(xml).not.toContain("identifier_exists");
    expect(xml).not.toContain("availability_date");
  });

  it("says when there is no identifier, and leaves out empty fields", () => {
    const xml = merchantFeed([item({ identifierExists: false, mpn: "", color: "", shipping: null, googleProductCategory: "" })], site);
    expect(xml).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(xml).not.toContain("<g:mpn>");
    expect(xml).not.toContain("<g:color>");
    expect(xml).not.toContain("<g:shipping>");
    expect(xml).not.toContain("google_product_category");
  });

  it("drops control characters XML cannot carry", () => {
    expect(merchantFeed([item({ description: "ab" })], site)).toContain("<g:description>ab</g:description>");
  });
});

describe("local business schema", () => {
  const brand = { name: "Zeronix Tech", tagline: "t", subline: "", email: "", phone: "", whatsapp: "", address: "Bur Dubai", ctaLabel: "x" };

  it("becomes a ComputerStore only once hours or a map link are set", () => {
    const org = (b: typeof brand & { hours?: string; mapUrl?: string }) => (siteJsonLd(b)["@graph"][0] as { "@type": string[]; openingHours?: string[]; hasMap?: string });
    expect(org(brand)["@type"]).not.toContain("ComputerStore");
    const local = org({ ...brand, hours: "Mo-Sa 09:00-19:00", mapUrl: "https://maps.app.goo.gl/x" });
    expect(local["@type"]).toContain("ComputerStore");
    expect(local.openingHours).toEqual(["Mo-Sa 09:00-19:00"]);
    expect(local.hasMap).toBe("https://maps.app.goo.gl/x");
  });

  it("shows hours the way people read them", () => {
    expect(readableHours("Mo-Sa 09:00-19:00")).toBe("Mon–Sat 09:00–19:00");
  });
});

describe("DataForSEO helpers", () => {
  const ok = (result: unknown[], cost = 0.002): DfsResponse => ({ status_code: 20000, cost, tasks: [{ status_code: 20000, result }] });

  it("guards the monthly budget", () => {
    const s = { budgetUsd: 1, spend: { month: "2026-11", usd: 0.998 } };
    expect(budgetAllows(s, "2026-11", "serp")).toBe(false);
    expect(budgetAllows(s, "2026-12", "serp")).toBe(true); // a new month starts at zero
    expect(budgetAllows({ ...s, budgetUsd: 0 }, "2026-12", "serp")).toBe(false); // 0 = switched off
    expect(budgetAllows({ ...s, budgetUsd: 0 }, "2026-12", "free")).toBe(true); // Test and collecting paid results cost nothing
  });

  it("cleans keywords and domains", () => {
    expect(cleanKeyword("  Best LAPTOPS for law firms (UAE)! ")).toBe("best laptops for law firms uae");
    expect(cleanKeyword("a b c d e f g h i j k")).toBeNull();
    expect(hostOf("https://www.irix.ae/x")).toBe("irix.ae");
    expect(parseDomains("https://uae.microless.com\nirix.ae, irix.ae  not-a-domain")).toEqual(["uae.microless.com", "irix.ae"]);
    expect(mondayOf("2026-11-11")).toBe("2026-11-09");
  });

  it("reads volumes, positions and ranked keywords", () => {
    expect(parseVolumes(ok([{ keyword: "Business Laptops UAE", search_volume: 320 }]))).toEqual([{ keyword: "business laptops uae", volume: 320 }]);
    const serp = parseSerp(
      ok([
        {
          items: [
            { type: "paid", rank_group: 1, domain: "ads.com", url: "https://ads.com" },
            { type: "organic", rank_group: 1, domain: "www.microless.com", url: "https://www.microless.com/a" },
            { type: "organic", rank_group: 2, domain: "zeronixtech.com", url: "https://zeronixtech.com/products/laptops" },
          ],
        },
      ]),
      "zeronixtech.com",
    );
    expect(serp.position).toBe(2);
    expect(serp.url).toBe("https://zeronixtech.com/products/laptops");
    expect(serp.top.map((t) => t.domain)).toEqual(["microless.com", "zeronixtech.com"]);
    expect(parseSerp({ status_code: 20000, tasks: [{ status_code: 40102, result: null }] }, "zeronixtech.com").position).toBeNull();
    const ranked = parseRanked(ok([{ items: [{ keyword_data: { keyword: "HP ProBook price", keyword_info: { search_volume: 90 } }, ranked_serp_element: { serp_item: { rank_group: 4, url: "https://irix.ae/p" } } }] }]));
    expect(ranked).toEqual([{ keyword: "hp probook price", volume: 90, position: 4, url: "https://irix.ae/p", difficulty: null }]);
  });

  it("throws DataForSEO's own message on errors", () => {
    expect(() => taskResult({ status_code: 40100, status_message: "You are not authorized" })).toThrow("You are not authorized");
    expect(() => taskResult({ status_code: 20000, tasks: [{ status_code: 40501, status_message: "Invalid Field" }] })).toThrow("Invalid Field");
  });

  it("builds the gap without our own or planned searches, most searched first", () => {
    const rows = gapRows(
      new Map([
        ["irix.ae", [{ keyword: "laptop supplier dubai", volume: 50, position: 3, url: "" }, { keyword: "ours", volume: 999, position: 1, url: "" }]],
        ["axhubs.com", [{ keyword: "laptop supplier dubai", volume: 50, position: 7, url: "" }, { keyword: "bulk laptops uae", volume: 200, position: 9, url: "" }]],
      ]),
      new Set(["ours"]),
    );
    expect(rows.map((r) => r.keyword)).toEqual(["bulk laptops uae", "laptop supplier dubai"]);
    expect(rows[1].competitors).toEqual([
      { domain: "irix.ae", position: 3 },
      { domain: "axhubs.com", position: 7 },
    ]);
  });

  it("counts who sits in the top ten", () => {
    const share = shareOfTop([{ top: [{ domain: "irix.ae" }, { domain: "zeronixtech.com" }] }, { top: [{ domain: "irix.ae" }] }], "zeronixtech.com");
    expect(share[0]).toEqual({ domain: "irix.ae", count: 2, share: 1 });
    expect(share[1].domain).toBe("zeronixtech.com (us)");
  });
});

describe("DataForSEO markets and lead tools", () => {
  const ok = (result: unknown[], cost = 0.002): DfsResponse => ({ status_code: 20000, cost, tasks: [{ status_code: 20000, result }] });

  it("measures each keyword in its own country", () => {
    expect(where("KE")).toEqual({ location_code: 2404, language_code: "en" });
    expect(where("ae").location_code).toBe(2784);
    expect(where("XX").location_code).toBe(2784); // unknown falls back to the UAE
    expect(volumeBody(["mikrotik router"], "NG")[0].location_code).toBe(2566);
    expect(serpTask("laptop wholesale dubai", "ET")).toMatchObject({ location_code: 2231, depth: 30, priority: 1, resolve_goto_urls: true, resolve_poisoned_results: true });
    // sanctioned countries are never in the list
    for (const c of ["IR", "RU", "BY", "SY", "KP"]) expect(MARKETS.some((m) => m.code === c)).toBe(false);
  });

  it("reads keyword ideas with trend and buyer signal", () => {
    const rows = parseIdeas(
      ok([
        { keyword: "MikroTik Router Price", search_volume: 320, competition: "high", competition_index: 80, cpc: 0.42, high_top_of_page_bid: 0.9, monthly_searches: [6, 5, 4, 3, 2, 1].map((m, i) => ({ year: 2026, month: m, search_volume: 10 * (i + 1) })) },
        { keyword: "nobody searches this", search_volume: 0 },
        { keyword: "", search_volume: 50 },
      ]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ keyword: "mikrotik router price", volume: 320, competition: "HIGH", cpcUsd: 0.42 });
    expect(rows[0].trend).toEqual([60, 50, 40, 30, 20, 10]); // oldest month first
    expect(trendChange([10, 10, 10, 20, 20, 20])).toBe(100);
    expect(trendChange([1, 2])).toBeNull();
    expect(buyerSignal("laptop wholesale dubai")).toBe("buyer");
    expect(buyerSignal("how to configure mikrotik")).toBe("research");
    expect(buyerSignal("ubiquiti unifi")).toBe("");
    expect(intentOf("buy laptops dubai")).toBe("transactional");
    expect(parseSeeds("mikrotik router\nlaptop wholesale, mikrotik router,  ")).toEqual(["mikrotik router", "laptop wholesale"]);
    expect(ideasBody(["a"], "KE")[0]).toMatchObject({ keywords: ["a"], location_code: 2404, sort_by: "search_volume" });
  });

  it("finds sites that link to competitors and not to us", () => {
    const ref = (domain: string, rank = 100, spamScore = 0) => ({ domain, rank, backlinks: 3, spamScore });
    const by = new Map([
      ["irix.ae", [ref("yellowpages-uae.com", 500), ref("blog.example.com", 200), ref("spam.biz", 300, 80), ref("axhubs.com")]],
      ["axhubs.com", [ref("yellowpages-uae.com", 520), ref("connect.ae", 400), ref("spam.biz", 300, 80), ref("blog.example.com", 210)]],
    ]);
    const rows = linkGapRows(by, [ref("connect.ae")], "zeronixtech.com");
    // linked by both, not spam, not a competitor, not already linking to us
    expect(rows.map((r) => r.domain)).toEqual(["yellowpages-uae.com", "blog.example.com"]);
    expect(rows[0]).toMatchObject({ rank: 520, competitors: [{ domain: "irix.ae" }, { domain: "axhubs.com" }] });
    expect(parseReferring(ok([{ items: [{ domain: "WWW.Directory.ae", rank: 310, backlinks: 4, backlinks_spam_score: 2 }] }]))).toEqual([{ domain: "directory.ae", rank: 310, backlinks: 4, spamScore: 2 }]);
  });

  it("reads AI answers: named, cited and the sites relied on", () => {
    const answer = (text: string, urls: string[]) =>
      ok([
        {
          model_name: "gpt-5-mini",
          items: [{ type: "message", sections: [{ type: "text", text, annotations: urls.map((url) => ({ url, title: "t" })) }] }],
          search_results: [{ url: "https://irix.ae/", title: "IRIX" }],
        },
      ]);
    const named = parseAi(answer("Try Zeronix Tech or IRIX for bulk laptops.", ["https://www.yellowpages-uae.com/x"]), "Zeronix", "zeronixtech.com");
    expect(named).toMatchObject({ model: "gpt-5-mini", mentioned: true, cited: false });
    expect(named.sources.map((s) => s.domain)).toEqual(["yellowpages-uae.com", "irix.ae"]);
    const cited = parseAi(answer("See this supplier.", ["https://zeronixtech.com/export/kenya"]), "Zeronix", "zeronixtech.com");
    expect(cited).toMatchObject({ mentioned: true, cited: true });
    expect(parseAi(answer("IRIX and Microless.", []), "Zeronix", "zeronixtech.com").mentioned).toBe(false);
    expect(aiSourceShare([named, cited], "zeronixtech.com")[0]).toEqual({ domain: "irix.ae", count: 2 });
    expect(pickModel("chat_gpt", ["gpt-4o", "gpt-4o-mini", "gpt-5-mini-2025-08-07", "gpt-5-mini"])).toBe("gpt-5-mini");
    expect(pickModel("claude", ["claude-opus-5", "claude-haiku-4-5", "claude-haiku-4-5-20251001"])).toBe("claude-haiku-4-5");
    expect(pickModel("gemini", [])).toBe("gemini-2.5-flash");
    expect(aiBody("perplexity", "sonar", "q")[0]).not.toHaveProperty("web_search");
    expect(aiBody("claude", "claude-haiku-4-5", "q")[0]).toMatchObject({ web_search: true, user_prompt: "q" });
  });
});
