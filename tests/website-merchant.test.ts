import { describe, expect, it } from "vitest";
import { buildMerchantFeed, categorySetting, feedColor, feedDescription, feedId, imageSize, MERCHANT_DEFAULTS, type MerchantRow, type MerchantSettings } from "@/lib/website/merchant-core";

/** Google Merchant Center feed (owner 2026-12-02): which products go in and how each item is filled in. */

const row = (over: Partial<MerchantRow> = {}): MerchantRow => ({
  id: 1,
  slug: "hp-elitebook-840-g11",
  name: "HP EliteBook 840 G11, Core Ultra 7 165H, 16GB RAM, 512GB SSD",
  summary: "",
  highlights: [],
  specs: { processor: "Intel Core Ultra 7 165H Processor", memory: "16GB", colour: "Silver" },
  images: [{ fileId: 10, alt: "" }, { fileId: 11, alt: "" }],
  priceMode: "public",
  listPrice: "5299.00",
  currency: "AED",
  mpn: "A1B2C3",
  availability: "in_stock",
  brand: "HP",
  category: "Business laptops",
  categorySlug: "laptops",
  template: { groups: [{ label: "Core", fields: [{ key: "processor", label: "Processor" }, { key: "memory", label: "Memory" }] }] } as MerchantRow["template"],
  ...over,
});

const settings = (over: Partial<MerchantSettings> = {}): MerchantSettings => ({ ...MERCHANT_DEFAULTS, ...over });
const delivery = { fee: 0, freeAbove: 0, emirateFees: {} };

describe("which products go to Google", () => {
  it("leaves out products Google cannot list, with the reason", () => {
    const rows = [
      row(),
      row({ slug: "a", priceMode: "on_request", listPrice: null }),
      row({ slug: "b", images: [] }),
      row({ slug: "c", availability: "on_order" }),
      row({ slug: "d", availability: "ships_soon" }),
      row({ slug: "e", listPrice: "0" }),
    ];
    const { items, skipped } = buildMerchantFeed(rows, settings(), delivery);
    expect(items.map((i) => i.id)).toEqual(["hp-elitebook-840-g11"]);
    expect(skipped.map((s) => `${s.slug}:${s.reason}`)).toEqual(["a:Price on request", "b:No picture", "c:On order", "d:Ships soon (left out)", "e:No price"]);
  });

  it("follows the category switches and the left-out list (slug or part number)", () => {
    const s = settings({ categories: { monitors: { include: false, googleCategory: "305" } }, excluded: ["X-PART", "other-slug"] });
    const { items, skipped } = buildMerchantFeed([row(), row({ slug: "m", categorySlug: "monitors" }), row({ slug: "p", mpn: "x-part" }), row({ slug: "other-slug" })], s, delivery);
    expect(items).toHaveLength(1);
    expect(skipped.map((x) => x.reason)).toEqual(["Category left out", "Left out by you", "Left out by you"]);
  });

  it("sends ships-soon products as backorder with a date when asked", () => {
    const { items } = buildMerchantFeed([row({ availability: "ships_soon" })], settings({ backorderDays: 7 }), delivery, new Date("2026-12-02T10:00:00Z"));
    expect(items[0].availability).toBe("backorder");
    expect(items[0].availabilityDate).toBe("2026-12-09T00:00+0400");
  });

  it("keeps the best products within the item limit, and says which were left out", () => {
    const rows = [
      row({ id: 1, slug: "one-picture", images: [{ fileId: 10, alt: "" }] }), // a warning: only one picture
      row({ id: 2, slug: "backorder", availability: "ships_soon" }),
      row({ id: 3, slug: "good" }),
      row({ id: 4, slug: "many-pictures", images: [10, 11, 12, 13].map((fileId) => ({ fileId, alt: "" })) }),
    ];
    const s = settings({ backorderDays: 7, maxItems: 2 });
    const { items, skipped, warnings } = buildMerchantFeed(rows, s, delivery);
    expect(items.map((i) => i.id)).toEqual(["good", "many-pictures"]);
    expect(skipped.map((x) => `${x.slug}:${x.reason}`)).toEqual(["one-picture:Over your item limit", "backorder:Over your item limit"]);
    expect(warnings.every((w) => w.productId === 3 || w.productId === 4)).toBe(true);
    // 0 = no limit
    expect(buildMerchantFeed(rows, settings({ backorderDays: 7, maxItems: 0 }), delivery).items).toHaveLength(4);
  });
});

