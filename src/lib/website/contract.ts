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
  /** Badges an admin gave it (Hot, Deal), up to 2; the "-X% OFF" one is worked out from the prices on the site. */
  badges?: SiteBadge[];
  /** Approved buyer reviews: average (1 decimal) and how many; missing when it has none. */
  rating?: { value: number; count: number };
}

/** Colours a badge can take: the site maps each to fixed classes (website lib/badges.ts). */
export const BADGE_COLORS = ["red", "orange", "green", "purple", "navy", "gold", "pink", "teal"] as const;
export type BadgeColor = (typeof BADGE_COLORS)[number];

export interface SiteBadge {
  label: string;
  color: BadgeColor;
}

/** One approved review on a product page. Every review is from a buyer (the link is sent after delivery). */
export interface SiteReview {
  id: number;
  author: string;
  rating: number;
  title: string;
  body: string;
  /** ISO date it was written. */
  date: string;
  photos: { src: string; width: number; height: number }[];
}

export interface SiteReviews {
  average: number;
  count: number;
  /** How many reviews gave 1, 2, 3, 4 and 5 stars (index 0 = 1 star). */
  stars: [number, number, number, number, number];
  /** Newest first, up to 30. */
  items: SiteReview[];
}

/** /review/{token}: the buyer's order, each product with what they already wrote, and the service rating. */
export interface SiteReviewForm {
  contract: number;
  orderNumber: string;
  firstName: string;
  products: { productId: number; name: string; image: SiteImageRef | null; href: string | null; review: { rating: number; title: string; body: string; author: string; status: "pending" | "approved" | "rejected"; photos: { id: number; src: string }[] } | null }[];
  service: { rating: number; comment: string } | null;
  /** The name shown on reviews ("Ahmed K."), from the order. */
  author: string;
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
  /** Published collections this product is in ("Featured in"), indexable ones only. */
  collections?: SiteCollectionChip[];
  /** Delivery and returns from Website › Settings › Store, for the page and the Offer's shipping and return policy. */
  store?: SiteStoreTerms;
  /** The same model under other part numbers (same name, same category): part number, what differs, price. */
  sameModel?: { slug: string; mpn: string; note: string; price: string | null }[];
  /** Set when another part number's page is this model's canonical page (lib/website/same-model.ts). */
  canonicalSlug?: string;
  /** Approved buyer reviews; missing when there are none. */
  reviews?: SiteReviews;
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
  /** Indexable collections drawn from this category ("Related collections"). */
  collections?: SiteCollectionChip[];
}

/** A link to a collection page (chips on product and category pages). */
export interface SiteCollectionChip {
  slug: string;
  name: string;
}

/** A collection on the /collections hub, in llms.txt and the sitemap. */
export interface SiteCollectionCard extends SiteCollectionChip {
  summary: string;
  criteria: string;
  /** Products the page shows now. */
  count: number;
  /** Offered to search engines (collections-core.ts collectionIndexable); false = noindex,follow and out of the sitemap. */
  indexable: boolean;
  image: SiteImageRef | null;
  updatedAt: string;
}

export interface SiteCollectionsResponse {
  contract: number;
  collections: SiteCollectionCard[];
}

/**
 * /collections/{slug}: a reusable product set with its own page. Products are live catalogue cards (prices, sales and
 * stock as everywhere else); the page links each one to its own product page.
 */
export interface SiteCollectionPage extends SiteCollectionCard {
  contract: number;
  /** The page heading. */
  heading: string;
  /** Buying advice under the products (HTML rendered by the portal). */
  introHtml: string;
  faq: SiteFaqItem[];
  products: SiteProductSummary[];
  seo: { title?: string; description?: string };
  /** The categories the products come from, most products first (breadcrumbs, "View more" links). */
  categories: { slug: string; name: string; count: number }[];
  /** Other indexable collections, for links at the bottom. */
  related: SiteCollectionChip[];
  /** True when this is a signed preview of a draft (never cached, never indexed). */
  preview?: boolean;
}

// ---------- campaigns (/offers/{slug}): dated pages built from sections in Website › Campaigns ----------

export const CAMPAIGN_THEME_KEYS = ["christmas", "new-year", "white-friday", "national-day", "ramadan", "eid", "diwali", "ai-festival"] as const;
export type CampaignThemeKey = (typeof CAMPAIGN_THEME_KEYS)[number];

/** A theme's colours (hex). They apply inside the campaign page only: the site header and footer keep the brand. */
export interface CampaignThemeColors {
  bg: string;
  panel: string;
  soft: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  heroFrom: string;
  heroTo: string;
  heroInk: string;
  /** Badges, countdown digits, small highlights (gold for Christmas). */
  highlight: string;
}

export interface CampaignTheme {
  label: string;
  /** Moving decoration on the top banner, when the hero turns it on. */
  effect: "snow" | "sparkle" | "none";
  colors: CampaignThemeColors;
}

