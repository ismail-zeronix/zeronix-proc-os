import { categorySetting, feedColor, feedDescription, GOOGLE_CATEGORIES, type MerchantRow, type MerchantSettings } from "./merchant-core";
import { highestDeliveryFee, type DeliveryRules } from "./store-core";

/**
 * ChatGPT product feed (OpenAI commerce file upload, "Product feed schema", Stable; read 2026-12-09 at
 * developers.openai.com/commerce/specs/file-upload/products). Organic search only: ads and ChatGPT checkout are always
 * off. Built from the same published products as the Google Merchant Center feed (merchant-core.ts: MerchantRow,
 * feedDescription, category settings), so the two channels never disagree about a product. Pure, so
 * tests/website-openai-feed.test.ts can check it; lib/website/openai-feed.ts reads the database.
 */

// ---------- markets ----------

/**
 * What OpenAI's Stable schema says about markets on 2026-12-09: "The standard OpenAI-format upload currently targets
 * the US", the shared format "currently represents US, CA, and MX", and other markets only "after OpenAI confirms the
 * integration and its allowed countries and currencies". The UAE (AE) and AED are not mentioned anywhere.
 */
export const OPENAI_SPEC_CHECKED = "2026-12-09";
export const OPENAI_MARKETS: Record<string, string> = { US: "USD", CA: "CAD", MX: "MXN" };

export type MarketStatus =
  | { ready: true; label: string }
  | { ready: false; label: string; reason: string };

/** Production-ready only for a market OpenAI lists, or one OpenAI has confirmed for this account (marketConfirmed). */
export function marketStatus(s: Pick<OpenAIFeedSettings, "storeCountry" | "currency" | "targetCountries" | "marketConfirmed">): MarketStatus {
  const listed = OPENAI_MARKETS[s.storeCountry] === s.currency && s.targetCountries.every((c) => c in OPENAI_MARKETS);
  if (listed) return { ready: true, label: `${s.storeCountry} / ${s.currency}: a market OpenAI lists` };
  if (s.marketConfirmed) return { ready: true, label: `${s.storeCountry} / ${s.currency}: confirmed by OpenAI for this account` };
  return {
    ready: false,
    label: "Development only",
    reason: `OpenAI's product feed lists only ${Object.keys(OPENAI_MARKETS).join(", ")} (checked ${OPENAI_SPEC_CHECKED}); ${s.storeCountry} / ${s.currency} is not among them. The feed can be built and checked, but it is not ready to submit until OpenAI confirms ${s.storeCountry} / ${s.currency} for the Zeronix account.`,
  };
}

// ---------- settings ----------

export interface OpenAIFeedSettings {
  /** Off: /feeds/openai/products.jsonl and .csv answer 404. Previews and downloads in the portal still work. */
  enabled: boolean;
  sellerName: string;
  /** ISO 3166-1 alpha-2: where the store is. Never changed to pass a market check. */
  storeCountry: string;
  /** Where the products are sold; the shop checks out in the UAE only (owner 2026-12-03). */
  targetCountries: string[];
  /** Products priced in another currency are left out. */
  currency: string;
  /** Tick only after OpenAI confirms this country and currency for the Zeronix account in Business Hub. */
  marketConfirmed: boolean;
  /** Organic ChatGPT search. Ads and checkout are not settings: the feed always sends them as false. */
  searchEligible: boolean;
  /** "Ships in 2–5 days" products. */
  shipsSoon: "backorder" | "exclude";
  /** "Ordered in for you" products (supplier-based). */
  onOrder: "backorder" | "exclude";
  /**
   * The stock label is set by hand, so an "in stock" label nobody has touched for this many days is not trusted;
   * 0 = always trust it. What happens then: send "unknown" or leave the product out.
   */
  stockFreshDays: number;
  staleStock: "unknown" | "exclude";
  /** Product slugs, part numbers or category slugs kept out of this feed only. */
  excluded: string[];
}

