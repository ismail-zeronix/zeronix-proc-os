import { describe, expect, it } from "vitest";
import {
  campaignState,
  contentSchema,
  contrastProblems,
  dubaiInputToIso,
  fullTemplate,
  isoToDubaiInput,
  LAYOUT_DEFAULT,
  newSection,
  normalizeContent,
  sectionSchema,
  themeColors,
} from "@/lib/website/campaign-core";
import { CAMPAIGN_SECTION_TYPES, CAMPAIGN_THEME_KEYS, CAMPAIGN_THEMES } from "@/lib/website/contract";
import { effectivePrice } from "@/lib/website/store-core";
import { markdownRoute, offerMarkdown } from "../website/src/lib/agent";
import { knownFromPaths, pageExists } from "../website/src/lib/known-pages";
import type { SiteCampaignPage } from "../website/src/lib/contract";

describe("campaign sections", () => {
  it("every section type starts valid", () => {
    for (const t of CAMPAIGN_SECTION_TYPES) expect(sectionSchema.safeParse(newSection(t)).success, t).toBe(true);
  });

  it("refuses free sizes in the layout", () => {
    const s = { ...newSection("text"), layout: { ...LAYOUT_DEFAULT, mt: "37px" } };
    expect(sectionSchema.safeParse(s).success).toBe(false);
  });

  it("the full template has every section type and parses", () => {
    const c = fullTemplate({ categories: ["laptops"], brands: ["lenovo"] });
    expect(contentSchema.safeParse(c).success).toBe(true);
    expect(new Set(c.sections.map((s) => s.type))).toEqual(new Set(CAMPAIGN_SECTION_TYPES));
    expect(c.theme.preset).toBe("christmas");
  });

  it("normalizeContent fills a stored page that is missing fields", () => {
    const c = normalizeContent({ title: "Old" } as never);
    expect(c.title).toBe("Old");
    expect(c.sections).toEqual([]);
    expect(c.theme.preset).toBeTruthy();
    expect(normalizeContent(null).sections).toEqual([]);
  });
});

describe("campaign states and Dubai dates", () => {
  const start = "2026-12-15T00:00:00.000Z";
  const end = "2027-01-02T19:59:00.000Z";
  it("upcoming, live, ended by the dates", () => {
    expect(campaignState("published", start, end, new Date("2026-12-01"))).toBe("upcoming");
    expect(campaignState("published", start, end, new Date("2026-12-25"))).toBe("live");
    expect(campaignState("published", start, end, new Date("2027-01-03"))).toBe("ended");
    expect(campaignState("published", null, null)).toBe("live");
    expect(campaignState("draft", start, end)).toBe("draft");
    expect(campaignState("archived", start, end)).toBe("archived");
  });

  it("the end time is exclusive", () => {
    expect(campaignState("published", null, end, new Date(end))).toBe("ended");
  });

  it("converts Dubai input to UTC and back", () => {
    expect(dubaiInputToIso("2027-01-02T23:59")).toBe("2027-01-02T19:59:00.000Z");
    expect(isoToDubaiInput("2027-01-02T19:59:00.000Z")).toBe("2027-01-02T23:59");
    expect(dubaiInputToIso("")).toBeNull();
    expect(dubaiInputToIso("nonsense")).toBeNull();
    expect(isoToDubaiInput(null)).toBe("");
  });
});

describe("campaign themes", () => {
  it.each(CAMPAIGN_THEME_KEYS)("%s reads at WCAG AA", (key) => {
    expect(contrastProblems(CAMPAIGN_THEMES[key].colors)).toEqual([]);
  });

  it("a chosen main colour gets readable text", () => {
    const c = themeColors({ preset: "christmas", primary: "#ffe100", accent: null });
    expect(c.onPrimary).toBe("#111111");
    expect(contrastProblems(c)).toEqual([]);
  });

  it("flags a background that text cannot be read on", () => {
    expect(contrastProblems({ ...CAMPAIGN_THEMES.christmas.colors, ink: "#f0f0f0" }).length).toBeGreaterThan(0);
  });
});

describe("sale start date", () => {
  const p = { listPrice: "1000", salePrice: "900", saleStartsAt: "2026-12-20T00:00:00Z", saleEndsAt: "2027-01-02T20:00:00Z" };
  it("waits for the start", () => {
    expect(effectivePrice(p, new Date("2026-12-19")).onSale).toBe(false);
    expect(effectivePrice(p, new Date("2026-12-19")).price).toBe("1000.00");
  });
  it("runs between start and end", () => {
    const e = effectivePrice(p, new Date("2026-12-25"));
    expect(e).toMatchObject({ onSale: true, price: "900.00", compareAt: "1000.00", saleStartsAt: "2026-12-20T00:00:00.000Z" });
  });
  it("stops at the end", () => {
    expect(effectivePrice(p, new Date("2027-01-03")).onSale).toBe(false);
  });
  it("no start date runs at once", () => {
    expect(effectivePrice({ ...p, saleStartsAt: null }, new Date("2026-12-01")).onSale).toBe(true);
  });
});

describe("offers on the site", () => {
  it("known pages 404 a missing offer and keep a published one", () => {
    const k = knownFromPaths(["/offers", "/offers/christmas-new-year"]);
    expect(pageExists("/offers/christmas-new-year", k)).not.toBe(false);
    expect(pageExists("/offers/nope", k)).toBe(false);
  });

  it("offers have Markdown copies", () => {
    expect(markdownRoute("/offers")).toEqual({ kind: "offers" });
    expect(markdownRoute("/offers/christmas-new-year.md")).toEqual({ kind: "offer", slug: "christmas-new-year" });
  });

  it("the Markdown copy says when the offer ends, in UAE time", () => {
    const page = {
      slug: "christmas-new-year",
      name: "Christmas",
      title: "Christmas & New Year Tech Deals",
      summary: "Deals.",
      state: "live",
      startsAt: "2026-12-15T00:00:00.000Z",
      endsAt: "2027-01-02T19:59:00.000Z",
      image: null,
      theme: "christmas",
      contract: 1,
      colors: CAMPAIGN_THEMES.christmas.colors,
      effect: "snow",
      sections: [{ id: "f", type: "faq", heading: "", subheading: "", layout: LAYOUT_DEFAULT, items: [{ q: "Is it UAE stock?", a: "Yes." }] }],
      seo: {},
      indexable: true,
      updatedAt: "2026-12-15T00:00:00.000Z",
      others: [],
    } as unknown as SiteCampaignPage;
    const md = offerMarkdown(page);
    expect(md).toContain("# Christmas & New Year Tech Deals");
    expect(md).toContain("2 Jan 2027, 23:59");
    expect(md).toContain("Is it UAE stock?");
  });
});
