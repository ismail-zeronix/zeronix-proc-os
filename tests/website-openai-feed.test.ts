import { describe, expect, it } from "vitest";
import { buildMerchantFeed, MERCHANT_DEFAULTS, type MerchantSettings } from "@/lib/website/merchant-core";
import {
  buildOpenAIFeed,
  exactSpec,
  issuesCsv,
  marketStatus,
  OPENAI_DEFAULTS,
  OPENAI_FIELDS,
  openaiCategory,
  openaiItemId,
  openaiTitle,
  productKind,
  publicRecord,
  specWeight,
  toCsv,
  toJsonl,
  validateRecord,
  validGtin,
  type OpenAIFeedSettings,
  type OpenAIRecord,
  type OpenAIRow,
  type PictureInfo,
} from "@/lib/website/openai-feed-core";
import type { SiteOpenAIFeedResponse } from "../website/src/lib/contract";
import { feedResponse, OPENAI_FIELDS as SITE_FIELDS, toCsv as siteCsv, toJsonl as siteJsonl } from "../website/src/lib/openai-feed";

/** ChatGPT product feed (owner 2026-12-09): eligibility, mapping to OpenAI's Stable schema, validation and the files. */

const NOW = new Date("2026-12-09T08:00:00Z");

const row = (over: Partial<OpenAIRow> = {}): OpenAIRow => ({
  id: 184,
  slug: "hp-omen-16-am0057ne",
  name: "HP OMEN 16-am0057ne, Core Ultra 7 255H, 16GB RAM, 512GB SSD",
  summary: "A 16-inch gaming laptop for <b>esports</b> and streaming.",
  highlights: ["GeForce RTX 5070 graphics", "165Hz 2K screen"],
  specs: { processor: "Intel Core Ultra 7 255H", memory: "16GB", storage: "512GB SSD", display: '16" 2K IPS 165Hz', os: "No OS", colour: "Shadow Black", graphics: "GeForce RTX 5070 8GB GPU" },
  images: [
    { fileId: 10, alt: "" },
    { fileId: 11, alt: "" },
  ],
  priceMode: "public",
  listPrice: "6459.00",
  currency: "AED",
  mpn: "D13PQEA",
  availability: "in_stock",
  brand: "HP",
  category: "Laptops",
  categorySlug: "laptops",
  template: null,
  uaeAvailable: true,
  updatedAt: new Date("2026-12-01T00:00:00Z"),
  ...over,
});

const settings = (over: Partial<OpenAIFeedSettings> = {}): OpenAIFeedSettings => ({ ...OPENAI_DEFAULTS, ...over });
const merchant: MerchantSettings = MERCHANT_DEFAULTS;
const ctx = { siteUrl: "https://zeronixtech.com/", delivery: { fee: 20, freeAbove: 500, emirateFees: {} }, returnDays: 7 };
const pics = (...ids: number[]) => new Map<number, PictureInfo>(ids.map((id) => [id, { mime: "image/jpeg" }]));
const build = (rows: OpenAIRow[], s = settings(), p = pics(10, 11, 12, 13)) => buildOpenAIFeed(rows, s, merchant, ctx, p, NOW);

