/**
 * What /api/site/* returns to the public site. website/src/lib/contract.ts is a copy of this file (the site cannot import
 * from the portal); tests/website-contract.test.ts fails when the two differ. Bump CONTRACT_VERSION on any breaking change.
 */

export const CONTRACT_VERSION = 2;

/** Icons an editor may pick for industries, categories and home sections; the site maps each name to a lucide icon. */
export const SITE_ICONS = [
  "building",
  "pen-tool",
  "hard-hat",
  "scale",
  "stethoscope",
  "landmark",
  "graduation-cap",
  "hotel",
  "truck",
  "clapperboard",
  "shopping-bag",
  "briefcase",
  "laptop",
  "monitor",
  "cpu",
  "server",
  "shield-check",
  "badge-check",
  "headset",
  "package-check",
  "receipt",
  "zap",
  "users",
  "network",
  "layers",
  "wifi",
  "cctv",
  "id-card",
  "presentation",
  "phone",
  "headphones",
  "keyboard",
  "key-round",
  "package",
] as const;

export type SiteIcon = (typeof SITE_ICONS)[number];

export interface SiteBrand {
  name: string;
  tagline: string;
  /** A second line under the tagline on the home page. */
  subline: string;
  email: string;
  phone: string;
  whatsapp: string;
  address: string;
  /** Header button and the default call to action. */
  ctaLabel: string;
  /** The company's own profiles elsewhere (LinkedIn, Google Business, Instagram...), separated by spaces: schema.org sameAs and llms.txt. */
  profiles?: string;
  /** Opening hours as people read them and schema.org openingHours takes them, e.g. "Mo-Sa 09:00-19:00"; "" = not shown. */
  hours?: string;
  /** The office on Google Maps (the Business Profile link), for the footer, /contact and schema.org hasMap. */
  mapUrl?: string;
  /** The company's WhatsApp Channel (whatsapp.com/channel/...): the /wholesale popup shows a Follow button when set. */
  whatsappChannel?: string;
}

export interface SiteLink {
  label: string;
  href: string;
}

export interface SiteIconLink extends SiteLink {
  icon: SiteIcon | "";
}

/** A panel or band with a title, a line of text and one button. */
export interface SitePromo {
  title: string;
  text: string;
  cta: string;
  href: string;
}

/**
 * The home page's own words (Website › Pages), section by section in page order. Industries, categories, products and
 * brands come from the catalog.
 */
export interface SiteHome {
  /** Short links in the thin bar above the header (location, phone and WhatsApp come from the brand). */
  topLinks: SiteLink[];
  /** `shopLabel` is the first button (to /products); the second is the brand's call to action (to /quote). */
  hero: { eyebrow: string; title: string; subtitle: string; shopLabel: string; checks: string[] };
  /** The trust bar along the bottom of the hero. */
  benefits: { icon: SiteIcon | ""; title: string; text: string }[];
  bundles: SitePromo;
  featured: { title: string; text: string };
  services: SiteIconLink[];
  stats: { value: string; label: string }[];
  reasons: { icon: SiteIcon | ""; title: string; text: string }[];
  ctaBand: { title: string; text: string };
}

export interface SiteHealth {
  ok: true;
  contract: number;
}

export interface SiteSettingsResponse {
  contract: number;
  brand: SiteBrand;
  home: SiteHome;
}

export interface SiteNavLink {
  slug: string;
  name: string;
  icon: SiteIcon | "";
  /** One line for cards and the mega menu. */
  summary: string;
}

/** A list of product cards (home page shelves): newest first, optionally one category. */
export interface SiteProductsResponse {
  contract: number;
  products: SiteProductSummary[];
}

/** Site search (header box, /search): products first, then guides, services and posts. */
export interface SiteSearchResponse {
  contract: number;
  q: string;
  products: SiteProductSummary[];
  posts: SitePostSummary[];
}

/** Everything the mega menu needs, in display order. Only published records. */
export interface SiteNavResponse {
  contract: number;
  industries: SiteNavLink[];
  /** `parent`: the parent category slug of a sub-category (Gaming PCs › 1440p), absent for a top-level one. */
  categories: (SiteNavLink & { parent?: string })[];
  brands: SiteNavLink[];
}

// ---------- catalog pages (W.3) ----------

/** A picture on the site: `src` is a path on the site itself (/media/<id>), never the portal's address. */
export interface SiteImageRef {
  src: string;
  alt: string;
}

export interface SiteFaqItem {
  q: string;
  a: string;
}

