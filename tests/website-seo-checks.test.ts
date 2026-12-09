import { describe, expect, it } from "vitest";
import { canonicalPair, fitTitle, pagedDescription, PRIVATE_PATHS } from "../website/src/lib/seo";

/** Fixes from the 2026-12-09 site check: paged descriptions, one compare address per pair, crawl waste, titles. */

describe("site check fixes", () => {
  it("numbered list pages get their own description, within 160 characters at a whole word", () => {
    expect(pagedDescription("Business laptops from HP, Dell and Lenovo.", 2)).toBe("Page 2: Business laptops from HP, Dell and Lenovo.");
    const long = pagedDescription("word ".repeat(60).trim(), 3);
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith("word…")).toBe(true);
  });

  it("A vs B and B vs A share one compare address", () => {
    expect(canonicalPair(["lenovo-thinkpad-p16s-gen-3", "dell-pro-max-16"])).toBe("/compare/dell-pro-max-16-vs-lenovo-thinkpad-p16s-gen-3");
    expect(canonicalPair(["dell-pro-max-16", "lenovo-thinkpad-p16s-gen-3"])).toBe("/compare/dell-pro-max-16-vs-lenovo-thinkpad-p16s-gen-3");
  });

  it("keeps crawlers off the pre-filled quote form and filter views, not off the plain pages", () => {
    expect(PRIVATE_PATHS).toEqual(expect.arrayContaining(["/quote?", "/wholesale?", "/guides?industry="]));
    expect(PRIVATE_PATHS).not.toContain("/quote");
    expect(PRIVATE_PATHS).not.toContain("/guides?");
  });

  it("a compare title that fits keeps the site name, a long one goes without it", () => {
    expect(fitTitle("Dell Pro Max 16 vs Lenovo P3")).toBe("Dell Pro Max 16 vs Lenovo P3");
    expect(fitTitle("Dell Pro Max 16 vs Lenovo ThinkStation P3 Tower Gen 2")).toEqual({ absolute: "Dell Pro Max 16 vs Lenovo ThinkStation P3 Tower Gen 2" });
  });
});