describe("mapping a product to the Stable schema", () => {
  it("fills every required field from the catalogue, with a permanent id and the VAT-inclusive AED price", () => {
    const { records, issues } = build([row()]);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    const r = records[0];
    expect(r.item_id).toBe("ZX-184");
    expect(r.url).toBe("https://zeronixtech.com/products/laptops/hp-omen-16-am0057ne");
    expect(r.image_url).toBe("https://zeronixtech.com/media/10");
    expect(r.additional_image_urls).toEqual(["https://zeronixtech.com/media/11"]);
    expect(r.price).toBe("6459.00 AED");
    expect(r.brand).toBe("HP");
    expect(r.seller_name).toBe("Zeronix Tech");
    expect(r.seller_url).toBe("https://zeronixtech.com");
    expect(r.target_countries).toEqual(["AE"]);
    expect(r.store_country).toBe("AE");
    expect(r.availability).toBe("in_stock");
    expect(r.condition).toBe("new");
    expect(r.mpn).toBe("D13PQEA");
    expect(r.color).toBe("Shadow Black");
    expect(r.product_category).toBe("Electronics > Computers > Laptops");
    expect(r.shipping_price).toBe("0.00 AED"); // free above AED 500 everywhere in these rules
    expect(r.accepts_returns).toBe(true);
    expect(r.return_deadline_in_days).toBe(7);
    expect(r.return_policy).toBe("https://zeronixtech.com/returns");
    expect(validateRecord(r)).toEqual([]);
  });

  it("is organic search only: ads and checkout are always false, search follows the setting", () => {
    expect(build([row()]).records[0]).toMatchObject({ is_eligible_search: true, is_ads_eligible: false, is_eligible_checkout: false });
    expect(build([row()], settings({ searchEligible: false })).records[0].is_eligible_search).toBe(false);
  });

  it("the id stays the same when the slug, name, price or stock changes", () => {
    const a = build([row()]).records[0].item_id;
    const b = build([row({ slug: "renamed", name: "Other name", listPrice: "1.00", availability: "ships_soon" })]).records[0].item_id;
    expect(a).toBe(b);
    expect(openaiItemId(7)).toBe("ZX-7");
  });

  it("never sends a sale price (the catalogue has no sale prices) and never a variant group (no selectable variants)", () => {
    const r = build([row()]).records[0] as unknown as Record<string, unknown>;
    expect(r.sale_price).toBeUndefined();
    expect(r.group_id).toBeUndefined();
    expect(r.listing_has_variations).toBeUndefined();
  });

  it("leaves shipping and returns out when the store states none (unknown is not free)", () => {
    const { records } = buildOpenAIFeed([row()], settings(), merchant, { siteUrl: "https://zeronixtech.com", returnDays: 0 }, pics(10, 11), NOW);
    expect(records[0].shipping_price).toBeUndefined();
    expect(records[0].accepts_returns).toBeUndefined();
    expect(records[0].return_policy).toBeUndefined();
  });

  it("orders records by item id so the file is stable", () => {
    const { records } = build([row({ id: 30, slug: "b" }), row({ id: 4, slug: "a", mpn: "X1" })]);
    expect(records.map((r) => r.item_id)).toEqual(["ZX-4", "ZX-30"]);
  });
});

describe("which products are left out, with a reason", () => {
  const reason = (over: Partial<OpenAIRow>, s?: OpenAIFeedSettings, p?: Map<number, PictureInfo>) => {
    const { records, issues } = build([row(over)], s, p);
    expect(records).toHaveLength(0);
    return issues.find((i) => i.severity === "error")!.code;
  };
  it("price on request, missing and zero prices", () => {
    expect(reason({ priceMode: "on_request" })).toBe("PRICE_ON_REQUEST");
    expect(reason({ priceMode: "hidden" })).toBe("PRICE_ON_REQUEST");
    expect(reason({ listPrice: null })).toBe("NO_PRICE");
    expect(reason({ listPrice: "0.00" })).toBe("NO_PRICE");
    expect(reason({ listPrice: "-5" })).toBe("NO_PRICE");
  });
  it("another currency, no brand, not sold in the UAE, left out by slug, part number or category", () => {
    expect(reason({ currency: "USD" })).toBe("CURRENCY_MISMATCH");
    expect(reason({ brand: " " })).toBe("NO_BRAND");
    expect(reason({ uaeAvailable: false })).toBe("NOT_SOLD_IN_UAE");
    expect(reason({}, settings({ excluded: ["HP-OMEN-16-AM0057NE"] }))).toBe("LEFT_OUT");
    expect(reason({}, settings({ excluded: ["d13pqea"] }))).toBe("LEFT_OUT");
    expect(reason({}, settings({ excluded: ["laptops"] }))).toBe("LEFT_OUT");
  });
  it("pictures: none, missing from the library, or not JPEG/PNG", () => {
    expect(reason({ images: [] })).toBe("NO_PICTURE");
    expect(reason({}, undefined, new Map())).toBe("PICTURE_MISSING");
    expect(reason({}, undefined, new Map([[10, { mime: "image/webp" }]]))).toBe("PICTURE_TYPE");
  });
});

describe("stock", () => {
  it("maps the site's labels to OpenAI's values, by the settings", () => {
    expect(build([row({ availability: "ships_soon" })]).records[0].availability).toBe("backorder");
    expect(build([row({ availability: "ships_soon" })], settings({ shipsSoon: "exclude" })).issues[0].code).toBe("SHIPS_SOON_LEFT_OUT");
    expect(build([row({ availability: "on_order" })]).issues[0].code).toBe("ON_ORDER_LEFT_OUT");
    expect(build([row({ availability: "on_order" })], settings({ onOrder: "backorder" })).records[0].availability).toBe("backorder");
  });
  it("does not trust an old in-stock label: unknown with a warning, or left out", () => {
    const old = row({ updatedAt: new Date("2026-08-01T00:00:00Z") });
    const sent = build([old]);
    expect(sent.records[0].availability).toBe("unknown");
    expect(sent.issues.map((i) => i.code)).toContain("STOCK_UNCONFIRMED");
    expect(build([old], settings({ staleStock: "exclude" })).issues[0].code).toBe("STOCK_STALE");
    expect(build([old], settings({ stockFreshDays: 0 })).records[0].availability).toBe("in_stock");
  });
});