/** What a product card needs. Prices stay "on request" until the shop (WEBSITE-PLAN.md section 11). */
export interface SiteProductSummary {
  slug: string;
  name: string;
  brand: string;
  brandSlug: string;
  category: string;
  categorySlug: string;
  image: SiteImageRef | null;
  /** The first three spec values of the category template, for the chips on the card. */
  keySpecs: string[];
  highlights: string[];
  priceMode: "hidden" | "on_request" | "public";
  /** What a buyer pays now, incl. 5% VAT: the sale price while a sale runs (store-core.ts effectivePrice). */
  price: string | null;
  /** The list price, struck through, while a sale runs; null/missing otherwise. */
  compareAtPrice?: string | null;
  /** ISO time the running sale ends, when it has an end. */
  saleEndsAt?: string | null;
  currency: string;
  /** Manufacturer part number (UAE one), "" when unknown. */
  mpn: string;
  /** Stock label set in Website › Products. */
  availability: "in_stock" | "ships_soon" | "on_order";
}

export interface SiteSpecGroup {
  label: string;
  rows: { key: string; label: string; value: string }[];
}

export interface SiteProductPage extends SiteProductSummary {
  contract: number;
  series: string;
  summaryHtml: string;
  images: SiteImageRef[];
  specGroups: SiteSpecGroup[];
  uaeAvailable: boolean;
  uae: { keyboard?: string; warranty?: string; region?: string };
  sourceUrl: string;
  specsCheckedAt: string | null;
  pros: string[];
  cons: string[];
  faq: SiteFaqItem[];
  bestFor: { industrySlug: string; industry: string; role: string; label: string }[];
  related: SiteProductSummary[];
  seo: { title?: string; description?: string };
  /** The page heading when it differs from the name (Website › Products › SEO); missing = the name. */
  h1?: string;
  /** EAN / UPC for the Product JSON-LD; missing or "" when unknown. */
  gtin?: string;
  /** The brand's own note on UAE warranty (Website › Brands), when the product has none of its own. */
  brandWarrantyNote?: string;
  /** Published guides that pick this product. */
  guides?: SitePostLink[];
  /** Delivery and returns from Website › Settings › Store, for the page and the Offer's shipping and return policy. */
  store?: SiteStoreTerms;
  /** The same model under other part numbers (same name, same category): part number, what differs, price. */
  sameModel?: { slug: string; mpn: string; note: string; price: string | null }[];
  /** Set when another part number's page is this model's canonical page (lib/website/same-model.ts). */
  canonicalSlug?: string;
}

/** A link to a guide or article. */
export interface SitePostLink {
  path: string;
  title: string;
}

/**
 * Delivery and returns for one product: the most delivery costs for it alone anywhere in the UAE (AED incl. VAT, 0 = free),
 * the normal free-delivery amount (0 = none), the return window in days (0 = not stated), and the charges by emirate
 * (emirates that share a charge and free-delivery amount; older portals leave it out).
 */
export interface SiteStoreTerms {
  deliveryFee: number;
  freeAbove: number;
  returnDays: number;
  zones?: SiteDeliveryZone[];
}

export interface SiteDeliveryZone {
  emirates: string[];
  fee: number;
  freeAbove: number;
}

export interface SiteIndustryCard extends SiteNavLink {
  image: SiteImageRef | null;
}

export interface SiteIndustriesResponse {
  contract: number;
  industries: SiteIndustryCard[];
}

export interface SiteIndustryPage extends SiteIndustryCard {
  contract: number;
  heroTitle: string;
  introHtml: string;
  painPoints: string[];
  roles: { role: string; needs: string; categories: { slug: string; name: string }[] }[];
  faq: SiteFaqItem[];
  products: (SiteProductSummary & { label: string; role: string })[];
  /** The categories the roles use, with their published product counts (older portals leave it out). */
  categories?: { slug: string; name: string; count: number }[];
  seo: { title?: string; description?: string };
}

export interface SiteCategoryPage extends SiteNavLink {
  contract: number;
  image: SiteImageRef | null;
  brands: { slug: string; name: string; count: number }[];
  industries: { slug: string; name: string; count: number }[];
  products: (SiteProductSummary & { industries: string[] })[];
  /** Buying advice shown under the products (HTML rendered by the portal) and its questions. */
  introHtml: string;
  faq: SiteFaqItem[];
  seo: { title?: string; description?: string };
  /** Published guides that pick products from this category. */
  guides?: SitePostLink[];
  /** Published sub-categories with products: how many, and the lowest online price ("from AED x"), null when none is priced. */
  subcategories?: { slug: string; name: string; count: number; from: string | null }[];
}