/** Theme presets. Every pair used for text passes WCAG AA (tests/website-campaigns.test.ts). */
export const CAMPAIGN_THEMES: Record<CampaignThemeKey, CampaignTheme> = {
  christmas: {
    label: "Christmas & New Year",
    effect: "snow",
    colors: { bg: "#f8f3ea", panel: "#ffffff", soft: "#f1e6d6", ink: "#1d2b22", muted: "#52615a", primary: "#b0132b", onPrimary: "#ffffff", accent: "#0f4d33", onAccent: "#ffffff", heroFrom: "#6d0b1c", heroTo: "#0c3b27", heroInk: "#ffffff", highlight: "#e3b04b" },
  },
  "new-year": {
    label: "New Year",
    effect: "sparkle",
    colors: { bg: "#f5f4fb", panel: "#ffffff", soft: "#e9e6f7", ink: "#15123a", muted: "#555274", primary: "#1c1850", onPrimary: "#ffffff", accent: "#c99a1e", onAccent: "#15123a", heroFrom: "#0b0a2a", heroTo: "#3a2a7a", heroInk: "#ffffff", highlight: "#f0c24b" },
  },
  "white-friday": {
    label: "White Friday",
    effect: "none",
    colors: { bg: "#f4f4f5", panel: "#ffffff", soft: "#e8e8ea", ink: "#111113", muted: "#55555c", primary: "#111113", onPrimary: "#ffffff", accent: "#f5c400", onAccent: "#111113", heroFrom: "#000000", heroTo: "#2d2d33", heroInk: "#ffffff", highlight: "#f5c400" },
  },
  "national-day": {
    label: "UAE National Day",
    effect: "sparkle",
    colors: { bg: "#f5f7f5", panel: "#ffffff", soft: "#e4ece6", ink: "#111a14", muted: "#4f5d53", primary: "#00692b", onPrimary: "#ffffff", accent: "#c8102e", onAccent: "#ffffff", heroFrom: "#003d19", heroTo: "#00732f", heroInk: "#ffffff", highlight: "#c8102e" },
  },
  ramadan: {
    label: "Ramadan",
    effect: "sparkle",
    colors: { bg: "#f7f5ef", panel: "#ffffff", soft: "#ece6d6", ink: "#10241f", muted: "#4c5d57", primary: "#0d6b63", onPrimary: "#ffffff", accent: "#8a6410", onAccent: "#ffffff", heroFrom: "#062e2a", heroTo: "#0f6b61", heroInk: "#ffffff", highlight: "#d9a93a" },
  },
  eid: {
    label: "Eid",
    effect: "sparkle",
    colors: { bg: "#f5f8f4", panel: "#ffffff", soft: "#e3eee1", ink: "#13261b", muted: "#4b5f52", primary: "#166534", onPrimary: "#ffffff", accent: "#8a5d06", onAccent: "#ffffff", heroFrom: "#0b3d24", heroTo: "#1f7a4d", heroInk: "#ffffff", highlight: "#e0b13c" },
  },
  diwali: {
    label: "Diwali",
    effect: "sparkle",
    colors: { bg: "#fff8f0", panel: "#ffffff", soft: "#fbe8d4", ink: "#2a1206", muted: "#6a4a3a", primary: "#b03a0a", onPrimary: "#ffffff", accent: "#6b21a8", onAccent: "#ffffff", heroFrom: "#4a0e4e", heroTo: "#b03a0a", heroInk: "#ffffff", highlight: "#f5b301" },
  },
  "ai-festival": {
    label: "AI Festival",
    effect: "sparkle",
    colors: { bg: "#f5f3ff", panel: "#ffffff", soft: "#e9e5ff", ink: "#241657", muted: "#5a5285", primary: "#493cd8", onPrimary: "#ffffff", accent: "#0f766e", onAccent: "#ffffff", heroFrom: "#120a3d", heroTo: "#493cd8", heroInk: "#ffffff", highlight: "#c6f432" },
  },
};

/** Picture sizes the editor asks for (pixels). The site keeps these shapes, so words drawn into a banner are never cut. */
export const CAMPAIGN_PICTURE_SIZES = {
  hero: { w: 1920, h: 640, label: "Top banner, desktop" },
  heroMobile: { w: 1080, h: 1350, label: "Top banner, phone" },
  banner1: { w: 1920, h: 480, label: "Banner, full width" },
  banner2: { w: 960, h: 480, label: "Banner, 2 in a row" },
  banner3: { w: 800, h: 600, label: "Banner, 3 in a row" },
  banner4: { w: 600, h: 600, label: "Banner, 4 in a row" },
  bannerMobile: { w: 1080, h: 720, label: "Banner, phone" },
  text: { w: 1200, h: 900, label: "Picture beside text" },
  share: { w: 1200, h: 630, label: "Share picture (WhatsApp, LinkedIn)" },
} as const;
export type CampaignPictureSize = keyof typeof CAMPAIGN_PICTURE_SIZES;

/** The banner size for a row of `cols` banners on desktop. */
export const bannerSize = (cols: number): CampaignPictureSize => (cols <= 1 ? "banner1" : cols === 2 ? "banner2" : cols === 3 ? "banner3" : "banner4");