describe("identifiers", () => {
  it("checks GTIN length and check digit and keeps leading zeros", () => {
    expect(validGtin("4006381333931")).toBe("4006381333931"); // EAN-13
    expect(validGtin("036000291452")).toBe("036000291452"); // UPC-A, leading zero
    expect(validGtin("96385074")).toBe("96385074"); // EAN-8
    expect(validGtin("00012345600012")).toBe("00012345600012"); // GTIN-14
    expect(validGtin("4006381333932")).toBeNull();
    expect(validGtin("400638133393")).toBeNull();
    expect(validGtin("4006-3813-3393-1")).toBeNull();
    expect(validGtin("D13PQEA")).toBeNull();
  });
  it("sends a valid barcode from the specs, drops a bad one with a warning, and never makes one up", () => {
    expect(build([row({ specs: { ean: "036000291452" } })]).records[0].gtin).toBe("036000291452");
    const bad = build([row({ specs: { ean: "036000291453" } })]);
    expect(bad.records[0].gtin).toBeUndefined();
    expect(bad.issues.map((i) => i.code)).toContain("BAD_GTIN");
    expect(build([row()]).records[0].gtin).toBeUndefined();
  });
  it("keeps the part number exactly (punctuation and case) and warns when there is none", () => {
    expect(build([row({ mpn: " 9S6-AE0311-411#ABV " })]).records[0].mpn).toBe("9S6-AE0311-411#ABV");
    expect(build([row({ mpn: "" })]).issues.map((i) => i.code)).toContain("NO_IDENTIFIER");
  });
  it("flags two products with the same part number", () => {
    const { records, issues } = build([row({ id: 1 }), row({ id: 2, slug: "copy" })]);
    expect(records).toHaveLength(2);
    expect(issues.filter((i) => i.code === "DUPLICATE_MPN").map((i) => i.productId)).toEqual([1, 2]);
  });
});

describe("titles", () => {
  it("adds only the template's spec values the name does not already say, plus the laptop part number", () => {
    // processor, memory and storage are already in the name; "No OS" is not a feature
    expect(openaiTitle(row())).toBe('HP OMEN 16-am0057ne, Core Ultra 7 255H, 16GB RAM, 512GB SSD, 16" 2K IPS 165Hz, D13PQEA');
  });
  it("puts the brand in front when the name lacks it", () => {
    expect(openaiTitle(row({ name: "ProBook 440 G11", specs: {}, mpn: "" }))).toBe("HP ProBook 440 G11");
  });
  it("never uses a value that covers a range of models", () => {
    expect(exactSpec("8 or 16 GB DDR5 depending on the part number")).toBe("");
    expect(exactSpec("Intel Core i3 / i5 / i7")).toBe("");
    expect(exactSpec("Up to 64 GB DDR5")).toBe("");
    expect(exactSpec("16GB")).toBe("16GB");
    const family = row({ name: "HP ProBook 440 G11", mpn: "", specs: { memory: "8 or 16 GB DDR5 depending on the part number", processor: "Intel Core Ultra 5 125U or Core Ultra 7 155U" } });
    expect(openaiTitle(family)).toBe("HP ProBook 440 G11");
  });
  it("stays within 150 characters, cutting at a whole word", () => {
    const t = openaiTitle(row({ name: `HP ${"EliteBook ".repeat(20)}` }));
    expect(t.length).toBeLessThanOrEqual(150);
    expect(t.endsWith("EliteBook")).toBe(true);
  });
  it("uses the desktop and workstation templates", () => {
    expect(productKind("desktops", "Desktops")).toBe("desktop");
    expect(productKind("workstations", "Workstations")).toBe("workstation");
    expect(productKind("network-switches", "Switches")).toBe("networking");
    expect(productKind("monitors", "Monitors")).toBe("monitor");
    expect(productKind("accessories", "Accessories")).toBe("other");
    const ws = row({ name: "Lenovo ThinkStation P3", brand: "Lenovo", mpn: "30GS0001UE", categorySlug: "workstations", category: "Workstations", specs: { processor: "Intel Core i9-14900K", memory: "32GB", storage: "1TB SSD", graphics: "NVIDIA RTX 2000 Ada 16GB" } });
    expect(openaiTitle(ws)).toBe("Lenovo ThinkStation P3, Intel Core i9-14900K, 32GB RAM, 1TB SSD, NVIDIA RTX 2000 Ada 16GB");
  });
});

