import { AVAILABILITY_LABEL, effectivePrice, type Availability } from "./store-core";
import type { SiteFaq, SiteImage, SiteSeo, SiteUaeNotes } from "./types";

/**
 * The Claude connector's Website tools (lib/mcp/website-tools.ts), the parts without a database: the price guards, the
 * SEO length rules, the list cursor and the output shapes. Tested in tests/website-agent-core.test.ts.
 *
 * Output is built field by field from an allowlist, never by spreading a row: a site product carries a link into
 * procurement (portalProductId) and a variant one too, and neither (nor any cost, supplier or margin figure) may leave.
 */

// ---------- prices ----------

/** A change above this share of the current price needs allow_large_change (a person's go-ahead in the chat). */
export const LARGE_CHANGE = 0.1;
export const MAX_PRICE = 9_999_999.99;

export type PriceGuard = "INVALID_PRICE" | "PRICE_LOCKED" | "PROMO_ACTIVE" | "CONFLICT" | "CHANGE_TOO_LARGE";

/** "4149.00" for any number-like value; null for none. Prices are kept as text with two decimals, like list_price. */
export const money2 = (v: string | number | null | undefined): string | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v).toFixed(2));
const cents = (v: string | number) => Math.round(Number(v) * 100);

export interface PriceCheckInput {
  /** The stored price ("4149.00"), null = none yet. */
  current: string | null;
  /** What the caller believes is stored; null = "no price yet". */
  expected: number | null;
  next: number;
  locked: boolean;
  /** A sale is running on the product (store-core.ts effectivePrice). */
  promoActive: boolean;
  allowLarge: boolean;
}

export type PriceCheck =
  | { ok: true; unchanged: boolean; changePct: number | null; large: boolean }
  | { ok: false; code: PriceGuard; message: string; details: Record<string, unknown> };

/**
 * The guards of website_update_price and website_rollback_price, first failure wins: a bad number, a locked price, a
 * running sale, a stale expected price (someone changed it meanwhile), then a change over 10% without approval.
 * Setting the price it already has is a no-op success, so a retried call does no harm.
 */
export function checkPriceChange(i: PriceCheckInput): PriceCheck {
  if (typeof i.next !== "number" || !Number.isFinite(i.next) || i.next <= 0 || i.next > MAX_PRICE || Math.abs(i.next * 100 - Math.round(i.next * 100)) > 1e-6) {
    return { ok: false, code: "INVALID_PRICE", message: `The new price must be a number above 0 and at most ${MAX_PRICE}, with at most two decimals (AED including VAT).`, details: { newPriceAed: i.next } };
  }
  if (i.current !== null && cents(i.current) === cents(i.next)) return { ok: true, unchanged: true, changePct: 0, large: false };
  if (i.locked) return { ok: false, code: "PRICE_LOCKED", message: "This product's price is locked against automatic repricing. A person can unlock it (website_set_price_lock) or change it in Website › Products.", details: {} };
  if (i.promoActive) return { ok: false, code: "PROMO_ACTIVE", message: "A sale price is running on this product (set in Website › Products). Its price can change after the sale ends or is removed there.", details: {} };
  const same = i.expected === null ? i.current === null : i.current !== null && cents(i.current) === cents(i.expected);
  if (!same) {
    return { ok: false, code: "CONFLICT", message: `The stored price is ${i.current === null ? "empty (no price)" : `AED ${i.current}`}, not ${i.expected === null ? "empty" : `AED ${money2(i.expected)}`} as expected: it changed since you read it. Read the product again and confirm the change with the user.`, details: { currentPriceAedInclVat: i.current } };
  }
  const changePct = i.current === null ? null : Math.round(((i.next - Number(i.current)) / Number(i.current)) * 10000) / 100;
  // exact, in fils: the rounded percentage would let 10.004% through
  const large = i.current === null || Math.abs(cents(i.next) - cents(i.current)) > cents(i.current) * LARGE_CHANGE;
  if (large && !i.allowLarge) {
    return {
      ok: false,
      code: "CHANGE_TOO_LARGE",
      message:
        changePct === null
          ? "The product has no price yet, so a first price counts as a large change: ask the user to approve it, then call again with allow_large_change: true."
          : `That is a ${changePct > 0 ? "+" : ""}${changePct}% change, more than ${LARGE_CHANGE * 100}%. Ask the user to approve it, then call again with allow_large_change: true.`,
      details: { changePct, currentPriceAedInclVat: i.current },
    };
  }
  return { ok: true, unchanged: false, changePct, large };
}

// ---------- SEO ----------

export const SEO_LIMITS = { titleWarn: 60, titleMax: 70, metaWarn: 160, metaMax: 170, h1Max: 160 } as const;

/**
 * Over the warning length the change is saved with a warning (search engines cut it); over the portal's own limit
 * (the product editor's) it is refused. Nothing is ever cut short silently.
 */