export const OPENAI_DEFAULTS: OpenAIFeedSettings = {
  enabled: false,
  sellerName: "Zeronix Tech",
  storeCountry: "AE",
  targetCountries: ["AE"],
  currency: "AED",
  marketConfirmed: false,
  searchEligible: true,
  shipsSoon: "backorder",
  onOrder: "exclude",
  stockFreshDays: 60,
  staleStock: "unknown",
  excluded: [],
};

// ---------- the record ----------

export type OpenAIAvailability = "in_stock" | "out_of_stock" | "pre_order" | "backorder" | "unknown";
export const OPENAI_AVAILABILITY: readonly OpenAIAvailability[] = ["in_stock", "out_of_stock", "pre_order", "backorder", "unknown"];

/** One row of the feed, in the Stable schema's own field names. Optional fields are left out when there is no value. */
export interface OpenAIRecord {
  item_id: string;
  title: string;
  description: string;
  url: string;
  brand: string;
  seller_name: string;
  seller_url: string;
  image_url: string;
  additional_image_urls?: string[];
  price: string;
  availability: OpenAIAvailability;
  target_countries: string[];
  store_country: string;
  condition: "new";
  product_category?: string;
  mpn?: string;
  gtin?: string;
  color?: string;
  weight?: string;
  item_weight_unit?: "g" | "kg" | "oz" | "lb";
  shipping_price?: string;
  accepts_returns?: boolean;
  return_deadline_in_days?: number;
  return_policy?: string;
  is_eligible_search: boolean;
  is_ads_eligible: false;
  is_eligible_checkout: false;
}

/** Column order for the CSV file (and the order keys are written in JSONL). */
export const OPENAI_FIELDS: (keyof OpenAIRecord)[] = [
  "item_id",
  "title",
  "description",
  "url",
  "brand",
  "seller_name",
  "seller_url",
  "image_url",
  "additional_image_urls",
  "price",
  "availability",
  "target_countries",
  "store_country",
  "condition",
  "product_category",
  "mpn",
  "gtin",
  "color",
  "weight",
  "item_weight_unit",
  "shipping_price",
  "accepts_returns",
  "return_deadline_in_days",
  "return_policy",
  "is_eligible_search",
  "is_ads_eligible",
  "is_eligible_checkout",
];

/** Permanent: the database id never changes, unlike the slug, name, price or stock. */
export const openaiItemId = (productId: number) => `ZX-${productId}`;

// ---------- identifiers ----------

/** GTIN-8/12/13/14 with a valid check digit; the value as given (leading zeros kept), or null. */
export function validGtin(raw: string): string | null {
  const v = raw.trim();
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(v)) return null;
  const digits = [...v].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((t, d, i) => t + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check ? v : null;
}

const GTIN_KEYS = ["gtin", "ean", "upc", "barcode"];

/** A barcode typed into the product's specifications (there is no GTIN column); "" when there is none. */
export function specGtin(specs: Record<string, string>): string {
  for (const k of GTIN_KEYS) if (specs[k]?.trim()) return specs[k].trim();
  return "";
}

// ---------- titles ----------

export type ProductKind = "laptop" | "desktop" | "workstation" | "server" | "networking" | "monitor" | "other";

export function productKind(categorySlug: string, category: string): ProductKind {
  const s = `${categorySlug} ${category}`.toLowerCase();
  if (/workstation/.test(s)) return "workstation";
  if (/laptop|notebook/.test(s)) return "laptop";
  if (/server/.test(s)) return "server";
  if (/network|switch|router|firewall|wireless|wi-?fi/.test(s)) return "networking";
  if (/monitor|display/.test(s)) return "monitor";
  if (/desktop|\bpcs?\b|all-in-one|aio|mini-pc/.test(s)) return "desktop";
  return "other";
}

/** Spec keys added to a title, in order, when the name does not already say them (the brief's templates, using our spec keys). */
const TITLE_SPECS: Record<ProductKind, string[]> = {
  laptop: ["processor", "memory", "storage", "display", "os"],
  desktop: ["processor", "memory", "storage", "form_factor", "os"],
  workstation: ["processor", "memory", "storage", "graphics"],
  server: ["form_factor", "processor", "memory", "storage"],
  networking: ["device_type", "ports", "speed", "poe"],
  monitor: ["display", "resolution", "panel", "refresh_rate"],
  other: [],
};