describe("description, text and category", () => {
  it("is plain text: HTML removed, specs included, Arabic and other Unicode kept", () => {
    const r = build([row({ summary: "<p>لابتوب للألعاب</p><script>x</script> — “quoted” & more" })]).records[0];
    expect(r.description).not.toMatch(/<[a-z/]/i);
    expect(r.description).toContain("لابتوب للألعاب");
    expect(r.description).toContain("“quoted” & more");
    expect(r.description.length).toBeLessThanOrEqual(5000);
  });
  it("maps the category to a > path, from the Google category plus the narrower site category", () => {
    expect(openaiCategory(merchant, "gaming-laptops", "Gaming laptops")).toBe("Electronics > Computers > Laptops > Gaming laptops");
    expect(openaiCategory(merchant, "accessories", "Accessories")).toBe("Electronics > Accessories");
    expect(openaiCategory(merchant, "desktops", "Desktops")).toBe("Electronics > Computers > Desktop Computers");
    expect(openaiCategory(merchant, "laptops", "Laptops")).toBe("Electronics > Computers > Laptops");
    expect(openaiCategory({ ...merchant, categories: { monitors: { include: true, googleCategory: "305" } } }, "monitors", "Monitors")).toBe("Electronics > Video > Computer Monitors");
  });
  it("sends a weight only when the spec is one exact value", () => {
    expect(specWeight({ weight: "1.23 kg" })).toEqual({ weight: "1.23", unit: "kg" });
    expect(specWeight({ weight: "986 g" })).toEqual({ weight: "986", unit: "g" });
    expect(specWeight({ weight: "Starting at about 1.39 kg" })).toBeNull();
  });
});

describe("validation", () => {
  const good = () => build([row()]).records[0];
  it("rejects a row with a broken required field, money format, link or flag", () => {
    expect(validateRecord({ ...good(), title: "" })).toContain("title is empty");
    expect(validateRecord({ ...good(), price: "6,459 AED" })[0]).toMatch(/price/);
    expect(validateRecord({ ...good(), price: "0.00 AED" })[0]).toMatch(/price/);
    expect(validateRecord({ ...good(), url: "/products/x" })).toContain("url is not an http(s) link");
    expect(validateRecord({ ...good(), availability: "in stock" as OpenAIRecord["availability"] })[0]).toMatch(/availability/);
    expect(validateRecord({ ...good(), store_country: "UAE" })[0]).toMatch(/store_country/);
    expect(validateRecord({ ...good(), is_ads_eligible: true } as unknown as OpenAIRecord)).toContain("is_ads_eligible must be false");
    expect(validateRecord({ ...good(), is_eligible_checkout: true } as unknown as OpenAIRecord)).toContain("is_eligible_checkout must be false");
    expect(validateRecord({ ...good(), gtin: "4006381333932" })).toContain("gtin fails its check digit");
  });
});

describe("markets", () => {
  it("the UAE in AED is development only until OpenAI confirms it; never production-ready by default", () => {
    const m = marketStatus(OPENAI_DEFAULTS);
    expect(m.ready).toBe(false);
    expect(m.label).toBe("Development only");
    expect(marketStatus({ ...OPENAI_DEFAULTS, marketConfirmed: true }).ready).toBe(true);
  });
  it("a listed market is ready; a mismatched currency is not", () => {
    expect(marketStatus({ storeCountry: "US", currency: "USD", targetCountries: ["US"], marketConfirmed: false }).ready).toBe(true);
    expect(marketStatus({ storeCountry: "US", currency: "AED", targetCountries: ["US"], marketConfirmed: false }).ready).toBe(false);
  });
  it("the records keep the real store country whatever the market status", () => {
    expect(build([row()], settings({ marketConfirmed: false })).records[0].store_country).toBe("AE");
  });
});