export interface SiteCategoriesResponse {
  contract: number;
  categories: (SiteNavLink & { image: SiteImageRef | null; count: number })[];
}

export interface SiteBrandPage {
  contract: number;
  slug: string;
  name: string;
  website: string;
  uaeWarrantyNote: string;
  products: SiteProductSummary[];
}

/** Two to four products side by side; rows follow the first product's category template. */
export interface SiteCompareResponse {
  contract: number;
  products: SiteProductSummary[];
  groups: { label: string; rows: { label: string; values: string[] }[] }[];
  /** True when a published guide picks every product compared here; other pairs stay out of search (noindex). */
  curated?: boolean;
}

// ---------- guides and blog (W.4) ----------

/** A byline: the person who uploaded the post (an admin can change it). */
export interface SiteAuthor {
  slug: string;
  name: string;
  jobTitle: string;
}

export type SitePostType = "guide" | "comparison" | "article" | "industry_page" | "page" | "service";

export interface SitePostSummary {
  slug: string;
  type: SitePostType;
  /** /guides/slug or /blog/slug */
  path: string;
  title: string;
  excerpt: string;
  cover: SiteImageRef | null;
  category: string;
  industry: { slug: string; name: string } | null;
  author: SiteAuthor | null;
  publishedAt: string;
  readingMinutes: number;
  /** All-time page views (the site's own tracker); 0 for a new post. */
  views?: number;
  /** The blog filters this post is in (blog-terms.ts); href is its landing page. */
  blogCategory?: SiteBlogTermRef | null;
  topics?: SiteBlogTermRef[];
  brands?: SiteBlogTermRef[];
}

export interface SiteBlogTermRef {
  slug: string;
  name: string;
  href: string;
}

/** One entry in the blog's filter sidebar. `indexable`: its landing page is in search (enough posts and its own intro). */
export interface SiteBlogFacet extends SiteBlogTermRef {
  count: number;
  indexable: boolean;
}

/** The landing page a blog list is showing: /blog/category|topic|brand/<slug>. */
export interface SiteBlogTerm extends SiteBlogTermRef {
  kind: "category" | "topic" | "brand";
  lead: string;
  intro: string;
  title: string;
  description: string;
  /** The matching shop page, e.g. /products/laptops. */
  shop?: string;
  indexable: boolean;
}

/** The body, cut at its shortcodes: HTML pieces and live components between them. */
export type SitePostBlock = { kind: "html"; html: string } | { kind: "product"; product: SiteProductSummary } | { kind: "compare" } | { kind: "cta"; text: string };

export interface SitePostPick extends SiteProductSummary {
  rank: number;
  label: string;
  verdict: string;
  pros: string[];
  cons: string[];
}

export interface SitePostPage extends SitePostSummary {
  contract: number;
  updatedAt: string;
  blocks: SitePostBlock[];
  toc: { id: string; text: string }[];
  faq: SiteFaqItem[];
  picks: SitePostPick[];
  /** The picks side by side (same shape as the compare page), empty with fewer than two picks. */
  compare: SiteCompareResponse["groups"];
  keywords: string[];
  ctaText: string;
  schema: Record<string, unknown> | null;
  seo: { title?: string; description?: string };
  related: SitePostSummary[];
  /** Where the cover picture came from (Admin › Media library › Source), shown under it: "AI generated", a press kit. */
  coverSource?: string;
  /** "Key takeaways" lines shown above the body. */
  takeaways?: string[];
}

export interface SitePostsResponse {
  contract: number;
  posts: SitePostSummary[];
  total: number;
  /** Every category among the posts of this kind (before the category filter), for the blog category tabs. */
  categories?: { slug: string; name: string; count: number }[];
  /** Blog lists (kind=blog): page size, the filter sidebar, the landing page shown, and trending searches. */
  perPage?: number;
  facets?: { total: number; categories: SiteBlogFacet[]; topics: SiteBlogFacet[]; brands: SiteBlogFacet[] };
  term?: SiteBlogTerm | null;
  trending?: SiteTrending[];
}

/** A search people make on Google that lands on one of our posts (or a pin the owner set), linked to that page. */
export interface SiteTrending {
  label: string;
  href: string;
}

export interface SiteAuthorPage {
  contract: number;
  author: SiteAuthor;
  posts: SitePostSummary[];
}