/** A spec value that describes one exact product, not a range of models ("8 or 16 GB depending on the part number"). */
export function exactSpec(v: string | undefined): string {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 40) return "";
  if (/\b(or|to|up to|depending|e\.g|starting|options?|varies|from|optional|choice|configurable)\b|\/|~|…|\.\.\./i.test(t)) return "";
  if (/^(no|none|n\/a|without)\b/i.test(t)) return "";
  return t;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** "Intel Core Ultra 7 255H Processor" → "coreultra7255h": what a name has to contain to already say it. */
const essence = (v: string) =>
  squash(
    v
      .replace(/^(intel|amd|nvidia|qualcomm|apple|microsoft)\s+/i, "")
      .replace(/\s+(processor|cpu|gpu|graphics|ram|memory)$/i, ""),
  );

const TITLE_MAX = 150;

/**
 * A search-friendly title from verified data only: the product's own name, with the brand in front if missing, then
 * the template's spec values the name does not already state, then (laptops) the part number. Stops before 150
 * characters. When nothing can be added, the existing name is used unchanged.
 */
/** The product's name with the brand in front when the name does not start with it. */
export function brandedName(r: Pick<MerchantRow, "name" | "brand">): string {
  const name = r.name.replace(/\s+/g, " ").trim();
  const brand = r.brand.trim();
  return brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name;
}

export function openaiTitle(r: Pick<MerchantRow, "name" | "brand" | "specs" | "mpn" | "categorySlug" | "category">): string {
  let title = brandedName(r);
  // cut at the last whole word that fits
  if (title.length > TITLE_MAX) return title.slice(0, TITLE_MAX + 1).replace(/[\s,;:-]+\S*$/, "");
  const kind = productKind(r.categorySlug, r.category);
  const parts: string[] = [];
  for (const key of TITLE_SPECS[kind]) {
    let v = exactSpec(r.specs[key]);
    if (!v) continue;
    if (key === "memory" && !/\b(ram|memory)\b/i.test(v)) v = `${v} RAM`;
    if (squash(title + parts.join(" ")).includes(essence(v))) continue;
    parts.push(v);
  }
  const mpn = r.mpn.trim();
  if (kind === "laptop" && mpn && !squash(title).includes(squash(mpn))) parts.push(mpn);
  for (const p of parts) {
    if (`${title}, ${p}`.length > TITLE_MAX) break;
    title = `${title}, ${p}`;
  }
  return title;
}

// ---------- category, weight ----------

/**
 * "Electronics > Computers > Laptops > Gaming laptops": the Google category set (or guessed) for the site category in
 * Website › Settings › Google Merchant Center, then the site's own category when it is narrower.
 */
export function openaiCategory(merchant: MerchantSettings, categorySlug: string, category: string): string {
  const google = GOOGLE_CATEGORIES.find((g) => g.id === categorySetting(merchant, categorySlug).googleCategory)?.path ?? "";
  const leaf = category.trim();
  if (!google) return leaf ? `Electronics > ${leaf}` : "";
  const last = google.split(" > ").pop()!.toLowerCase();
  // "Desktops" under "Desktop Computers" says nothing new; "Business laptops" under "Laptops" does
  const stem = squash(leaf).replace(/e?s$/, "");
  return leaf && !squash(last).includes(stem) ? `${google} > ${leaf}` : google;
}

/** "1.23 kg" → weight + unit; "Starting at about 1.39 kg" is a range, so nothing. */
export function specWeight(specs: Record<string, string>): { weight: string; unit: "g" | "kg" | "oz" | "lb" } | null {
  const m = /^(\d+(?:\.\d+)?)\s*(kg|g|lbs?|oz)$/i.exec((specs.weight ?? "").trim());
  if (!m || !(Number(m[1]) > 0)) return null;
  const u = m[2].toLowerCase();
  return { weight: m[1], unit: u.startsWith("lb") ? "lb" : (u as "g" | "kg" | "oz") };
}

// ---------- building ----------