export const CAMPAIGN_SECTION_TYPES = ["hero", "products", "banners", "chips", "tiles", "text", "trust", "faq", "countdown", "cta"] as const;
export type CampaignSectionType = (typeof CAMPAIGN_SECTION_TYPES)[number];

/** Spacing steps, never free sizes: the site maps each to fixed classes (website lib/campaign-layout.ts). */
export const CAMPAIGN_SPACES = ["none", "xs", "sm", "md", "lg", "xl"] as const;
export const CAMPAIGN_PADS = ["none", "sm", "md", "lg", "xl"] as const;
export const CAMPAIGN_GAPS = ["sm", "md", "lg"] as const;
export const CAMPAIGN_BGS = ["none", "panel", "soft", "primary", "accent"] as const;

export interface CampaignLayout {
  /** Space above and below the section. */
  mt: (typeof CAMPAIGN_SPACES)[number];
  mb: (typeof CAMPAIGN_SPACES)[number];
  /** Space inside the section's panel. */
  pad: (typeof CAMPAIGN_PADS)[number];
  /** Page width, or edge to edge. */
  width: "container" | "full";
  /** Columns on desktop (1-6), tablet (1-4) and phone (1-3), for grids: products, banners, tiles, trust. */
  cols: { d: number; t: number; m: number };
  gap: (typeof CAMPAIGN_GAPS)[number];
  /** The section's background, from the theme. */
  bg: (typeof CAMPAIGN_BGS)[number];
  align: "left" | "center";
}

export interface SiteCampaignButton {
  label: string;
  href: string;
}

interface SiteCampaignSectionBase {
  /** Stable id: the page anchor is #s-{id}. */
  id: string;
  heading: string;
  subheading: string;
  layout: CampaignLayout;
}

export type SiteCampaignSection = SiteCampaignSectionBase &
  (
    | { type: "hero"; tag: string; title: string; text: string; image: SiteImageRef | null; imageMobile: SiteImageRef | null; button: SiteCampaignButton | null; countdown: boolean; snow: boolean }
    | { type: "products"; products: SiteProductSummary[]; display: "grid" | "carousel"; badge: string; more: SiteCampaignButton | null }
    | { type: "banners"; items: { image: SiteImageRef | null; imageMobile: SiteImageRef | null; href: string; alt: string }[] }
    | { type: "chips"; items: SiteCampaignButton[] }
    | { type: "tiles"; kind: "categories" | "brands"; items: { href: string; title: string; count: number; image: string | null; icon: string }[] }
    | { type: "text"; html: string; image: SiteImageRef | null; imageSide: "left" | "right"; button: SiteCampaignButton | null }
    | { type: "trust"; items: { icon: string; title: string; text: string }[] }
    | { type: "faq"; items: SiteFaqItem[] }
    | { type: "countdown"; label: string }
    | { type: "cta"; text: string; button: SiteCampaignButton | null }
  );

/** Where a published campaign stands now: before its start, running, or over (the address stays for next year). */
export type CampaignState = "draft" | "upcoming" | "live" | "ended";

export interface SiteCampaignCard {
  slug: string;
  name: string;
  /** The page heading. */
  title: string;
  /** The answer-first paragraph under the heading. */
  summary: string;
  state: CampaignState;
  startsAt: string | null;
  endsAt: string | null;
  image: SiteImageRef | null;
  theme: CampaignThemeKey;
}

/** /offers/{slug}. Prices are the products' own (a campaign never holds prices); badges show only while it is live. */
export interface SiteCampaignPage extends SiteCampaignCard {
  contract: number;
  colors: CampaignThemeColors;
  effect: CampaignTheme["effect"];
  sections: SiteCampaignSection[];
  seo: { title?: string; description?: string };
  indexable: boolean;
  updatedAt: string;
  /** Other running or upcoming offers, for links at the bottom (and from an ended page). */
  others: SiteCampaignCard[];
  /** True when this is a signed preview of the draft (never cached, never indexed). */
  preview?: boolean;
}

export interface SiteCampaignsResponse {
  contract: number;
  /** Live first, then upcoming, then ended in the last year. */
  campaigns: SiteCampaignCard[];
  /** The live campaign an admin put on the home page, if any. */
  home: { slug: string; title: string; stripText: string; endsAt: string | null; primary: string; onPrimary: string } | null;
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
export type SitePostBlock = { kind: "html"; html: string } | { kind: "product"; product: SiteProductSummary } | { kind: "compare" } | { kind: "collection"; collection: SiteCollectionCard } | { kind: "cta"; text: string };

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
  /** Indexable collections (optional: older portals do not send it). */
  collections?: { slug: string; name: string; summary: string; criteria: string; count: number; updatedAt: string }[];
  /** Offers running now or coming soon, with their dates (optional: older portals do not send it). */
  offers?: { slug: string; title: string; summary: string; state: "live" | "upcoming"; startsAt: string | null; endsAt: string | null }[];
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
