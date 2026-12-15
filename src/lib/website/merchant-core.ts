import type { SiteMerchantItem } from "./contract";
import type { SiteImage, SiteSpecTemplate } from "./types";
import { effectivePrice, highestDeliveryFee, type DeliveryRules } from "./store-core";

/** GTIN-8/12/13/14 with a valid check digit; the value as given (leading zeros kept), or null. */
export function validGtin(raw: string): string | null {
  const v = raw.trim();
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(v)) return null;
  const digits = [...v].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((t, d, i) => t + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check ? v : null;
}

/**
 * Google Merchant Center feed (owner 2026-12-02): which published products go to Google, and how each item is filled
 * in, following Google's product data specification (support.google.com/merchants/answer/7052112). Pure, so
 * tests/website-merchant.test.ts can check it; lib/website/merchant.ts reads the database and the pictures.
 */

/** Google product taxonomy (2021-09-21, taxonomy-with-ids.en-US.txt): the categories this shop sells in. */
export const GOOGLE_CATEGORIES = [
  { id: "328", path: "Electronics > Computers > Laptops" },
  { id: "325", path: "Electronics > Computers > Desktop Computers" },
  { id: "331", path: "Electronics > Computers > Computer Servers" },
  { id: "8539", path: "Electronics > Computers > Thin & Zero Clients" },
  { id: "4745", path: "Electronics > Computers > Tablet Computers" },
  { id: "278", path: "Electronics > Computers" },
  { id: "305", path: "Electronics > Video > Computer Monitors" },
  { id: "279", path: "Electronics > Electronics Accessories > Computer Accessories" },
  { id: "300", path: "Electronics > Electronics Accessories > Computer Accessories > Laptop Docking Stations" },
  { id: "285", path: "Electronics > Electronics Accessories > Computer Components" },
  { id: "297", path: "Electronics > Electronics Accessories > Computer Components > I/O Cards & Adapters > Video Cards & Adapters" },
  { id: "303", path: "Electronics > Electronics Accessories > Computer Components > Input Devices > Keyboards" },
  { id: "304", path: "Electronics > Electronics Accessories > Computer Components > Input Devices > Mice & Trackballs" },
  { id: "380", path: "Electronics > Electronics Accessories > Computer Components > Storage Devices > Hard Drives" },
  { id: "288", path: "Electronics > Electronics Accessories > Memory" },
  { id: "342", path: "Electronics > Networking" },
  { id: "500106", path: "Electronics > Print, Copy, Scan & Fax > Printers, Copiers & Fax Machines" },
  { id: "543627", path: "Electronics > Audio > Audio Components > Headphones & Headsets > Headsets" },
  { id: "312", path: "Cameras & Optics > Cameras > Webcams" },
  { id: "313", path: "Software > Computer Software" },
] as const;

/** A first guess for a site category the owner has not set yet; mixed categories are left to Google. */
const CATEGORY_GUESS: Record<string, string> = {
  laptops: "328",
  "business-laptops": "328",
  "gaming-laptops": "328",
  desktops: "325",
  "gaming-pcs": "325",
  servers: "331",
  monitors: "305",
  software: "313",
};

export interface MerchantCategory {
  include: boolean;
  /** Google taxonomy id, "" = let Google decide. */
  googleCategory: string;
}

export interface MerchantSettings {
  /** Off: /feed/google.xml answers 404. */
  enabled: boolean;
  /** By site category slug; a category not listed is included with a guessed Google category. */
  categories: Record<string, MerchantCategory>;
  /** Slugs or part numbers kept out of the feed, whatever their category. */
  excluded: string[];
  /** "Ships soon" products: 0 = leave out; otherwise sent as backorder, available in this many days. */
  backorderDays: number;
  /** Delivery on each item (price from Website › Settings › Store), so Google shows it even before Merchant Center shipping is set. */
  shipping: { enabled: boolean; minHandlingDays: number; maxHandlingDays: number; minTransitDays: number; maxTransitDays: number };
  /**
   * The most products sent to Google; 0 = no limit. For an account whose product limit (quota) is smaller than the
   * catalogue (owner 2026-12-02: "Over capacity, items rejected"). The best items go first: in stock, fewest warnings,
   * most pictures. Raise it when Google grants more.
   */
  maxItems?: number;
}

/** 2–4 working days in all: handling 0–1, transit 2–3 (Website › Settings › Store says "2–4 working days"). */
export const MERCHANT_DEFAULTS: MerchantSettings = {
  enabled: true,
  categories: {},
  excluded: [],
  backorderDays: 0,
  shipping: { enabled: true, minHandlingDays: 0, maxHandlingDays: 1, minTransitDays: 2, maxTransitDays: 3 },
  maxItems: 0,
};

export function categorySetting(s: MerchantSettings, slug: string): MerchantCategory {
  return s.categories[slug] ?? { include: true, googleCategory: CATEGORY_GUESS[slug] ?? "" };
}