/** Error codes, kept stable for exports and tests. */
export type FeedCode =
  | "LEFT_OUT"
  | "NOT_SOLD_IN_UAE"
  | "PRICE_ON_REQUEST"
  | "NO_PRICE"
  | "CURRENCY_MISMATCH"
  | "NO_BRAND"
  | "NO_PICTURE"
  | "PICTURE_MISSING"
  | "PICTURE_TYPE"
  | "SHIPS_SOON_LEFT_OUT"
  | "ON_ORDER_LEFT_OUT"
  | "STOCK_STALE"
  | "INVALID_RECORD"
  | "DUPLICATE_ID"
  // warnings
  | "STOCK_UNCONFIRMED"
  | "NO_IDENTIFIER"
  | "BAD_GTIN"
  | "DUPLICATE_MPN"
  | "SHORT_DESCRIPTION"
  | "TITLE_CUT"
  | "ONE_PICTURE"
  | "PICTURE_UNREADABLE";

export interface FeedIssue {
  productId: number;
  itemId: string;
  slug: string;
  name: string;
  categorySlug: string;
  code: FeedCode;
  severity: "error" | "warning";
  message: string;
  fix: string;
}

/** What the builder needs about each product's main picture (site_media), read in one query. */
export type PictureInfo = { mime: string } | undefined;

/** Plain language and the fix for every code. Errors keep the product out; warnings do not. */
export const FEED_CODES: Record<FeedCode, { severity: "error" | "warning"; message: string; fix: string }> = {
  LEFT_OUT: { severity: "error", message: "Left out of the ChatGPT feed by you", fix: "Remove it from the left-out list to send it" },
  NOT_SOLD_IN_UAE: { severity: "error", message: "Marked as not sold in the UAE", fix: "Tick UAE available on the product if it is sold here" },
  PRICE_ON_REQUEST: { severity: "error", message: "Price on request: no public price to send", fix: "Sell it online with a confirmed price, or keep it quote-only (it stays on the site)" },
  NO_PRICE: { severity: "error", message: "No price, or a zero price", fix: "Enter the selling price including VAT" },
  CURRENCY_MISMATCH: { severity: "error", message: "Priced in a currency other than the feed's", fix: "Price it in the store currency" },
  NO_BRAND: { severity: "error", message: "No brand: OpenAI needs the manufacturer on every item", fix: "Pick the brand on the product" },
  NO_PICTURE: { severity: "error", message: "No picture", fix: "Add a product picture" },
  PICTURE_MISSING: { severity: "error", message: "The main picture is missing from the media library", fix: "Upload the picture again" },
  PICTURE_TYPE: { severity: "error", message: "The main picture is not JPEG or PNG, which OpenAI asks for", fix: "Upload the main picture as JPEG or PNG" },
  SHIPS_SOON_LEFT_OUT: { severity: "error", message: "Ships soon: left out by the feed settings", fix: "Send ships-soon products as backorder in the settings" },
  ON_ORDER_LEFT_OUT: { severity: "error", message: "Ordered in for you: left out by the feed settings", fix: "Send on-order products as backorder in the settings, or update the stock label" },
  STOCK_STALE: { severity: "error", message: "In-stock label not confirmed recently: left out", fix: "Open the product, confirm the stock label and save it" },
  INVALID_RECORD: { severity: "error", message: "The row breaks the OpenAI schema", fix: "See the detail and correct the product" },
  DUPLICATE_ID: { severity: "error", message: "The same item id twice", fix: "Report this: ids come from the database" },
  STOCK_UNCONFIRMED: { severity: "warning", message: "In-stock label not confirmed recently: sent as unknown", fix: "Open the product, confirm the stock label and save it" },
  NO_IDENTIFIER: { severity: "warning", message: "No part number or barcode: harder to match", fix: "Add the manufacturer part number" },
  BAD_GTIN: { severity: "warning", message: "The barcode in the specs is not a valid GTIN, so it is not sent", fix: "Correct the EAN/UPC (8, 12, 13 or 14 digits) or remove it" },
  DUPLICATE_MPN: { severity: "warning", message: "Another product in the feed has the same part number", fix: "Merge or archive the duplicate product" },
  SHORT_DESCRIPTION: { severity: "warning", message: "Short description", fix: "Add a summary or highlights" },
  TITLE_CUT: { severity: "warning", message: "Name over 150 characters: cut in the feed", fix: "Shorten the product name" },
  ONE_PICTURE: { severity: "warning", message: "Only one picture", fix: "Add more angles" },
  PICTURE_UNREADABLE: { severity: "warning", message: "The main picture file could not be read", fix: "Upload the picture again" },
};