export function seoLengthCheck(f: { title?: string; meta?: string; h1?: string }): { warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const L = SEO_LIMITS;
  if (f.title !== undefined) {
    if (f.title.length > L.titleMax) errors.push(`seo_title is ${f.title.length} characters; at most ${L.titleMax}.`);
    else if (f.title.length > L.titleWarn) warnings.push(`seo_title is ${f.title.length} characters; Google usually shows about ${L.titleWarn}.`);
  }
  if (f.meta !== undefined) {
    if (f.meta.length > L.metaMax) errors.push(`meta_description is ${f.meta.length} characters; at most ${L.metaMax}.`);
    else if (f.meta.length > L.metaWarn) warnings.push(`meta_description is ${f.meta.length} characters; Google usually shows about ${L.metaWarn}.`);
  }
  if (f.h1 !== undefined && f.h1.length > L.h1Max) errors.push(`h1 is ${f.h1.length} characters; at most ${L.h1Max}.`);
  return { warnings, errors };
}

// ---------- duplicates and paging ----------

/** "Lenovo ThinkPad E14 Gen 6, i7" and "lenovo thinkpad e14 gen6 i7" are one name. */
export const normaliseName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** An opaque cursor for "newest change first" paging: the last row's updated_at and id. */
export function encodeCursor(updatedAt: Date, id: number): string {
  return Buffer.from(JSON.stringify({ u: updatedAt.toISOString(), i: id })).toString("base64url");
}

export function decodeCursor(c: string): { updatedAt: Date; id: number } | null {
  try {
    const v = JSON.parse(Buffer.from(c, "base64url").toString()) as { u?: unknown; i?: unknown };
    const at = new Date(String(v.u));
    return typeof v.i === "number" && Number.isInteger(v.i) && !Number.isNaN(at.getTime()) ? { updatedAt: at, id: v.i } : null;
  } catch {
    return null;
  }
}

/** Picture links (image_urls) are allowed only from the brand's own website, or a subdomain of it. */
export function imageHostAllowed(url: string, brandWebsite: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    const brand = new URL(brandWebsite).hostname.toLowerCase().replace(/^www\./, "");
    return new URL(url).protocol === "https:" && !!brand && (host === brand || host.endsWith(`.${brand}`));
  } catch {
    return false;
  }
}

// ---------- output ----------

/** A site product with the joins the tools read. Extra keys may be present; only the ones named below leave. */
export interface AgentProductSource {
  id: number;
  slug: string;
  name: string;
  mpn: string;
  status: "draft" | "published" | "archived";
  brand: string | null;
  category: string | null;
  categorySlug: string | null;
  /** The parent of a subcategory; null for a top-level category. */
  parentCategory: string | null;
  priceMode: "hidden" | "on_request" | "public";
  listPrice: string | null;
  salePrice: string | null;
  saleStartsAt?: Date | null;
  saleEndsAt: Date | null;
  priceLocked: boolean;
  priceLockedReason: string;
  availability: Availability;
  seo: SiteSeo;
  updatedAt: Date;
}

export interface AgentLinks {
  /** https://zeronixtech.com, no trailing slash. */
  site: string;
  /** https://zeronixos.online, for the portal link. */
  portal: string;
}

export const productUrl = (l: AgentLinks, p: { slug: string; categorySlug: string | null }) => (p.categorySlug ? `${l.site}/products/${p.categorySlug}/${p.slug}` : null);

/** One row of website_products (and the head of website_product_get). */
export function productRow(p: AgentProductSource, l: AgentLinks, now = new Date()) {
  const eff = effectivePrice(p, now);
  const shown = p.priceMode === "public" && eff.price !== null && Number(eff.price) > 0;
  const sub = p.parentCategory ? p.category : null;
  return {
    productId: p.id,
    sku: p.mpn,
    mpn: p.mpn,
    name: p.name,
    brand: p.brand ?? "",
    category: p.parentCategory ?? p.category ?? "",
    subcategory: sub ?? "",
    url: productUrl(l, p),
    link: `${l.portal}/website/products/${p.id}`,
    /** The list price, AED including 5% VAT; null = no price stored. */
    listPriceAedInclVat: money2(p.listPrice),
    /** What the page shows and a buyer pays now, AED incl. VAT (the sale price while a sale runs); null when not shown. */
    priceAedInclVat: shown ? eff.price : null,
    /** The list price struck through while a sale runs, AED incl. VAT. */
    compareAtPriceAedInclVat: shown && eff.onSale ? eff.compareAt : null,
    /** The sale price stored in the portal, AED incl. VAT, running or not. */
    salePriceAedInclVat: money2(p.salePrice),
    promoActive: eff.onSale,
    promoEndsAt: eff.onSale ? eff.saleEndsAt : null,
    priceShown: shown,
    priceDisplay: p.priceMode === "public" ? (shown ? "price shown" : "no price yet") : p.priceMode === "on_request" ? "price on request" : "hidden",
    priceLocked: p.priceLocked,
    priceLockedReason: p.priceLocked ? p.priceLockedReason : "",
    availability: p.availability,
    availabilityLabel: AVAILABILITY_LABEL[p.availability] ?? p.availability,
    status: p.status,
    updatedAt: p.updatedAt.toISOString(),
    seoComplete: Boolean(p.seo.title?.trim() && p.seo.description?.trim()),
  };
}