describe("item fields", () => {
  it("fills in Google's fields from the product", () => {
    const [i] = buildMerchantFeed([row()], settings(), delivery).items;
    expect(i).toMatchObject({
      link: "/products/laptops/hp-elitebook-840-g11",
      imageLink: "/media/10",
      additionalImageLinks: ["/media/11"],
      price: "5299.00",
      identifierExists: true,
      productType: "Home > Products > Business laptops",
      googleProductCategory: "328",
      color: "Silver",
      shipping: { country: "AE", price: "0.00", minHandlingDays: 0, maxHandlingDays: 1, minTransitDays: 2, maxTransitDays: 3 },
    });
    expect(buildMerchantFeed([row({ mpn: "" })], settings(), delivery).items[0].identifierExists).toBe(false);
  });

  it("charges the highest emirate delivery fee, and none above the free-delivery amount", () => {
    const rules = { fee: 20, freeAbove: 6000, emirateFees: { Fujairah: 50 } };
    expect(buildMerchantFeed([row()], settings(), rules).items[0].shipping?.price).toBe("50.00");
    expect(buildMerchantFeed([row({ listPrice: "7000.00" })], settings(), rules).items[0].shipping?.price).toBe("0.00");
    expect(buildMerchantFeed([row()], settings({ shipping: { ...MERCHANT_DEFAULTS.shipping, enabled: false } }), rules).items[0].shipping).toBeNull();
  });

  it("writes the full specs with their labels, never cut mid-word", () => {
    const d = feedDescription(row({ summary: "A <b>business</b> laptop", highlights: ["Light"] }));
    expect(d).toBe("A business laptop. Light. Processor: Intel Core Ultra 7 165H Processor. Memory: 16GB. Colour: Silver.");
    const long = feedDescription(row({ summary: "word ".repeat(2000) }));
    expect(long.length).toBeLessThanOrEqual(5000);
    expect(long.endsWith("word…")).toBe(true);
  });

  it("warns about weak items", () => {
    const { warnings } = buildMerchantFeed([row({ images: [{ fileId: 1, alt: "" }], brand: "", categorySlug: "accessories" })], settings(), delivery);
    const texts = warnings.map((w) => w.text);
    expect(texts.some((t) => t.startsWith("No brand"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Short description"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Only one picture"))).toBe(true);
    expect(texts.some((t) => t.startsWith("No Google category"))).toBe(true);
  });

  it("keeps only colours Google accepts", () => {
    expect(feedColor({ colour: "Natural Silver" })).toBe("Natural Silver");
    expect(feedColor({ colour: "N/A" })).toBe("");
    expect(feedColor({ color: "#C0C0C0" })).toBe("");
    expect(feedColor({})).toBe("");
  });

  it("guesses Google categories for known site categories only", () => {
    expect(categorySetting(settings(), "laptops")).toEqual({ include: true, googleCategory: "328" });
    expect(categorySetting(settings(), "accessories")).toEqual({ include: true, googleCategory: "" });
  });

  it("keeps ids at 50 characters, stable and distinct", () => {
    const long = "lenovo-thinkpad-x1-carbon-gen-14-aura-edition-21v7006fus";
    expect(feedId(long).length).toBeLessThanOrEqual(50);
    expect(feedId(long)).toBe(feedId(long));
    expect(feedId(long)).not.toBe(feedId(`${long}-2`));
    expect(feedId("short")).toBe("short");
  });
});

describe("picture size", () => {
  it("reads PNG and JPEG headers", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    new DataView(png.buffer).setUint32(16, 640);
    new DataView(png.buffer).setUint32(20, 480);
    expect(imageSize(png)).toEqual({ width: 640, height: 480, type: "png" });
    // SOI, APP0 (length 4), SOF0 with height 399, width 512
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x8f, 0x02, 0x00, 0x03, 0, 0, 0, 0]);
    expect(imageSize(jpg)).toEqual({ width: 512, height: 399, type: "jpeg" });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