/** What the feed needs about the site (its address) and the store (delivery and returns). */
export interface FeedContext {
  siteUrl: string;
  delivery?: DeliveryRules;
  returnDays: number;
}

export interface OpenAIRow extends MerchantRow {
  uaeAvailable: boolean;
  updatedAt: Date;
}

const money = (n: number, currency: string) => `${n.toFixed(2)} ${currency}`;

/**
 * The feed: one record per eligible product (there are no selectable variants on the site, so no group_id), each
 * product left out with a coded reason, and warnings on the ones that go in. Records are ordered by item id.
 */
export function buildOpenAIFeed(rows: OpenAIRow[], s: OpenAIFeedSettings, merchant: MerchantSettings, ctx: FeedContext, pictures: Map<number, PictureInfo>, now = new Date()) {
  const site = ctx.siteUrl.replace(/\/+$/, "");
  const records: (OpenAIRecord & { productId: number })[] = [];
  const issues: FeedIssue[] = [];
  const excluded = new Set(s.excluded.map((x) => x.trim().toLowerCase()).filter(Boolean));
  const add = (r: OpenAIRow, code: FeedCode, detail = "") => {
    const c = FEED_CODES[code];
    issues.push({ productId: r.id, itemId: openaiItemId(r.id), slug: r.slug, name: r.name, categorySlug: r.categorySlug, code, severity: c.severity, message: detail ? `${c.message}: ${detail}` : c.message, fix: c.fix });
  };
  const freshMs = s.stockFreshDays > 0 ? s.stockFreshDays * 86400_000 : Infinity;

  for (const r of [...rows].sort((a, b) => a.id - b.id)) {
    const price = Number(r.listPrice ?? 0);
    const pic = r.images[0]?.fileId ? pictures.get(r.images[0].fileId) : undefined;
    const stale = r.availability === "in_stock" && now.getTime() - r.updatedAt.getTime() > freshMs;
    const reason: FeedCode | null =
      excluded.has(r.slug.toLowerCase()) || (r.mpn && excluded.has(r.mpn.trim().toLowerCase())) || excluded.has(r.categorySlug.toLowerCase())
        ? "LEFT_OUT"
        : !r.uaeAvailable
          ? "NOT_SOLD_IN_UAE"
          : r.priceMode !== "public"
            ? "PRICE_ON_REQUEST"
            : !(price > 0)
              ? "NO_PRICE"
              : (r.currency || "AED") !== s.currency
                ? "CURRENCY_MISMATCH"
                : !r.brand.trim()
                  ? "NO_BRAND"
                  : !r.images[0]?.fileId
                    ? "NO_PICTURE"
                    : !pic
                      ? "PICTURE_MISSING"
                      : !/^image\/(jpeg|png)$/.test(pic.mime)
                        ? "PICTURE_TYPE"
                        : r.availability === "ships_soon" && s.shipsSoon === "exclude"
                          ? "SHIPS_SOON_LEFT_OUT"
                          : r.availability === "on_order" && s.onOrder === "exclude"
                            ? "ON_ORDER_LEFT_OUT"
                            : stale && s.staleStock === "exclude"
                              ? "STOCK_STALE"
                              : null;
    if (reason) {
      add(r, reason, reason === "PICTURE_TYPE" ? pic!.mime : "");
      continue;
    }

    const availability: OpenAIAvailability = r.availability === "in_stock" ? (stale ? "unknown" : "in_stock") : "backorder";
    const rawGtin = specGtin(r.specs);
    const gtin = rawGtin ? validGtin(rawGtin) : null;
    const weight = specWeight(r.specs);
    const mpn = r.mpn.trim();
    const description = feedDescription(r);
    const color = feedColor(r.specs);
    const category = openaiCategory(merchant, r.categorySlug, r.category);
    const rec: OpenAIRecord & { productId: number } = {
      productId: r.id,
      item_id: openaiItemId(r.id),
      title: openaiTitle(r),
      description,
      url: `${site}/products/${r.categorySlug}/${r.slug}`,
      brand: r.brand.trim(),
      seller_name: s.sellerName.trim(),
      seller_url: site,
      image_url: `${site}/media/${r.images[0].fileId}`,
      price: money(price, s.currency),
      availability,
      target_countries: [...s.targetCountries],
      store_country: s.storeCountry,
      condition: "new",
      is_eligible_search: s.searchEligible,
      is_ads_eligible: false,
      is_eligible_checkout: false,
    };
    const more = r.images
      .slice(1)
      .filter((i) => i.fileId)
      .slice(0, 10)
      .map((i) => `${site}/media/${i.fileId}`);
    if (more.length) rec.additional_image_urls = more;
    if (category) rec.product_category = category;
    if (mpn) rec.mpn = mpn;
    if (gtin) rec.gtin = gtin;
    if (color) rec.color = color;
    if (weight) {
      rec.weight = weight.weight;
      rec.item_weight_unit = weight.unit;
    }
    // only what the store settings state: no delivery rules means the charge is unknown, not free
    if (ctx.delivery) rec.shipping_price = money(highestDeliveryFee(ctx.delivery, price), s.currency);
    if (ctx.returnDays > 0) {
      rec.accepts_returns = true;
      rec.return_deadline_in_days = ctx.returnDays;
      rec.return_policy = `${site}/returns`;
    }

    const problems = validateRecord(rec);
    if (problems.length) {
      add(r, "INVALID_RECORD", problems.join("; "));
      continue;
    }
    records.push(rec);
    if (stale) add(r, "STOCK_UNCONFIRMED", `last saved ${r.updatedAt.toISOString().slice(0, 10)}`);
    if (rawGtin && !gtin) add(r, "BAD_GTIN", rawGtin);
    if (!mpn && !gtin) add(r, "NO_IDENTIFIER");
    if (description.length < 150) add(r, "SHORT_DESCRIPTION", `${description.length} characters`);
    if (brandedName(r).length > TITLE_MAX) add(r, "TITLE_CUT");
    if (r.images.length < 2) add(r, "ONE_PICTURE");
  }

  // duplicates: ids come from the database so cannot repeat, but the check stays as a guard; part numbers can
  const seen = new Set<string>();
  const byMpn = new Map<string, number[]>();
  const kept = records.filter((rec) => {
    if (seen.has(rec.item_id)) {
      const r = rows.find((x) => x.id === rec.productId)!;
      add(r, "DUPLICATE_ID", rec.item_id);
      return false;
    }
    seen.add(rec.item_id);
    if (rec.mpn) byMpn.set(rec.mpn.toLowerCase(), [...(byMpn.get(rec.mpn.toLowerCase()) ?? []), rec.productId]);
    return true;
  });
  for (const ids of byMpn.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) add(rows.find((x) => x.id === id)!, "DUPLICATE_MPN", rows.find((x) => x.id === id)!.mpn);
  }
  return { records: kept, issues };
}