export interface AgentProductDetail {
  series: string;
  summary: string;
  summaryHtml: string;
  highlights: string[];
  specs: Record<string, string>;
  /** The category template's groups, to show specs in order. */
  specGroups: { label: string; rows: { key: string; label: string; value: string }[] }[];
  pros: string[];
  cons: string[];
  faq: SiteFaq[];
  images: SiteImage[];
  tags: string[];
  gtin: string;
  relatedIds: number[];
  uaeAvailable: boolean;
  uaeNotes: SiteUaeNotes;
  brandWarrantyNote: string;
  sourceUrl: string;
  specsCheckedAt: Date | null;
  variants: { id: number; label: string; mpn: string; specs: Record<string, string>; listPrice: string | null }[];
  /** Same-model twins, oldest first: the first one's page is the canonical page. */
  canonicalSlug: string | null;
  related: { id: number; name: string; slug: string; categorySlug: string | null; status: string }[];
  international: { allowed: boolean; policy: string };
}

/**
 * The Product JSON-LD the page will output, field for field as website/src/app/products/[category]/[slug]/page.tsx
 * builds it (keep the two in step): an Offer only for a shown price, at the price a buyer pays now.
 */
export function structuredDataPreview(p: AgentProductSource, d: Pick<AgentProductDetail, "gtin" | "images">, l: AgentLinks, now = new Date()) {
  const row = productRow(p, l, now);
  const STOCK: Record<Availability, string> = { in_stock: "https://schema.org/InStock", ships_soon: "https://schema.org/BackOrder", on_order: "https://schema.org/PreOrder" };
  return {
    willOutput: p.status === "published" ? "Product page JSON-LD" : "nothing yet: the product is not published",
    "@type": "Product",
    name: p.name,
    sku: p.mpn || null,
    mpn: p.mpn || null,
    gtin: d.gtin || null,
    brand: p.brand || null,
    images: d.images.length,
    offer: row.priceShown
      ? { "@type": "Offer", price: row.priceAedInclVat, priceCurrency: "AED", valueAddedTaxIncluded: true, availability: STOCK[p.availability], priceValidUntil: row.promoEndsAt ? row.promoEndsAt.slice(0, 10) : null }
      : null,
    note: row.priceShown ? undefined : "No Offer: the page shows no price (price on request, hidden, or no price stored).",
  };
}

/** Everything website_product_get returns. */
export function productFull(p: AgentProductSource, d: AgentProductDetail, l: AgentLinks, now = new Date()) {
  const head = productRow(p, l, now);
  const canonical = d.canonicalSlug && p.categorySlug ? `${l.site}/products/${p.categorySlug}/${d.canonicalSlug}` : head.url;
  const firstImage = d.images[0]?.fileId ? `${l.site}/media/${d.images[0].fileId}` : `${l.site}/opengraph-image`;
  return {
    ...head,
    series: d.series,
    description: d.summary,
    descriptionHtml: d.summaryHtml,
    features: d.highlights,
    specifications: d.specs,
    specificationGroups: d.specGroups,
    pros: d.pros,
    cons: d.cons,
    faqs: d.faq,
    images: d.images.map((i) => ({ imageId: i.fileId, url: `${l.site}/media/${i.fileId}`, alt: i.alt })),
    tags: d.tags,
    gtin: d.gtin,
    variants: d.variants.map((v) => ({ variantId: v.id, label: v.label, mpn: v.mpn, specs: v.specs, listPriceAedInclVat: money2(v.listPrice), note: "Variant prices are not shown on the site yet." })),
    seo: {
      seoTitle: p.seo.title ?? "",
      metaDescription: p.seo.description ?? "",
      h1: p.seo.h1?.trim() || p.name,
      h1IsName: !p.seo.h1?.trim(),
      noindex: Boolean(p.seo.noindex),
      canonicalUrl: canonical,
      canonicalIsOtherPage: Boolean(d.canonicalSlug && d.canonicalSlug !== p.slug),
      og: {
        title: p.seo.title || "(built by the site from the name, part number and 'Price in UAE')",
        description: p.seo.description || "(built by the site from the name, key specs and price)",
        image: firstImage,
      },
    },
    structuredData: structuredDataPreview(p, d, l, now),
    related: d.related.map((r) => ({ productId: r.id, name: r.name, url: productUrl(l, r), status: r.status })),
    relatedNote: "Picked products come first; the page fills up to 10 with others of the same category, same brand and nearest price.",
    warranty: d.uaeNotes.warranty || d.brandWarrantyNote || "",
    keyboard: d.uaeNotes.keyboard ?? "",
    region: d.uaeNotes.region ?? "",
    soldInUae: d.uaeAvailable,
    internationalOrders: { ...d.international, perProduct: false, note: "A store-wide setting (Website › Settings › Store): there is no per-product flag." },
    specSource: d.sourceUrl,
    specsCheckedAt: d.specsCheckedAt?.toISOString() ?? null,
  };
}