describe("files", () => {
  const records = () => build([row({ id: 1, name: 'Dell 24" Monitor, "Pro"', mpn: "P2425H", brand: "Dell", categorySlug: "monitors", category: "Monitors" }), row({ id: 2, mpn: "X2" })]).records;
  it("JSONL: one complete object per line, no array, no internal fields, newline at the end", () => {
    const text = toJsonl(records());
    const lines = text.split("\n");
    expect(lines.at(-1)).toBe("");
    expect(lines).toHaveLength(3);
    const first = JSON.parse(lines[0]);
    expect(first.item_id).toBe("ZX-1");
    expect(first.title).toContain('"Pro"');
    expect(first.productId).toBeUndefined();
    expect(Object.keys(first)).toEqual(OPENAI_FIELDS.filter((k) => first[k] !== undefined));
    expect(text.startsWith("[")).toBe(false);
    expect(toJsonl([])).toBe("");
  });
  it("CSV: header row, quotes doubled, lists comma-separated in one cell, booleans lowercase", () => {
    const text = toCsv(records());
    const [head, first] = text.split("\r\n");
    expect(head).toBe(OPENAI_FIELDS.join(","));
    expect(first.startsWith('ZX-1,"Dell 24"" Monitor, ""Pro"", 16"" 2K IPS 165Hz",')).toBe(true);
    expect(first).toContain(",false,false");
    expect(toCsv([{ ...records()[1], additional_image_urls: ["https://x/a,b", "https://x/c"] }])).toContain('"https://x/a%2Cb,https://x/c"');
  });
  it("the website writes exactly the same files as the portal", () => {
    const rs = records().map(publicRecord);
    expect(SITE_FIELDS).toEqual(OPENAI_FIELDS);
    expect(siteJsonl(rs)).toBe(toJsonl(rs));
    expect(siteCsv(rs)).toBe(toCsv(rs));
  });
  it("the check report has one row per issue with code, severity and fix", () => {
    const { issues } = build([row({ mpn: "", priceMode: "on_request", id: 9 }), row({ mpn: "" })]);
    const csv = issuesCsv(issues, "2026-12-09T08:00:00Z").split("\r\n");
    expect(csv[0]).toBe("product_id,item_id,product,channel,code,severity,message,suggested_fix,checked_at");
    expect(csv.some((l) => l.includes("PRICE_ON_REQUEST,error"))).toBe(true);
    expect(csv.some((l) => l.includes("NO_IDENTIFIER,warning"))).toBe(true);
  });
});

describe("the public feed answer", () => {
  const feed = (over: Partial<SiteOpenAIFeedResponse> = {}): SiteOpenAIFeedResponse => ({ contract: 2, enabled: true, ready: false, status: "", updatedAt: "2026-12-01T00:00:00Z", records: build([row()]).records.map(publicRecord), ...over });
  const get = (headers: Record<string, string> = {}) => new Request("https://zeronixtech.com/feeds/openai/products.jsonl", { headers });
  it("503 instead of an empty feed when the portal is away or nothing came back, so readers keep their last copy", () => {
    expect(feedResponse(null, "jsonl", get()).status).toBe(503);
    expect(feedResponse(feed({ records: [] }), "jsonl", get()).status).toBe(503);
  });
  it("404 when switched off", () => {
    expect(feedResponse(feed({ enabled: false }), "csv", get()).status).toBe(404);
  });
  it("serves the file with its type, status, ETag and Last-Modified, and 304 when unchanged", async () => {
    const res = feedResponse(feed(), "jsonl", get());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/jsonl; charset=utf-8");
    expect(res.headers.get("X-Feed-Status")).toBe("development-only");
    expect(res.headers.get("Last-Modified")).toBe("Tue, 01 Dec 2026 00:00:00 GMT");
    expect((await res.text()).split("\n")[0]).toContain('"item_id":"ZX-184"');
    const etag = res.headers.get("ETag")!;
    expect(feedResponse(feed(), "jsonl", get({ "if-none-match": etag })).status).toBe(304);
    expect(feedResponse(feed({ ready: true }), "csv", get()).headers.get("X-Feed-Status")).toBe("ready");
  });
});

describe("the Google feed is unchanged", () => {
  it("builds the same items from the shared rows (the extra uaeAvailable and updatedAt fields are ignored)", () => {
    const r = row();
    const plain: Partial<OpenAIRow> = { ...r };
    delete plain.uaeAvailable;
    delete plain.updatedAt;
    const delivery = { fee: 0, freeAbove: 0, emirateFees: {} };
    expect(buildMerchantFeed([r], MERCHANT_DEFAULTS, delivery, NOW)).toEqual(buildMerchantFeed([plain as OpenAIRow], MERCHANT_DEFAULTS, delivery, NOW));
    expect(buildMerchantFeed([r], MERCHANT_DEFAULTS, delivery, NOW).items[0].id).toBe("hp-omen-16-am0057ne");
  });
});