// ---------- validation ----------

const MONEY = /^(0|[1-9]\d*)\.\d{2} [A-Z]{3}$/;
const COUNTRY = /^[A-Z]{2}$/;
const isUrl = (u: unknown) => typeof u === "string" && /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(u);

/**
 * The last gate before a row goes out: every required field present and typed as the Stable schema says, lengths,
 * money format, availability values, https links, and the three eligibility flags (search on, ads and checkout off).
 * Returns the problems; an empty list means the row is valid.
 */
export function validateRecord(rec: OpenAIRecord): string[] {
  const p: string[] = [];
  for (const k of ["item_id", "title", "description", "brand", "seller_name"] as const) if (typeof rec[k] !== "string" || !rec[k].trim()) p.push(`${k} is empty`);
  if (rec.title.length > TITLE_MAX) p.push("title over 150 characters");
  if (rec.description.length > 5000) p.push("description over 5,000 characters");
  if (/<[a-z/][^>]*>/i.test(rec.description)) p.push("description has HTML");
  for (const k of ["url", "image_url", "seller_url"] as const) if (!isUrl(rec[k])) p.push(`${k} is not an http(s) link`);
  for (const u of rec.additional_image_urls ?? []) if (!isUrl(u)) p.push(`additional image ${u} is not an http(s) link`);
  if (rec.return_policy !== undefined && !isUrl(rec.return_policy)) p.push("return_policy is not an http(s) link");
  if (!MONEY.test(rec.price) || !(parseFloat(rec.price) > 0)) p.push(`price "${rec.price}" is not "1234.00 AED" above zero`);
  if (rec.shipping_price !== undefined && (!MONEY.test(rec.shipping_price) || rec.shipping_price.slice(-3) !== rec.price.slice(-3))) p.push("shipping_price is not in the price's format and currency");
  if (!OPENAI_AVAILABILITY.includes(rec.availability)) p.push(`availability "${rec.availability}" is not allowed`);
  if (!rec.target_countries.length || !rec.target_countries.every((c) => COUNTRY.test(c))) p.push("target_countries must be two-letter country codes");
  if (!COUNTRY.test(rec.store_country)) p.push("store_country must be a two-letter country code");
  if (rec.gtin !== undefined && !validGtin(rec.gtin)) p.push("gtin fails its check digit");
  if (rec.mpn !== undefined && !rec.brand) p.push("mpn needs a brand");
  if (rec.weight !== undefined && (!(Number(rec.weight) > 0) || !rec.item_weight_unit)) p.push("weight needs a positive number and a unit");
  if (rec.return_deadline_in_days !== undefined && (!Number.isInteger(rec.return_deadline_in_days) || rec.return_deadline_in_days <= 0 || rec.accepts_returns !== true)) p.push("return window needs accepts_returns and whole days");
  if (typeof rec.is_eligible_search !== "boolean") p.push("is_eligible_search must be true or false");
  // never paid placement, never ChatGPT checkout: customers buy on zeronixtech.com
  if (rec.is_ads_eligible !== false) p.push("is_ads_eligible must be false");
  if (rec.is_eligible_checkout !== false) p.push("is_eligible_checkout must be false");
  return p;
}