export interface SiteSitemapResponse {
  contract: number;
  /**
   * `images` are site paths (/media/<id>) shown on the page, for the image sitemap. `noindex`: the page exists (the
   * proxy must not 404 it) but stays out of sitemap.xml and search, e.g. a category or brand with no products yet.
   */
  entries: { path: string; updatedAt: string; images?: string[]; noindex?: true }[];
}

/** Everything published, in short form, for /llms.txt and /llms-full.txt (a map of the site for AI assistants). */
export interface SiteLlmsResponse {
  contract: number;
  industries: { slug: string; name: string; summary: string }[];
  categories: { slug: string; name: string; summary: string; count: number }[];
  brands: { slug: string; name: string }[];
  products: (SiteProductSummary & { mpn: string; path: string; updatedAt: string })[];
  posts: { path: string; type: SitePostType; title: string; excerpt: string; updatedAt: string }[];
}

/**
 * /wholesale: products from the last 14 days of supplier stock (Procurement offers), new condition only, each product
 * once. Never carries a price, a supplier, or the supplier's own words: the site shows a blurred placeholder and asks
 * for the buyer's details, and sales send the price.
 */
export interface SiteWholesaleRow {
  /** Stable key for the row (the Procurement product id): no meaning outside the site. */
  id: number;
  category: string;
  brand: string;
  model: string;
  partNumber: string;
  /** "Core i7-1355U · 16 GB · 512 GB SSD · 15.6\" FHD". */
  specs: string;
  /** Last time a supplier offered it (ISO). */
  updatedAt: string;
  /** "ready" = offered as ready stock; "order" = on order / ETA. */
  availability: "ready" | "order";
}

export interface SiteWholesaleResponse {
  contract: number;
  rows: SiteWholesaleRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Every category with rows, and its count, before the category filter. */
  categories: { slug: string; name: string; count: number }[];
  /** The biggest brands in the current category, for the brand filter. */
  brands: { name: string; count: number }[];
  updatedAt: string | null;
}

/**
 * Google Merchant Center feed (/feed/google.xml): the items, already filtered and filled in by the portal from
 * Website › Settings › Google Merchant Center. Links are site paths; the site adds its address and writes the XML.
 */
export interface SiteMerchantItem {
  id: string;
  title: string;
  description: string;
  link: string;
  imageLink: string;
  additionalImageLinks: string[];
  availability: "in_stock" | "backorder";
  /** ISO 8601 ("2026-12-09T00:00+0400"), backorder only. */
  availabilityDate: string;
  /** "8689.00", incl. 5% VAT: the regular (list) price. */
  price: string;
  /** The running sale, incl. VAT, or "" (g:sale_price). Optional: older portals do not send it. */
  salePrice?: string;
  /** "2026-12-15T00:00+0400/2026-12-31T23:59+0400" when the sale has an end, else "". */
  salePriceEffectiveDate?: string;
  currency: string;
  brand: string;
  mpn: string;
  /** EAN / UPC, or "". */
  gtin?: string;
  /** False when the product has no brand + part number to identify it. */
  identifierExists: boolean;
  productType: string;
  /** Google product taxonomy id ("328"), or "" to let Google decide. */
  googleProductCategory: string;
  color: string;
  shipping: { country: string; price: string; minHandlingDays: number; maxHandlingDays: number; minTransitDays: number; maxTransitDays: number } | null;
}

export interface SiteMerchantFeedResponse {
  contract: number;
  /** Switched off in the portal: the site answers 404 so Google stops fetching. */
  enabled: boolean;
  items: SiteMerchantItem[];
}

/**
 * ChatGPT product feed (/feeds/openai/products.jsonl and .csv): rows already in OpenAI's Stable schema, with absolute
 * links, filtered and checked by the portal (Website › Settings › ChatGPT product feed). Search on, ads and checkout off.
 */
export interface SiteOpenAIRecord {
  item_id: string;
  title: string;
  description: string;
  url: string;
  brand: string;
  seller_name: string;
  seller_url: string;
  image_url: string;
  additional_image_urls?: string[];
  /** "8689.00 AED", incl. 5% VAT. */
  price: string;
  availability: "in_stock" | "out_of_stock" | "pre_order" | "backorder" | "unknown";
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

export interface SiteOpenAIFeedResponse {
  contract: number;
  /** Switched off in the portal: the site answers 404. */
  enabled: boolean;
  /** False while OpenAI has not confirmed the store's country and currency: the site marks the feed development-only. */
  ready: boolean;
  status: string;
  /** Newest change to a product in the feed (ISO), for Last-Modified. */
  updatedAt: string | null;
  records: SiteOpenAIRecord[];
}
