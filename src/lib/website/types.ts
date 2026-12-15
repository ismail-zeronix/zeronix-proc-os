/** Shapes stored in the site_* jsonb columns (WEBSITE-PLAN.md section 5). No imports: schema.ts and the site API share them. */

export interface SiteFaq {
  q: string;
  a: string;
}

/** Search engine fields an editor can override; empty = built from the record. */
export interface SiteSeo {
  title?: string;
  description?: string;
  /** Products: the page heading, when it should differ from the product name. */
  h1?: string;
  /** Extra JSON-LD merged into the page's own. */
  schema?: Record<string, unknown>;
  noindex?: boolean;
}

export interface SiteImage {
  fileId: number;
  alt: string;
  /** Where the picture came from (brand press kit, our photo), for image rights. */
  source?: string;
}

/** One person who works in an industry and what their machine must do ("Agent: light, long battery, 14-inch"). */
export interface SiteIndustryRole {
  role: string;
  needs: string;
  /** Category slugs worth recommending to this role. */
  categories: string[];
}

/** Which spec groups and fields a category shows, compares and filters on. */
export interface SiteSpecTemplate {
  groups: { label: string; fields: { key: string; label: string; filter?: boolean }[] }[];
}

/** UAE details a corporate buyer asks about. */
export interface SiteUaeNotes {
  keyboard?: string;
  warranty?: string;
  region?: string;
}

/** A pick inside a guide or comparison: points at a product and says why it is there. */
export interface SitePostProduct {
  productId: number;
  rank: number;
  label: string;
  verdict: string;
  pros: string[];
  cons: string[];
}

/** One line of the SEO checklist shown on a draft. */
export interface SiteCheck {
  key: string;
  label: string;
  level: "ok" | "warn" | "fail";
  detail?: string;
}

export interface SiteQuoteItem {
  productId?: number;
  name: string;
  qty: number;
  /** International order requests: the part number and the website price (incl. VAT) when it was sent. */
  mpn?: string;
  unitPrice?: string | null;
}

/** The delivery side of an international order request (owner 2026-12-13): no payment, sales confirm everything. */
export type ExportShipping = "zeronix" | "agent" | "collect" | "discuss";
export interface SiteRequestDetails {
  country: string;
  city: string;
  address: string;
  postalCode: string;
  customerType: "individual" | "business";
  whatsapp: string;
  taxNumber: string;
  shipping: ExportShipping;
  agent: { company: string; contact: string; phone: string; address: string };
  /** Sum of the website prices, incl. VAT, before shipping: an estimate, not an amount due. */
  subtotal: string;
}

export interface SiteUtm {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
}

/**
 * Which products a collection shows (Website › Collections): the hand-picked ones first, in their order, then every
 * published product that matches all the filters that are set. With no filter set, only the picks are shown.
 */
export interface SiteCollectionRule {
  /** site_products.id picked by hand, in order. */
  pick: number[];
  /** Category slugs; a parent category includes its sub-categories. */
  categories: string[];
  /** Brand slugs. */
  brands: string[];
  /** site_products.tags; a product needs any one of them. */
  tags: string[];
  /** AED including VAT, on the price a buyer pays now (a running sale included); products without a shown price never match a price filter. */
  priceMin: number | null;
  priceMax: number | null;
  /** Only products marked "In stock". */
  inStockOnly: boolean;
  /** Only products with a sale running now (optional: older rules do not have it). */
  onSaleOnly?: boolean;
  sort: "picked" | "price_asc" | "price_desc" | "newest" | "name";
  /** Most products shown, 4 to 48. */
  limit: number;
}
