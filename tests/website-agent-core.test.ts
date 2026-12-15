import { describe, expect, it } from "vitest";
import {
  checkPriceChange,
  decodeCursor,
  encodeCursor,
  imageHostAllowed,
  normaliseName,
  productFull,
  productRow,
  seoLengthCheck,
  structuredDataPreview,
  type AgentProductDetail,
  type AgentProductSource,
} from "@/lib/website/agent-catalog-core";
import { effectivePrice } from "@/lib/website/store-core";

const base = { current: "1000.00", expected: 1000, next: 1050, locked: false, promoActive: false, allowLarge: false };

describe("website tools: price guards", () => {
  it("accepts a change within 10%, with the percentage", () => {
    expect(checkPriceChange(base)).toEqual({ ok: true, unchanged: false, changePct: 5, large: false });
    expect(checkPriceChange({ ...base, next: 1100 })).toMatchObject({ ok: true, changePct: 10, large: false });
    expect(checkPriceChange({ ...base, next: 900 })).toMatchObject({ ok: true, changePct: -10 });
  });

  it("refuses more than 10% unless allowed, and a first price counts as large", () => {
    expect(checkPriceChange({ ...base, next: 1100.01 })).toMatchObject({ ok: false, code: "CHANGE_TOO_LARGE" });
    expect(checkPriceChange({ ...base, next: 899.99 })).toMatchObject({ ok: false, code: "CHANGE_TOO_LARGE" });
    expect(checkPriceChange({ ...base, next: 2000, allowLarge: true })).toMatchObject({ ok: true, changePct: 100, large: true });
    expect(checkPriceChange({ ...base, current: null, expected: null, next: 500 })).toMatchObject({ ok: false, code: "CHANGE_TOO_LARGE" });
    expect(checkPriceChange({ ...base, current: null, expected: null, next: 500, allowLarge: true })).toMatchObject({ ok: true, changePct: null, large: true });
  });

  it("refuses bad numbers", () => {
    for (const next of [0, -5, Number.NaN, Infinity, 12.345, 1e10]) expect(checkPriceChange({ ...base, next })).toMatchObject({ ok: false, code: "INVALID_PRICE" });
  });

  it("checks in order: invalid, locked, promo, conflict, size", () => {
    const all = { ...base, expected: 999, next: 5000, locked: true, promoActive: true };
    expect(checkPriceChange({ ...all, next: -1 })).toMatchObject({ code: "INVALID_PRICE" });
    expect(checkPriceChange(all)).toMatchObject({ code: "PRICE_LOCKED" });
    expect(checkPriceChange({ ...all, locked: false })).toMatchObject({ code: "PROMO_ACTIVE" });
    expect(checkPriceChange({ ...all, locked: false, promoActive: false })).toMatchObject({ code: "CONFLICT", details: { currentPriceAedInclVat: "1000.00" } });
    expect(checkPriceChange({ ...all, locked: false, promoActive: false, expected: 1000 })).toMatchObject({ code: "CHANGE_TOO_LARGE" });
  });

  it("treats null as 'no price' when comparing the expected price", () => {
    expect(checkPriceChange({ ...base, expected: null })).toMatchObject({ ok: false, code: "CONFLICT" });
    expect(checkPriceChange({ ...base, current: null, expected: 1000 })).toMatchObject({ ok: false, code: "CONFLICT" });
  });

  it("setting the price it already has is a no-op, even when retried with the old expected price", () => {
    expect(checkPriceChange({ ...base, current: "1050.00", expected: 1000 })).toEqual({ ok: true, unchanged: true, changePct: 0, large: false });
  });
});

describe("website tools: effective price (sales)", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  it("uses the sale price while it runs and the list price otherwise", () => {
    expect(effectivePrice({ listPrice: "1000.00", salePrice: "899.00", saleEndsAt: new Date("2026-12-20T00:00:00Z") }, now)).toEqual({ price: "899.00", compareAt: "1000.00", saleStartsAt: null, saleEndsAt: "2026-12-20T00:00:00.000Z", onSale: true });
    expect(effectivePrice({ listPrice: "1000.00", salePrice: "899.00", saleEndsAt: null }, now)).toMatchObject({ price: "899.00", onSale: true, saleEndsAt: null });
    expect(effectivePrice({ listPrice: "1000.00", salePrice: "899.00", saleEndsAt: new Date("2026-12-15T09:59:59Z") }, now)).toMatchObject({ price: "1000.00", compareAt: null, saleEndsAt: null, onSale: false });
  });
  it("ignores a sale that is not below the list price, and no price stays null", () => {
    expect(effectivePrice({ listPrice: "1000.00", salePrice: "1000.00" }, now)).toMatchObject({ price: "1000.00", onSale: false });
    expect(effectivePrice({ listPrice: "1000.00", salePrice: "0" }, now)).toMatchObject({ onSale: false });
    expect(effectivePrice({ listPrice: null, salePrice: "500" }, now)).toMatchObject({ price: null, onSale: false });
  });
});