/** A published product with what the feed needs (lib/website/merchant.ts reads it). */
export interface MerchantRow {
  id: number;
  slug: string;
  name: string;
  summary: string;
  highlights: string[];
  specs: Record<string, string>;
  images: SiteImage[];
  priceMode: "hidden" | "on_request" | "public";
  listPrice: string | null;
  /** The sale (store-core.ts effectivePrice); optional so older callers and tests need not set it. */
  salePrice?: string | null;
  saleStartsAt?: Date | null;
  saleEndsAt?: Date | null;
  /** EAN / UPC; "" or missing when unknown. */
  gtin?: string;
  currency: string;
  mpn: string;
  availability: "in_stock" | "ships_soon" | "on_order";
  brand: string;
  category: string;
  categorySlug: string;
  template: SiteSpecTemplate | null;
}

export type SkipReason = "Price on request" | "No picture" | "No price" | "Category left out" | "Left out by you" | "On order" | "Ships soon (left out)" | "Over your item limit";

export interface MerchantIssue {
  productId: number;
  slug: string;
  name: string;
  categorySlug: string;
  text: string;
}

/** Item ids may be 50 characters at most: long slugs keep their start plus a short stable hash (same as before 2026-12-02). */
export function feedId(slug: string): string {
  if (slug.length <= 50) return slug;
  let h = 5381;
  for (const c of slug) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return `${slug.slice(0, 41)}-${h.toString(36).slice(0, 8)}`;
}

const clean = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Spec values in the category template's order, with its labels ("Processor: Intel Core Ultra 7 165H"). */
function specLines(r: MerchantRow): string[] {
  const fields = r.template?.groups.flatMap((g) => g.fields) ?? [];
  const label = new Map(fields.map((f) => [f.key, f.label]));
  const keys = [...fields.map((f) => f.key), ...Object.keys(r.specs)].filter((k, i, a) => a.indexOf(k) === i && r.specs[k]?.trim());
  return keys.map((k) => `${label.get(k) ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}: ${clean(r.specs[k])}`);
}

/**
 * Plain text about the product only (Google: no links, no store or delivery talk): the written summary, the highlights,
 * then the full specifications. Never cut mid-word below Google's 5000 characters.
 */
export function feedDescription(r: MerchantRow): string {
  const parts = [clean(r.summary), ...r.highlights.map(clean), ...specLines(r)].filter(Boolean).map((p) => (/[.!?:]$/.test(p) ? p : `${p}.`));
  const text = parts.join(" ") || `${r.name}.`;
  if (text.length <= 5000) return text;
  return `${text.slice(0, 4999).replace(/\s+\S*$/, "")}…`;
}