// ---------- files ----------

/** The record as written: schema fields only (no internal productId), in OPENAI_FIELDS order, empty values left out. */
export function publicRecord(rec: OpenAIRecord): OpenAIRecord {
  const out: Record<string, unknown> = {};
  for (const k of OPENAI_FIELDS) if (rec[k] !== undefined) out[k] = rec[k];
  return out as unknown as OpenAIRecord;
}

/** JSON Lines: one complete UTF-8 JSON object per line, no enclosing array, newline at the end. */
export function toJsonl(records: OpenAIRecord[]): string {
  return records.map((r) => JSON.stringify(publicRecord(r))).join("\n") + (records.length ? "\n" : "");
}

const csvCell = (v: unknown): string => {
  if (v === undefined || v === null) return "";
  // lists: comma-separated in one cell, commas inside a link percent-encoded (Stable schema, "Lists in CSV")
  const text = Array.isArray(v) ? v.map((x) => String(x).replace(/,/g, "%2C")).join(",") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV with a header row; cells with commas, quotes or line breaks are quoted, quotes doubled; booleans lowercase. */
export function toCsv(records: OpenAIRecord[]): string {
  const lines = [OPENAI_FIELDS.join(","), ...records.map((r) => OPENAI_FIELDS.map((k) => csvCell(r[k])).join(","))];
  return lines.join("\r\n") + "\r\n";
}

/** The check results as CSV, for "Export validation report". */
export function issuesCsv(issues: (FeedIssue & { at?: string })[], at: string): string {
  const head = ["product_id", "item_id", "product", "channel", "code", "severity", "message", "suggested_fix", "checked_at"];
  const rows = issues.map((i) => [i.productId, i.itemId, i.name, "openai", i.code, i.severity, i.message, i.fix, at].map(csvCell).join(","));
  return [head.join(","), ...rows].join("\r\n") + "\r\n";
}