describe("website tools: SEO lengths, names, cursor, picture hosts", () => {
  it("warns over the display length and refuses over the editor's limit, never cutting", () => {
    expect(seoLengthCheck({ title: "x".repeat(60), meta: "y".repeat(160) })).toEqual({ warnings: [], errors: [] });
    expect(seoLengthCheck({ title: "x".repeat(65) }).warnings).toHaveLength(1);
    expect(seoLengthCheck({ title: "x".repeat(71) }).errors).toHaveLength(1);
    expect(seoLengthCheck({ meta: "y".repeat(165) }).warnings).toHaveLength(1);
    expect(seoLengthCheck({ meta: "y".repeat(171) }).errors).toHaveLength(1);
  });
  it("normalises names for the duplicate check", () => {
    expect(normaliseName("Lenovo ThinkPad E14 Gen 6, i7")).toBe(normaliseName("lenovo thinkpad e14 gen6 i7"));
  });
  it("round-trips the cursor and rejects junk", () => {
    const at = new Date("2026-12-15T10:11:12.345Z");
    expect(decodeCursor(encodeCursor(at, 42))).toEqual({ updatedAt: at, id: 42 });
    expect(decodeCursor("not-a-cursor")).toBeNull();
  });
  it("allows picture links only from the brand's own website over https", () => {
    expect(imageHostAllowed("https://p1-ofp.static.pub/x.png", "https://www.lenovo.com")).toBe(false);
    expect(imageHostAllowed("https://www.lenovo.com/medias/x.png", "https://www.lenovo.com")).toBe(true);
    expect(imageHostAllowed("https://psref.lenovo.com/x.png", "https://lenovo.com/ae/en")).toBe(true);
    expect(imageHostAllowed("http://www.lenovo.com/x.png", "https://www.lenovo.com")).toBe(false);
    expect(imageHostAllowed("https://evil-lenovo.com/x.png", "https://lenovo.com")).toBe(false);
    expect(imageHostAllowed("https://www.lenovo.com/x.png", "")).toBe(false);
  });
});

/** Any key that smells of procurement: none may appear anywhere in the output. */
const PROCUREMENT = /cost|supplier|portal_?product|margin|landed|purchase|bill/i;
function keysOf(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
    out.push(k);
    keysOf(x, out);
  }
  return out;
}

describe("website tools: output never carries procurement data", () => {
  const links = { site: "https://zeronixtech.com", portal: "https://portal.test" };
  // a row as the database might hand it over, with procurement fields stuffed in
  const leaky = {
    id: 7,
    slug: "hp-elitebook-840-g11-a1b2c3",
    name: "HP EliteBook 840 G11",
    mpn: "A1B2C3#ABV",
    status: "published",
    brand: "HP",
    category: "Laptops",
    categorySlug: "laptops",
    parentCategory: null,
    priceMode: "public",
    listPrice: "4999.00",
    salePrice: "4599.00",
    saleEndsAt: null,
    priceLocked: false,
    priceLockedReason: "",
    availability: "in_stock",
    seo: { title: "t", description: "d" },
    updatedAt: new Date("2026-12-15T10:00:00Z"),
    portalProductId: 991,
    costAed: "3800.00",
    supplierName: "Some Distributor",
    supplierPrice: "3700",
    marginPct: 20,
    landedCost: "3900",
    purchasePrice: "3750",
    billId: 12,
  } as unknown as AgentProductSource;
  const detail = {
    series: "",
    summary: "",
    summaryHtml: "",
    highlights: [],
    specs: { cpu: "Core Ultra 7" },
    specGroups: [],
    pros: [],
    cons: [],
    faq: [],
    images: [{ fileId: 5, alt: "front" }],
    tags: [],
    gtin: "",
    relatedIds: [],
    uaeAvailable: true,
    uaeNotes: {},
    brandWarrantyNote: "",
    sourceUrl: "",
    specsCheckedAt: null,
    variants: [{ id: 1, label: "32GB", mpn: "X", specs: {}, listPrice: "5299.00", portalProductId: 55, costAed: "4100" }],
    canonicalSlug: null,
    related: [],
    international: { allowed: true, policy: "…" },
  } as unknown as AgentProductDetail;

  it("lists and details only allowlisted fields", () => {
    for (const out of [productRow(leaky, links), productFull(leaky, detail, links)]) {
      const bad = keysOf(out).filter((k) => PROCUREMENT.test(k));
      expect(bad).toEqual([]);
      expect(JSON.stringify(out)).not.toMatch(/3800|Some Distributor|3700|3750|991/);
    }
  });

  it("states VAT-inclusive prices, the sale and what the JSON-LD will say", () => {
    const row = productRow(leaky, links, new Date("2026-12-15T10:00:00Z"));
    expect(row).toMatchObject({ listPriceAedInclVat: "4999.00", priceAedInclVat: "4599.00", compareAtPriceAedInclVat: "4999.00", promoActive: true, priceShown: true, url: "https://zeronixtech.com/products/laptops/hp-elitebook-840-g11-a1b2c3", seoComplete: true });
    expect(structuredDataPreview(leaky, detail, links).offer).toMatchObject({ price: "4599.00", priceCurrency: "AED", valueAddedTaxIncluded: true });
    const onRequest = { ...leaky, priceMode: "on_request" } as AgentProductSource;
    expect(productRow(onRequest, links)).toMatchObject({ priceAedInclVat: null, priceShown: false, priceDisplay: "price on request" });
    expect(structuredDataPreview(onRequest, detail, links).offer).toBeNull();
  });
});