/** Google's colour rules: words only (no numbers or codes), at most 40 characters, no "N/A" or "multicolor". */
export function feedColor(specs: Record<string, string>): string {
  const c = clean(specs.colour ?? specs.color ?? "");
  if (!c || c.length > 40 || /\d|#|n\/a|multi/i.test(c)) return "";
  return c;
}

/** A short description is allowed but weak: Google matches searches on it. */
const SHORT_DESCRIPTION = 150;

export function dubaiDate(d: Date): string {
  return new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
}

/**
 * The feed: items for Google, the products left out (with the reason) and what to improve on the items that go in.
 * `delivery` is the store's delivery rules; the item shipping price is the highest charge any emirate pays
 * for that one item (its own charge and free-delivery amount).
 */
export function buildMerchantFeed(rows: MerchantRow[], s: MerchantSettings, delivery: DeliveryRules | undefined, now = new Date()) {
  const items: (SiteMerchantItem & { productId: number; imageFileId: number })[] = [];
  const skipped: (MerchantIssue & { reason: SkipReason })[] = [];
  const warnings: MerchantIssue[] = [];
  const excluded = new Set(s.excluded.map((x) => x.trim().toLowerCase()).filter(Boolean));
  for (const r of rows) {
    const issue = { productId: r.id, slug: r.slug, name: r.name, categorySlug: r.categorySlug };
    const price = Number(r.listPrice ?? 0);
    const cat = categorySetting(s, r.categorySlug);
    const reason: SkipReason | null = excluded.has(r.slug.toLowerCase()) || (r.mpn && excluded.has(r.mpn.toLowerCase()))
      ? "Left out by you"
      : !cat.include
        ? "Category left out"
        : r.priceMode !== "public"
          ? "Price on request"
          : !(price > 0)
            ? "No price"
            : !r.images[0]?.fileId
              ? "No picture"
              : r.availability === "on_order"
                ? "On order"
                : r.availability === "ships_soon" && s.backorderDays <= 0
                  ? "Ships soon (left out)"
                  : null;
    if (reason) {
      skipped.push({ ...issue, reason, text: reason });
      continue;
    }
    const backorder = r.availability === "ships_soon";
    const description = feedDescription(r);
    const brand = r.brand.trim();
    const mpn = r.mpn.trim();
    // Google: price is the regular price and sale_price the running sale, with its end so the sale never outlives the page
    const sale = effectivePrice(r, now);
    const fee = delivery ? highestDeliveryFee(delivery, Number(sale.price ?? price)) : 0;
    const gtin = validGtin(r.gtin ?? "") ?? "";
    items.push({
      productId: r.id,
      imageFileId: r.images[0].fileId,
      id: feedId(r.slug),
      title: clean(r.name).slice(0, 150),
      description,
      link: `/products/${r.categorySlug}/${r.slug}`,
      imageLink: `/media/${r.images[0].fileId}`,
      additionalImageLinks: r.images
        .slice(1)
        .filter((i) => i.fileId)
        .slice(0, 10)
        .map((i) => `/media/${i.fileId}`),
      availability: backorder ? "backorder" : "in_stock",
      availabilityDate: backorder ? `${dubaiDate(new Date(now.getTime() + s.backorderDays * 86400_000))}T00:00+0400` : "",
      price: price.toFixed(2),
      salePrice: sale.onSale ? sale.price! : "",
      salePriceEffectiveDate: sale.onSale && sale.saleEndsAt ? `${dubaiDate(sale.saleStartsAt ? new Date(sale.saleStartsAt) : now)}T00:00+0400/${dubaiDate(new Date(sale.saleEndsAt))}T23:59+0400` : "",
      currency: r.currency || "AED",
      brand: brand.slice(0, 70),
      mpn: mpn.slice(0, 70),
      gtin,
      identifierExists: Boolean(brand && (mpn || gtin)),
      // Google: the full path of the store's own navigation, the product page breadcrumb (support.google.com/merchants/answer/6324406)
      productType: ["Home", "Products", r.category].filter(Boolean).join(" > "),
      googleProductCategory: cat.googleCategory,
      color: feedColor(r.specs),
      shipping: s.shipping.enabled
        ? {
            country: "AE",
            price: fee.toFixed(2),
            minHandlingDays: s.shipping.minHandlingDays,
            maxHandlingDays: s.shipping.maxHandlingDays,
            minTransitDays: s.shipping.minTransitDays,
            maxTransitDays: s.shipping.maxTransitDays,
          }
        : null,
    });
    if (!brand) warnings.push({ ...issue, text: "No brand: Google asks for the brand of every new product" });
    if (!mpn) warnings.push({ ...issue, text: "No part number: sent with identifier_exists = no, which shows less often" });
    if (description.length < SHORT_DESCRIPTION) warnings.push({ ...issue, text: `Short description (${description.length} characters): add a summary or highlights` });
    if (r.name.length > 150) warnings.push({ ...issue, text: "Title over 150 characters: Google sees the first 150" });
    if (r.images.length < 2) warnings.push({ ...issue, text: "Only one picture: add more angles (up to 10 extra)" });
    if (!cat.googleCategory) warnings.push({ ...issue, text: `No Google category for "${r.category}": Google guesses one` });
  }
  const max = Math.max(0, Math.floor(s.maxItems ?? 0));
  if (max > 0 && items.length > max) {
    // the best items first: in stock, then fewest warnings, then most pictures; ties keep the catalogue order
    const flaws = new Map<number, number>();
    for (const w of warnings) flaws.set(w.productId, (flaws.get(w.productId) ?? 0) + 1);
    const ranked = items
      .map((it, i) => ({ it, i }))
      .sort((a, b) => Number(a.it.availability !== "in_stock") - Number(b.it.availability !== "in_stock") || (flaws.get(a.it.productId) ?? 0) - (flaws.get(b.it.productId) ?? 0) || b.it.additionalImageLinks.length - a.it.additionalImageLinks.length || a.i - b.i);
    const keep = new Set(ranked.slice(0, max).map((x) => x.it.productId));
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const it of items) {
      if (keep.has(it.productId)) continue;
      const r = byId.get(it.productId)!;
      skipped.push({ productId: r.id, slug: r.slug, name: r.name, categorySlug: r.categorySlug, reason: "Over your item limit", text: "Over your item limit" });
    }
    return { items: items.filter((it) => keep.has(it.productId)), skipped, warnings: warnings.filter((w) => keep.has(w.productId)) };
  }
  return { items, skipped, warnings };
}

/** Width and height from the first bytes of a JPEG, PNG, WebP or GIF; null when the format is not one of those. */
export function imageSize(b: Uint8Array): { width: number; height: number; type: string } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  try {
    if (b[0] === 0x89 && ascii(1, 3) === "PNG") return { width: v.getUint32(16), height: v.getUint32(20), type: "png" };
    if (ascii(0, 3) === "GIF") return { width: v.getUint16(6, true), height: v.getUint16(8, true), type: "gif" };
    if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
      const t = ascii(12, 4);
      if (t === "VP8X") return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)), type: "webp" };
      if (t === "VP8 ") return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, type: "webp" };
      if (t === "VP8L") {
        const n = v.getUint32(21, true);
        return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1, type: "webp" };
      }
      return null;
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        const len = v.getUint16(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: v.getUint16(i + 7), height: v.getUint16(i + 5), type: "jpeg" };
        i += 2 + len;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Google's minimum for product pictures (enforced from 31 January 2027). */
export const MIN_IMAGE_SIDE = 500;
