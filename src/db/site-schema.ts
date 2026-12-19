import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, date, index, integer, jsonb, numeric, primaryKey, pgTable, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { CampaignContent } from "@/lib/website/campaign-core";
import type { SiteCheck, SiteCollectionRule, SiteFaq, SiteImage, SiteIndustryRole, SitePostProduct, SiteQuoteItem, SiteRequestDetails, SiteSeo, SiteSpecTemplate, SiteUaeNotes, SiteUtm } from "@/lib/website/types";

// ---------- Public website: zeronixtech.com (WEBSITE-PLAN.md) ----------
// These tables live in the website's OWN database (zeronix-site-db, SITE_DATABASE_URL), not in the ZeronixOS one, so
// site traffic and content never touch accounts, CRM or procurement. Only the portal's Website code reads them
// (src/db/site.ts); the public site (website/, its own container) reads published rows through /api/site/*.
// A link to a ZeronixOS record (a user, a procurement product, a CRM deal) is a plain id with no foreign key, because
// it points into the other database.

const siteStatus = ["draft", "published", "archived"] as const;

/** Folders in Admin › Media library (Campaigns › Christmas & New Year…). A folder holds pictures and other folders. */
export const siteMediaFolders = pgTable("site_media_folders", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** null = at the top of the library. A folder with pictures or folders in it cannot be deleted. */
  parentId: integer("parent_id").references((): AnyPgColumn => siteMediaFolders.id, { onDelete: "restrict" }),
  /** ZeronixOS users.id. */
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A picture for the public site, on its own volume (SITE_FILES_DIR). SiteImage.fileId points here. */
export const siteMedia = pgTable(
  "site_media",
  {
  id: serial("id").primaryKey(),
  /** The folder it is filed in; null = the top of the library. */
  folderId: integer("folder_id").references(() => siteMediaFolders.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  storedName: text("stored_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  alt: text("alt").notNull().default(""),
  /** Where the picture came from (brand press kit, our photo), for image rights. */
  source: text("source").notNull().default(""),
  /** ZeronixOS users.id of whoever uploaded it. */
  uploadedBy: integer("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_media_folder_idx").on(t.folderId)],
);

/** The byline people see (E-E-A-T): made from the uploader's portal user on their first upload, then edited here. */
export const siteAuthors = pgTable("site_authors", {
  id: serial("id").primaryKey(),
  /** ZeronixOS users.id. Posts point at authors through this (sitePosts.authorUserId). */
  portalUserId: integer("portal_user_id").unique(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  jobTitle: text("job_title").notNull().default(""),
  bio: text("bio").notNull().default(""),
  photo: jsonb("photo").$type<SiteImage>(),
  /** Profiles that prove who they are (LinkedIn...), used as Person.sameAs. */
  links: text("links").array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Who the site is for: real estate, design firms, clinics... Each has a hub page and its own guides. */
export const siteIndustries = pgTable("site_industries", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** lucide icon name shown on cards and in the mega menu. */
  icon: text("icon").notNull().default(""),
  /** One line for the industry card and the mega menu. */
  summary: text("summary").notNull().default(""),
  heroTitle: text("hero_title").notNull().default(""),
  /** Card and hero picture. */
  image: jsonb("image").$type<SiteImage>(),
  /** Markdown, and the HTML the portal renders from it (the site never parses Markdown). */
  intro: text("intro").notNull().default(""),
  introHtml: text("intro_html").notNull().default(""),
  painPoints: text("pain_points").array().notNull().default(sql`'{}'::text[]`),
  roles: jsonb("roles").$type<SiteIndustryRole[]>().notNull().default([]),
  faq: jsonb("faq").$type<SiteFaq[]>().notNull().default([]),
  seo: jsonb("seo").$type<SiteSeo>().notNull().default({}),
  sort: integer("sort").notNull().default(0),
  status: text("status", { enum: siteStatus }).notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Laptops, desktops, workstations, servers... A tree, so a new category is a row and not code. */
export const siteCategories = pgTable("site_categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  parentId: integer("parent_id"),
  icon: text("icon").notNull().default(""),
  description: text("description").notNull().default(""),
  image: jsonb("image").$type<SiteImage>(),
  specTemplate: jsonb("spec_template").$type<SiteSpecTemplate>().notNull().default({ groups: [] }),
  /** Buying advice under the product grid (Markdown, and the HTML the portal renders from it), plus questions. */
  intro: text("intro").notNull().default(""),
  introHtml: text("intro_html").notNull().default(""),
  faq: jsonb("faq").$type<SiteFaq[]>().notNull().default([]),
  seo: jsonb("seo").$type<SiteSeo>().notNull().default({}),
  sort: integer("sort").notNull().default(0),
  status: text("status", { enum: siteStatus }).notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const siteBrands = pgTable("site_brands", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  logoFileId: integer("logo_file_id").references(() => siteMedia.id, { onDelete: "set null" }),
  website: text("website").notNull().default(""),
  uaeWarrantyNote: text("uae_warranty_note").notNull().default(""),
  sort: integer("sort").notNull().default(0),
  status: text("status", { enum: siteStatus }).notNull().default("draft"),
});

/**
 * One model as the site shows it (UAE part number, specs from the brand's page, who it suits). Price columns wait for
 * the shop (WEBSITE-PLAN.md section 11); until then every product is "price on request".
 */
export const siteProducts = pgTable(
  "site_products",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    categoryId: integer("category_id").references(() => siteCategories.id, { onDelete: "set null" }),
    brandId: integer("brand_id").references(() => siteBrands.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    series: text("series").notNull().default(""),
    /** Manufacturer part number, the UAE / Middle East one (#ABV = Arabic/English keyboard). */
    mpn: text("mpn").notNull().default(""),
    summary: text("summary").notNull().default(""),
    summaryHtml: text("summary_html").notNull().default(""),
    images: jsonb("images").$type<SiteImage[]>().notNull().default([]),
    highlights: text("highlights").array().notNull().default(sql`'{}'::text[]`),
    /** Keys follow the category's spec template. */
    specs: jsonb("specs").$type<Record<string, string>>().notNull().default({}),
    uaeAvailable: boolean("uae_available").notNull().default(true),
    uaeNotes: jsonb("uae_notes").$type<SiteUaeNotes>().notNull().default({}),
    /** The brand page the specs were copied from, and when someone last checked them. */
    sourceUrl: text("source_url").notNull().default(""),
    specsCheckedAt: timestamp("specs_checked_at", { withTimezone: true }),
    pros: text("pros").array().notNull().default(sql`'{}'::text[]`),
    cons: text("cons").array().notNull().default(sql`'{}'::text[]`),
    faq: jsonb("faq").$type<SiteFaq[]>().notNull().default([]),
    seo: jsonb("seo").$type<SiteSeo>().notNull().default({}),
    /** ZeronixOS products.id of the same model (supplier prices and stock), for the shop later. */
    portalProductId: integer("portal_product_id"),
    priceMode: text("price_mode", { enum: ["hidden", "on_request", "public"] }).notNull().default("on_request"),
    listPrice: numeric("list_price", { precision: 12, scale: 2 }),
    currency: text("currency").notNull().default("AED"),
    vatIncluded: boolean("vat_included").notNull().default(true),
    /** Stock label on the site, set by hand: "in_stock", "ships_soon" (2–5 days) or "on_order". */
    availability: text("availability", { enum: ["in_stock", "ships_soon", "on_order"] }).notNull().default("in_stock"),
    /**
     * A sale set by hand in Website › Products (AED with VAT, below list_price), from sale_starts_at (null = now) until
     * sale_ends_at (null = until removed). While it runs the site, JSON-LD, feeds and checkout use it (store-core.ts
     * effectivePrice); list_price is struck through.
     */
    salePrice: numeric("sale_price", { precision: 12, scale: 2 }),
    saleStartsAt: timestamp("sale_starts_at", { withTimezone: true }),
    saleEndsAt: timestamp("sale_ends_at", { withTimezone: true }),
    /** Protects the price from automatic repricing (Import listing, the Claude connector); a person can still edit it. */
    priceLocked: boolean("price_locked").notNull().default(false),
    priceLockedReason: text("price_locked_reason").notNull().default(""),
    priceLockedAt: timestamp("price_locked_at", { withTimezone: true }),
    /** ZeronixOS users.id. */
    priceLockedBy: integer("price_locked_by"),
    /** EAN / UPC barcode, for JSON-LD and the shopping feeds; "" when unknown. */
    gtin: text("gtin").notNull().default(""),
    /** Internal labels for finding and grouping products; not shown on the site. */
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** Badges on the card (Website › Settings › Badges), up to 2, each with an optional last day. */
    badges: jsonb("badges").$type<SiteProductBadge[]>().notNull().default([]),
    /** Products picked by hand for "Related products", shown first (published ones only). */
    relatedIds: integer("related_ids").array().notNull().default(sql`'{}'::integer[]`),
    status: text("status", { enum: siteStatus }).notNull().default("draft"),
    /** ZeronixOS users.id. */
    createdBy: integer("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_products_category_idx").on(t.categoryId, t.status), index("site_products_brand_idx").on(t.brandId), index("site_products_mpn_idx").on(t.mpn)],
);

/** RAM / storage / colour options of a product. Empty until the shop needs them. */
export const siteProductVariants = pgTable("site_product_variants", {
  id: serial("id").primaryKey(),
  productId: integer("product_id")
    .notNull()
    .references(() => siteProducts.id, { onDelete: "cascade" }),
  mpn: text("mpn").notNull().default(""),
  label: text("label").notNull(),
  specs: jsonb("specs").$type<Record<string, string>>().notNull().default({}),
  listPrice: numeric("list_price", { precision: 12, scale: 2 }),
  /** ZeronixOS products.id. */
  portalProductId: integer("portal_product_id"),
  sort: integer("sort").notNull().default(0),
});

/** "Best for real estate agents": a product recommended to an industry (and a role in it), in order. */
export const siteProductLinks = pgTable(
  "site_product_links",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => siteProducts.id, { onDelete: "cascade" }),
    industryId: integer("industry_id")
      .notNull()
      .references(() => siteIndustries.id, { onDelete: "cascade" }),
    role: text("role").notNull().default(""),
    label: text("label").notNull().default(""),
    rank: integer("rank").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.industryId, t.role] }), index("site_product_links_industry_idx").on(t.industryId, t.rank)],
);

/**
 * A reusable set of products with its own evergreen page at /collections/{slug} ("AI laptops in the UAE", "Laptops under
 * AED 3,000"): hand-picked products and/or a rule over the catalogue (SiteCollectionRule), never copies of products, so
 * prices and stock always come from site_products. In search only when it is good enough (collections-core.ts
 * collectionIndexable). Drafts are made by anyone with the Website app; only an admin publishes or archives.
 */
export const siteCollections = pgTable("site_collections", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** The page heading; empty = the name. */
  heading: text("heading").notNull().default(""),
  /** The answer-first paragraph under the heading (40-60 words): what search snippets and AI assistants quote. */
  summary: text("summary").notNull().default(""),
  /** Why these products qualify, in plain words ("NPU of 40+ TOPS or an RTX GPU with 8 GB+, and 32 GB memory"). */
  criteria: text("criteria").notNull().default(""),
  /** Buying advice under the products (Markdown, and the HTML the portal renders from it). */
  intro: text("intro").notNull().default(""),
  introHtml: text("intro_html").notNull().default(""),
  rule: jsonb("rule").$type<SiteCollectionRule>().notNull(),
  faq: jsonb("faq").$type<SiteFaq[]>().notNull().default([]),
  seo: jsonb("seo").$type<SiteSeo>().notNull().default({}),
  /** Share picture (Open Graph); empty = the site's default one. */
  image: jsonb("image").$type<SiteImage>(),
  sort: integer("sort").notNull().default(0),
  status: text("status", { enum: siteStatus }).notNull().default("draft"),
  /** ZeronixOS users.id. */
  createdBy: integer("created_by"),
  updatedBy: integer("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

/**
 * Campaign pages (/offers/{slug}, Website › Campaigns): sections + theme, never prices. The builder saves `draft`; Publish
 * copies it to `content` and the dates to starts_at / ends_at, so a live page changes only when an admin publishes.
 * The address is kept for good and reused each year (/offers/white-friday).
 */
export const siteCampaigns = pgTable("site_campaigns", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  status: text("status", { enum: siteStatus }).notNull().default("draft"),
  /** The live copy's dates (UTC); the worker refreshes the site when one passes. */
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  /** What visitors see; null until the first publish. */
  content: jsonb("content").$type<CampaignContent>(),
  /** What the builder edits (auto-saved). */
  draft: jsonb("draft").$type<CampaignContent>().notNull(),
  /** On the home page (strip) while it runs: admins only. */
  promoteHome: boolean("promote_home").notNull().default(false),
  /** Its folder in the media library (Campaigns › {name}): banners are uploaded there. */
  mediaFolderId: integer("media_folder_id"),
  /** ZeronixOS users.id. */
  createdBy: integer("created_by"),
  updatedBy: integer("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** The draft's last save. */
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

/** Guides, comparisons, articles and company pages: uploaded as .md (claude-seo), reviewed as a draft, then published. */
export const sitePosts = pgTable(
  "site_posts",
  {
    id: serial("id").primaryKey(),
    type: text("type", { enum: ["guide", "comparison", "article", "industry_page", "page", "service"] }).notNull().default("article"),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    metaTitle: text("meta_title").notNull().default(""),
    metaDescription: text("meta_description").notNull().default(""),
    excerpt: text("excerpt").notNull().default(""),
    body: text("body").notNull().default(""),
    bodyHtml: text("body_html").notNull().default(""),
    primaryKeyword: text("primary_keyword").notNull().default(""),
    keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
    category: text("category").notNull().default(""),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** The blog filters (src/lib/website/blog-terms.ts): the kind of post, its product areas, the brands it is about. */
    blogCategory: text("blog_category").notNull().default(""),
    topics: text("topics").array().notNull().default(sql`'{}'::text[]`),
    brands: text("brands").array().notNull().default(sql`'{}'::text[]`),
    /** "Key takeaways": short factual lines shown above the body. */
    takeaways: text("takeaways").array().notNull().default(sql`'{}'::text[]`),
    industryId: integer("industry_id").references(() => siteIndustries.id, { onDelete: "set null" }),
    categoryId: integer("category_id").references(() => siteCategories.id, { onDelete: "set null" }),
    products: jsonb("products").$type<SitePostProduct[]>().notNull().default([]),
    faq: jsonb("faq").$type<SiteFaq[]>().notNull().default([]),
    schema: jsonb("schema").$type<Record<string, unknown>>(),
    cover: jsonb("cover").$type<SiteImage>(),
    ctaText: text("cta_text").notNull().default(""),
    seoChecks: jsonb("seo_checks").$type<SiteCheck[]>().notNull().default([]),
    /** The uploaded .md file as it came in (site_media). */
    sourceFileId: integer("source_file_id"),
    status: text("status", { enum: ["draft", "scheduled", "published", "archived"] }).notNull().default("draft"),
    publishAt: timestamp("publish_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** The byline, as a ZeronixOS users.id: whoever uploaded it (an admin can change it). Its siteAuthors row is the public side. */
    authorUserId: integer("author_user_id"),
    /** ZeronixOS users.id. */
    publishedBy: integer("published_by"),
    reviewNotes: text("review_notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_posts_status_idx").on(t.status, t.publishedAt), index("site_posts_industry_idx").on(t.industryId), index("site_posts_type_idx").on(t.type, t.status)],
);

/** Every upload or edit of a post, so a bad change can be undone. */
export const sitePostRevisions = pgTable(
  "site_post_revisions",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => sitePosts.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    note: text("note").notNull().default(""),
    /** ZeronixOS users.id. */
    userId: integer("user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_post_revisions_post_idx").on(t.postId, t.createdAt)],
);

/** Site content that is not a record: brand, home sections, mega menu overrides, footer, default SEO. One row per key. */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  /** ZeronixOS users.id. */
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** "Get B2B pricing" form: arrives filled in with the industry and products, becomes a CRM lead and deal. */
export const siteQuoteRequests = pgTable(
  "site_quote_requests",
  {
    id: serial("id").primaryKey(),
    site: text("site").notNull().default(""),
    industry: text("industry").notNull().default(""),
    items: jsonb("items").$type<SiteQuoteItem[]>().notNull().default([]),
    sourcePage: text("source_page").notNull().default(""),
    cta: text("cta").notNull().default(""),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    users: integer("users"),
    budget: text("budget").notNull().default(""),
    timeline: text("timeline").notNull().default(""),
    notes: text("notes").notNull().default(""),
    utm: jsonb("utm").$type<SiteUtm>().notNull().default({}),
    visitorKey: text("visitor_key").notNull().default(""),
    /** First touch: the first page this visitor opened, where they came from, and that source's class (google, ai...). */
    landingPath: text("landing_path").notNull().default(""),
    firstReferrer: text("first_referrer").notNull().default(""),
    source: text("source").notNull().default(""),
    /** ZeronixOS deals.id once converted. */
    dealId: integer("deal_id"),
    status: text("status", { enum: ["new", "converted", "spam"] }).notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** "quote" = Get B2B pricing; "export" = an international order request from the cart (2026-12-13). */
    kind: text("kind", { enum: ["quote", "export"] }).notNull().default("quote"),
    /** ZRX-REQ-000123 for order requests. */
    reference: text("reference").notNull().default(""),
    details: jsonb("details").$type<SiteRequestDetails | Record<string, never>>().notNull().default({}),
    /** The form's own key: the same request sent twice (double click, retry) is saved once. */
    requestKey: text("request_key").unique(),
    customerId: integer("customer_id"),
  },
  (t) => [index("site_quote_requests_created_idx").on(t.createdAt)],
);

/** Raw tracker events (no cookies, no IP stored), kept 13 months so they can be analysed later. */
export const siteEvents = pgTable(
  "site_events",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    type: text("type").notNull(),
    path: text("path").notNull().default(""),
    postId: integer("post_id"),
    productId: integer("product_id"),
    industryId: integer("industry_id"),
    /** A daily-rotating hash, not a cookie: counts visitors without following them. */
    visitorKey: text("visitor_key").notNull().default(""),
    sessionKey: text("session_key").notNull().default(""),
    referrer: text("referrer").notNull().default(""),
    /** The referrer's class: google, bing, ai, social, referral, direct, email, campaign. */
    source: text("source").notNull().default(""),
    utm: jsonb("utm").$type<SiteUtm>(),
    country: text("country").notNull().default(""),
    device: text("device").notNull().default(""),
    /** The link or button (cta_click, click) and a number (scroll %, seconds on page). */
    target: text("target").notNull().default(""),
    value: integer("value"),
  },
  (t) => [
    index("site_events_at_idx").on(t.at),
    index("site_events_post_idx").on(t.postId, t.at),
    index("site_events_type_idx").on(t.type, t.at),
    index("site_events_session_idx").on(t.sessionKey, t.at),
  ],
);

/** Rollups the dashboards read (one row per day, page, traffic source and metric), rebuilt by the worker. */
export const siteDaily = pgTable(
  "site_daily",
  {
    day: date("day").notNull(),
    path: text("path").notNull(),
    source: text("source").notNull().default(""),
    metric: text("metric").notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.path, t.source, t.metric] }), index("site_daily_metric_idx").on(t.metric, t.day)],
);

/**
 * The websites of the SEO app (lib/website/seo-projects.ts), one row each. Every SEO table below carries its project, so
 * two websites never mix. The DataForSEO login and budget and the Google login are shared (site_settings).
 */
export const siteSeoProjects = pgTable(
  "site_seo_projects",
  {
    id: serial("id").primaryKey(),
    /** Without www: "zeronixtech.com". Also the project's address in the portal (/seo/zeronixtech.com). */
    domain: text("domain").notNull(),
    name: text("name").notNull(),
    /** Names that count as "named us" in an AI answer. */
    brandWords: jsonb("brand_words").$type<string[]>().notNull().default([]),
    /** The country its keywords are measured in unless a keyword says otherwise (MARKETS in dataforseo-core.ts). */
    market: text("market").notNull().default("AE"),
    /** Words a competitor's search must contain to be ours; empty = the shop's own list for the shop, everything for other sites. */
    terms: jsonb("terms").$type<string[]>().notNull().default([]),
    competitors: jsonb("competitors").$type<string[]>().notNull().default([]),
    /** Search Console property: "sc-domain:zeronixtech.com" or "https://zeronixtech.com/"; "" = not connected. */
    gscProperty: text("gsc_property").notNull().default(""),
    gscImportedAt: timestamp("gsc_imported_at", { withTimezone: true }),
    gscError: text("gsc_error").notNull().default(""),
    /** The first import (16 months) is done. */
    gscBackfilled: boolean("gsc_backfilled").notNull().default(false),
    /** Why Google's index check last stopped. */
    indexError: text("index_error").notNull().default(""),
    /** Paid checks by themselves: rankings weekly, AI answers and site check monthly. Off until somebody turns it on. */
    autoChecks: boolean("auto_checks").notNull().default(false),
    /** The Monday of the last weekly ranking check, and the months ("2026-12") of the last monthly ones. */
    lastRankWeek: text("last_rank_week"),
    lastAiMonth: text("last_ai_month"),
    lastAuditMonth: text("last_audit_month"),
    /** The Monday of the last weekly read of every link to the site. */
    lastLinkWeek: text("last_link_week"),
    /** When Google's AI numbers (AI Overviews and AI Mode) were last read; null = never, so all of them are read. */
    aiSearchAt: timestamp("ai_search_at", { withTimezone: true }),
    /** When Bing Webmaster Tools' links were last read, and why that last failed. */
    bingAt: timestamp("bing_at", { withTimezone: true }),
    bingError: text("bing_error").notNull().default(""),
    linksAt: timestamp("links_at", { withTimezone: true }),
    /** The last competitor gap, so the page shows it without paying again. */
    gap: jsonb("gap").$type<{ at: string; rows: { keyword: string; volume: number | null; competitors: { domain: string; position: number }[]; difficulty?: number | null }[] }>(),
    /** Its part of the month's DataForSEO spending. */
    spendMonth: text("spend_month").notNull().default(""),
    spendUsd: real("spend_usd").notNull().default(0),
    /** Archived: nothing runs and it leaves the list; its data stays. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_seo_projects_domain_uq").on(t.domain), uniqueIndex("site_seo_projects_property_uq").on(t.gscProperty).where(sql`${t.gscProperty} <> ''`)],
);

/** Google Search Console rows, imported daily. */
export const siteSearchDaily = pgTable(
  "site_search_daily",
  {
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    day: date("day").notNull(),
    page: text("page").notNull(),
    query: text("query").notNull(),
    country: text("country").notNull().default(""),
    device: text("device").notNull().default(""),
    clicks: integer("clicks").notNull().default(0),
    impressions: integer("impressions").notNull().default(0),
    position: real("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.day, t.page, t.query, t.country, t.device] }), index("site_search_daily_page_idx").on(t.projectId, t.page, t.day), index("site_search_daily_query_idx").on(t.projectId, t.query, t.day)],
);

/**
 * Google's AI Overviews and AI Mode (Search Console, scope generativeAi): clicks and impressions per page, country and
 * device. Google gives no searches and no position with them, and nothing before 18 May 2026.
 */
export const siteAiSearchDaily = pgTable(
  "site_ai_search_daily",
  {
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    day: date("day").notNull(),
    page: text("page").notNull(),
    country: text("country").notNull().default(""),
    device: text("device").notNull().default(""),
    clicks: integer("clicks").notNull().default(0),
    impressions: integer("impressions").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.day, t.page, t.country, t.device] })],
);

/**
 * Every paid DataForSEO request (lib/website/dfs-guard.ts): what it cost, and its answer while it may be used again
 * instead of paying twice. "reused" rows cost nothing; their estimate is what was saved.
 */
export const siteSeoCalls = pgTable(
  "site_seo_calls",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id").references(() => siteSeoProjects.id, { onDelete: "set null" }),
    /** DfsKind in dataforseo-core.ts. */
    kind: text("kind").notNull(),
    path: text("path").notNull(),
    /** Fingerprint of the question: address and body. */
    key: text("key").notNull(),
    /** The UAE day it counts in. */
    day: date("day").notNull(),
    status: text("status", { enum: ["running", "done", "failed", "reused"] }).notNull(),
    estimateUsd: real("estimate_usd").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    /** Compressed (gzip, base64); "" = not kept. */
    answer: text("answer").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_seo_calls_key_idx").on(t.key, t.createdAt), index("site_seo_calls_day_idx").on(t.day), index("site_seo_calls_at_idx").on(t.createdAt)],
);

/** The SEO plan: keywords we want to rank for, grouped in clusters, each aimed at one page and given a date. */
export const siteKeywords = pgTable(
  "site_keywords",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    keyword: text("keyword").notNull(),
    /** The country whose Google it is measured in (ISO 3166 alpha-2, MARKETS in lib/website/dataforseo-core.ts): volumes and rank checks use it. */
    market: text("market").notNull().default("AE"),
    cluster: text("cluster").notNull().default(""),
    intent: text("intent", { enum: ["commercial", "transactional", "informational", "navigational"] }).notNull().default("commercial"),
    industryId: integer("industry_id").references(() => siteIndustries.id, { onDelete: "set null" }),
    categoryId: integer("category_id").references(() => siteCategories.id, { onDelete: "set null" }),
    /** 1 = write first, 3 = later. */
    priority: integer("priority").notNull().default(2),
    /** Monthly searches and difficulty (0-100) when a tool gave them; empty from web research alone. */
    volume: integer("volume"),
    difficulty: integer("difficulty"),
    source: text("source", { enum: ["research", "gsc", "csv", "dataforseo"] }).notNull().default("research"),
    targetPostId: integer("target_post_id").references(() => sitePosts.id, { onDelete: "set null" }),
    /** The page it should land on when that page is not a post (an industry hub, a category). */
    targetPath: text("target_path").notNull().default(""),
    status: text("status", { enum: ["idea", "planned", "writing", "draft", "published"] }).notNull().default("idea"),
    plannedFor: date("planned_for"),
    /** In the Monday ranking check: yes / no as chosen by the team, or null = the automatic rule (autoTracked). */
    tracked: boolean("tracked"),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("site_keywords_keyword_market_uq").on(t.projectId, sql`lower(${t.keyword})`, t.market),
    index("site_keywords_cluster_idx").on(t.projectId, t.cluster),
    index("site_keywords_status_idx").on(t.projectId, t.status, t.plannedFor),
  ],
);

/**
 * Keyword ideas from Google (DataForSEO "Find keywords": Google Ads keyword ideas for seed terms in one country). The
 * good ones are added to the plan (site_keywords); the rest are dismissed. Searching again refreshes the numbers.
 */
export const siteKeywordIdeas = pgTable(
  "site_keyword_ideas",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    market: text("market").notNull().default("AE"),
    keyword: text("keyword").notNull(),
    /** The seed terms that found it and the cluster it goes into when added. */
    seed: text("seed").notNull().default(""),
    cluster: text("cluster").notNull().default(""),
    volume: integer("volume"),
    /** Google Ads competition for paid ads: LOW / MEDIUM / HIGH, and 0-100. */
    competition: text("competition"),
    competitionIndex: integer("competition_index"),
    /** What advertisers pay per click in USD: a high price means buyers search it. */
    cpcUsd: real("cpc_usd"),
    highBidUsd: real("high_bid_usd"),
    /** The last 12 months, oldest first. */
    trend: jsonb("trend").$type<number[]>().notNull().default([]),
    status: text("status", { enum: ["new", "added", "dismissed"] }).notNull().default("new"),
    keywordId: integer("keyword_id").references(() => siteKeywords.id, { onDelete: "set null" }),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_keyword_ideas_uq").on(t.projectId, t.market, sql`lower(${t.keyword})`), index("site_keyword_ideas_status_idx").on(t.projectId, t.market, t.status)],
);

/**
 * Link prospects (DataForSEO backlinks): sites that link to several competitors but not to us (directories, trade
 * portals, blogs, partner lists). The team works through them: contacted, listed, or skipped.
 */
export const siteLinkProspects = pgTable(
  "site_link_prospects",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    domain: text("domain").notNull(),
    /** DataForSEO domain rank, 0-100 (higher = stronger). */
    rank: integer("rank").notNull().default(0),
    spamScore: integer("spam_score").notNull().default(0),
    /** Each competitor it links to, with how many links. */
    competitors: jsonb("competitors").$type<{ domain: string; backlinks: number }[]>().notNull().default([]),
    linksToUs: boolean("links_to_us").notNull().default(false),
    status: text("status", { enum: ["new", "contacted", "listed", "skipped"] }).notNull().default("new"),
    notes: text("notes").notNull().default(""),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_link_prospects_domain_uq").on(t.projectId, t.domain), index("site_link_prospects_status_idx").on(t.projectId, t.status)],
);

/**
 * Every link from another site to a project's website: read from DataForSEO once a week (lib/website/backlinks.ts), and
 * added from an Ahrefs or Search Console export. One row per linking page and page it links to.
 */
export const siteBacklinks = pgTable(
  "site_backlinks",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    /** Short fingerprints of the linking page, and of it together with the page it links to (linkKeys in seo-links-core.ts). */
    fromKey: text("from_key").notNull(),
    key: text("key").notNull(),
    /** The linking site without www. */
    domainFrom: text("domain_from").notNull(),
    urlFrom: text("url_from").notNull(),
    /** "" = not known: Search Console names only the linking page. */
    urlTo: text("url_to").notNull().default(""),
    /** Our page: "/products/x", or "blog.zeronix.ae/x" on a subdomain. */
    pathTo: text("path_to").notNull().default(""),
    title: text("title").notNull().default(""),
    country: text("country").notNull().default(""),
    anchor: text("anchor").notNull().default(""),
    /** anchor, image, redirect, canonical, alternate, meta; "" = not known. */
    type: text("type").notNull().default(""),
    /** null = not known. */
    dofollow: boolean("dofollow"),
    /** "nofollow sponsored ugc", as on the link. */
    rel: text("rel").notNull().default(""),
    /** How strong the linking site is, 0-100 (DataForSEO rank, else Ahrefs Domain Rating). */
    domainRank: integer("domain_rank"),
    /** 0-100; over 40 is likely spam. */
    spam: integer("spam"),
    /** Our page answers with an error. */
    broken: boolean("broken").notNull().default(false),
    firstSeen: date("first_seen"),
    lastSeen: date("last_seen"),
    /** Set when the link is gone; null = it is there. */
    lostOn: date("lost_on"),
    /** Who found it: dataforseo, ahrefs, gsc, bing. */
    sources: jsonb("sources").$type<("dataforseo" | "ahrefs" | "gsc" | "bing")[]>().notNull().default([]),
    /** The last DataForSEO read that had it; null = only from a file, so a read never calls it lost. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_backlinks_key_uq").on(t.projectId, t.key), index("site_backlinks_domain_idx").on(t.projectId, t.domainFrom), index("site_backlinks_from_idx").on(t.projectId, t.fromKey)],
);

/**
 * Paid lookups kept so the same question is not paid for twice in a week (lib/website/seo-lookup.ts): another site's
 * searches and pages ("site"), who links to it ("links"), and a researched keyword ("keyword"). Public facts, so every
 * project shares them.
 */
export const siteSeoLookups = pgTable(
  "site_seo_lookups",
  {
    id: serial("id").primaryKey(),
    /** "bing" = free related searches from Bing Webmaster Tools. */
    kind: text("kind", { enum: ["site", "links", "keyword", "bing"] }).notNull(),
    /** The domain, or the keyword in lower case. */
    target: text("target").notNull(),
    /** Country code; "" for links, which have none. */
    market: text("market").notNull().default(""),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    costUsd: real("cost_usd").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_seo_lookups_target_uq").on(t.kind, t.target, t.market), index("site_seo_lookups_kind_idx").on(t.kind, t.createdAt)],
);

/** Questions a buyer would ask an AI assistant ("where to buy MikroTik in Dubai for Kenya"), checked once a month. */
export const siteAiPrompts = pgTable("site_ai_prompts", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => siteSeoProjects.id),
  prompt: text("prompt").notNull(),
  market: text("market").notNull().default("AE"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One AI engine's answer to one question on one day: whether it names us, cites our site, and which sites it relies on. */
export const siteAiChecks = pgTable(
  "site_ai_checks",
  {
    id: serial("id").primaryKey(),
    promptId: integer("prompt_id")
      .notNull()
      .references(() => siteAiPrompts.id, { onDelete: "cascade" }),
    engine: text("engine", { enum: ["chat_gpt", "perplexity", "gemini", "claude"] }).notNull(),
    model: text("model").notNull().default(""),
    checkedOn: date("checked_on").notNull(),
    /** The answer names us (the project's brand words). */
    mentioned: boolean("mentioned").notNull().default(false),
    /** The answer links to our site. */
    cited: boolean("cited").notNull().default(false),
    answer: text("answer").notNull().default(""),
    sources: jsonb("sources").$type<{ domain: string; url: string; title: string }[]>().notNull().default([]),
    error: text("error").notNull().default(""),
    costUsd: real("cost_usd").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_ai_checks_day_uq").on(t.promptId, t.engine, t.checkedOn), index("site_ai_checks_day_idx").on(t.checkedOn)],
);

/**
 * One weekly Google check of a planned keyword (DataForSEO, UAE results, lib/website/dataforseo.ts): where our site
 * ranked (null = not in the top 30) and which domains held the top ten, for "who ranks above us".
 */
export const siteKeywordRanks = pgTable(
  "site_keyword_ranks",
  {
    id: serial("id").primaryKey(),
    keywordId: integer("keyword_id")
      .notNull()
      .references(() => siteKeywords.id, { onDelete: "cascade" }),
    checkedOn: date("checked_on").notNull(),
    position: integer("position"),
    url: text("url").notNull().default(""),
    top: jsonb("top").$type<{ position: number; domain: string; url: string }[]>().notNull().default([]),
    /** Google's "People also ask" on that search, with the site that answers each one. */
    questions: jsonb("questions").$type<{ question: string; domain: string; url: string }[]>().notNull().default([]),
    /** What else the results page showed: ai_overview, local_pack, shopping… */
    features: jsonb("features").$type<string[]>().notNull().default([]),
    /** The sites Google's AI Overview links to, and whether we are one of them; null = no AI Overview. */
    aiOverview: jsonb("ai_overview").$type<{ cited: boolean; domains: string[] }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_keyword_ranks_day_uq").on(t.keywordId, t.checkedOn), index("site_keyword_ranks_day_idx").on(t.checkedOn)],
);

/**
 * Ranking checks ordered from DataForSEO's standard queue and not answered yet. The worker collects each one when it is
 * ready (usually minutes) and writes site_keyword_ranks.
 */
export const siteRankTasks = pgTable(
  "site_rank_tasks",
  {
    taskId: text("task_id").primaryKey(),
    keywordId: integer("keyword_id")
      .notNull()
      .references(() => siteKeywords.id, { onDelete: "cascade" }),
    checkedOn: date("checked_on").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
    triedAt: timestamp("tried_at", { withTimezone: true }),
  },
  (t) => [index("site_rank_tasks_tried_idx").on(t.triedAt)],
);

/**
 * Whether Google has each page of the sitemap in its index (Search Console's URL Inspection, free), re-read weekly by
 * the worker (lib/website/index-check.ts).
 */
export const sitePageIndex = pgTable(
  "site_page_index",
  {
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    path: text("path").notNull(),
    indexed: boolean("indexed").notNull().default(false),
    /** Google's own words: "Submitted and indexed", "Discovered - currently not indexed"… */
    coverage: text("coverage").notNull().default(""),
    lastCrawl: timestamp("last_crawl", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.path] })],
);

/**
 * SEO › Site check (lib/website/seo-audit.ts): one row per run of a site crawl, a page's speed test, our link
 * profile or the Google Business Profile. The newest "done" row of a kind is what the page shows; older ones are history.
 */
export const siteSeoAudits = pgTable(
  "site_seo_audits",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => siteSeoProjects.id),
    kind: text("kind", { enum: ["crawl", "speed", "links", "profile"] }).notNull(),
    /** The page path (speed), the domain (crawl, links) or the business name searched (profile). */
    target: text("target").notNull().default(""),
    status: text("status", { enum: ["running", "done", "failed"] }).notNull().default("running"),
    /** DataForSEO's crawl id while it runs. */
    taskId: text("task_id").notNull().default(""),
    /** 0-100 where the kind has a score. */
    score: real("score"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    error: text("error").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("site_seo_audits_kind_idx").on(t.projectId, t.kind, t.createdAt)],
);

/**
 * Pictures waiting to be fetched for an imported product (Website › Products › Import listing): the listing's product
 * page is read by the worker, its gallery pictures are saved under our own names and set on the product.
 * "fetching" is the one product the worker is on right now (picture-queue.ts); the queue's pause lives in site_settings.
 */
export const sitePictureQueue = pgTable(
  "site_picture_queue",
  {
    productId: integer("product_id")
      .primaryKey()
      .references(() => siteProducts.id, { onDelete: "cascade" }),
    pageUrl: text("page_url").notNull(),
    status: text("status", { enum: ["queued", "fetching", "done", "failed"] }).notNull().default("queued"),
    /** Pictures saved so far (while fetching) or in all (done). */
    pictures: integer("pictures").notNull().default(0),
    /** Pictures found on the product page (at most MAX_PICTURES), for "picture 2 of 4". */
    found: integer("found").notNull().default(0),
    /** Failed tries (network errors, server errors); the shop refusing us does not count. */
    attempts: integer("attempts").notNull().default(0),
    error: text("error").notNull().default(""),
    /** When it was (re)queued: the progress bar's run starts at the oldest one still waiting. */
    queuedAt: timestamp("queued_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_picture_queue_status_idx").on(t.status, t.updatedAt)],
);

// ---------- Shop (S.3): customers, sign-in codes, orders ----------

/** A shopper who signed in with an email code. Every checkout signs in first (2026-12-08); older guest orders have no row here. */
export const siteCustomers = pgTable("site_customers", {
  id: serial("id").primaryKey(),
  /** Lower case. */
  email: text("email").notNull().unique(),
  name: text("name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  company: text("company").notNull().default(""),
  trn: text("trn").notNull().default(""),
  address: jsonb("address").$type<{ emirate: string; area: string; street: string }>().notNull().default({ emirate: "", area: "", street: "" }),
  /** The address book (2026-11-29): UAE addresses only, one marked default; `address` keeps a copy of the default. */
  addresses: jsonb("addresses").$type<{ id: string; label: string; emirate: string; area: string; street: string; isDefault: boolean }[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** Where they want deliveries (ISO code, from the Deliver to dialog); "" = not chosen, counted as the UAE. */
  country: text("country").notNull().default(""),
});

/**
 * A signed-in browser (2026-12-08): the cookie holds a random token, this row its hash, so a session can be ended here at
 * any moment (Website › Customers, or the customer's "Sign out of all devices"). How long one lasts: store-core.ts.
 */
export const siteSessions = pgTable(
  "site_sessions",
  {
    id: serial("id").primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => siteCustomers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** "Phone · iPhone · iOS · Safari" */
    device: text("device").notNull().default(""),
    country: text("country").notNull().default(""),
    city: text("city").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** logout = signed out in that browser, all = the customer's "all devices", staff = ended in Website › Customers. */
    endReason: text("end_reason", { enum: ["", "logout", "all", "staff"] }).notNull().default(""),
    /** The ZeronixOS user who ended it (no foreign key: another database). */
    endedBy: integer("ended_by"),
  },
  (t) => [index("site_sessions_customer_idx").on(t.customerId, t.lastSeenAt)],
);

/** 6-digit sign-in codes, stored hashed; valid 10 minutes, 5 tries. */
export const siteLoginCodes = pgTable(
  "site_login_codes",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    tries: integer("tries").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_login_codes_email_idx").on(t.email, t.createdAt)],
);

/** A web order: priced by the portal from site_products when it was placed (never from the browser). */
/** The last offer or collection touch of the visit that ordered: an offer page or one of its sections, or a collection. */
export interface SiteOrderAttribution {
  campaign?: string;
  section?: string;
  collection?: string;
}

export const siteOrders = pgTable(
  "site_orders",
  {
    id: serial("id").primaryKey(),
    number: text("number").notNull().unique(),
    customerId: integer("customer_id").references(() => siteCustomers.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    company: text("company").notNull().default(""),
    trn: text("trn").notNull().default(""),
    /** export = a buyer outside the UAE: VAT 0%, handed to their cargo agent in Dubai, paid after inspection there. */
    delivery: text("delivery", { enum: ["delivery", "pickup", "export"] }).notNull().default("delivery"),
    /** An export order has `country` (ISO code), the city in `area`, and the cargo agent once known. */
    address: jsonb("address").$type<{ emirate: string; area: string; street: string; country?: string; agent?: { name: string; phone: string; address: string } }>().notNull().default({ emirate: "", area: "", street: "" }),
    payment: text("payment", { enum: ["request", "cod", "bank", "card"] }).notNull(),
    /** Online payment (payment "card"): the Nomod Hosted Checkout id of the latest attempt, and when it was paid. */
    paymentRef: text("payment_ref").notNull().default(""),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    items: jsonb("items").$type<{ productId: number; slug: string; name: string; mpn: string; qty: number; unitPrice: string }[]>().notNull().default([]),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
    vat: numeric("vat", { precision: 12, scale: 2 }).notNull(),
    total: numeric("total", { precision: 12, scale: 2 }).notNull(),
    /** Delivery charge incl. VAT, part of `total` (0 for pickup or free delivery). */
    deliveryFee: numeric("delivery_fee", { precision: 12, scale: 2 }).notNull().default("0"),
    /** The ZeronixOS Sales order made from it (Website › Orders › Create sales order). */
    salesOrderId: integer("sales_order_id"),
    salesOrderNumber: text("sales_order_number").notNull().default(""),
    /** Courier and tracking number, entered when it ships. */
    tracking: jsonb("tracking").$type<{ courier?: string; number?: string; url?: string }>().notNull().default({}),
    /** Set by the Sales sync when something needs staff (the Sales order was cancelled). */
    syncNote: text("sync_note").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** Where the customer was when ordering, if they shared it at checkout (browser location, for the driver). */
    location: jsonb("location").$type<{ lat: number; lng: number; accuracy?: number; at: string }>(),
    internalNote: text("internal_note").notNull().default(""),
    status: text("status", { enum: ["new", "confirmed", "paid", "shipped", "delivered", "cancelled"] }).notNull().default("new"),
    /** When it first became delivered (the review request goes out 3 days later). */
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** The offer or collection the buyer last came through in that visit (Website › Campaigns › Results). */
    attribution: jsonb("attribution").$type<SiteOrderAttribution>(),
    site: text("site").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_orders_status_idx").on(t.status, t.createdAt), index("site_orders_customer_idx").on(t.customerId, t.createdAt)],
);

// ---------- Shop carts (2026-12-03): what each browser has in its cart, for Website › Abandoned carts ----------

/** One line as the browser had it (its own copy of the product's name, link, picture and the price it was shown). */
export interface SiteCartItem {
  slug: string;
  name: string;
  href: string;
  image: string | null;
  price: string;
  qty: number;
}

/** A reminder email sent from Website › Abandoned carts. */
export interface SiteCartReminder {
  at: string;
  /** The ZeronixOS user who sent it (no foreign key: another database). */
  by: number;
  to: string;
  offer: string;
  subject: string;
}

/**
 * A browser's cart, copied here as it changes (the cart itself lives in the visitor's browser). `key` is the browser's
 * own random cart id, renewed after each order. Contact details come from the signed-in customer or from what the
 * visitor typed at checkout. Guests without details are known only by their session, device, place and source.
 */
export const siteCarts = pgTable(
  "site_carts",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull().unique(),
    customerId: integer("customer_id").references(() => siteCustomers.id, { onDelete: "set null" }),
    email: text("email").notNull().default(""),
    name: text("name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    items: jsonb("items").$type<SiteCartItem[]>().notNull().default([]),
    itemCount: integer("item_count").notNull().default(0),
    /** As the browser showed it, AED with VAT. */
    total: numeric("total", { precision: 12, scale: 2 }).notNull().default("0"),
    /** How far they got: "cart" (added something) or "checkout" (opened the checkout). */
    stage: text("stage", { enum: ["cart", "checkout"] }).notNull().default("cart"),
    /** The tab's session id (site tracker) and the chat widget's browser id, to find their visit and chat. */
    sessionKey: text("session_key").notNull().default(""),
    chatVisitor: text("chat_visitor").notNull().default(""),
    device: text("device").notNull().default(""),
    country: text("country").notNull().default(""),
    city: text("city").notNull().default(""),
    landing: text("landing").notNull().default(""),
    referrer: text("referrer").notNull().default(""),
    utm: jsonb("utm").$type<SiteUtm>(),
    lastPage: text("last_page").notNull().default(""),
    /** The order it became (from the checkout, or the reminder's link). */
    orderNumber: text("order_number").notNull().default(""),
    orderedAt: timestamp("ordered_at", { withTimezone: true }),
    /** The offer in the latest reminder ("free-delivery", "5", "10" percent, "" none), and when an order used it. */
    offer: text("offer").notNull().default(""),
    offerUsedAt: timestamp("offer_used_at", { withTimezone: true }),
    reminders: jsonb("reminders").$type<SiteCartReminder[]>().notNull().default([]),
    /** They said no to cart reminders (at checkout, or the link in a reminder): no reminder goes to this email again. */
    noReminders: boolean("no_reminders").notNull().default(false),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** The last time the cart or the visitor's details changed. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_carts_updated_idx").on(t.updatedAt), index("site_carts_customer_idx").on(t.customerId), index("site_carts_email_idx").on(t.email)],
);

// ---------- Badges and reviews (2026-12-15) ----------

/** A product badge on the card (Hot, Deal, New): Website › Settings › Badges. The "-X% OFF" badge is automatic. */
export interface SiteProductBadge {
  id: number;
  /** ISO time it stops showing; null = until removed. */
  until: string | null;
}

export const siteBadges = pgTable("site_badges", {
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  /** A colour key (website lib/badges.ts), never a free colour. */
  color: text("color").notNull().default("red"),
  sort: integer("sort").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One review request per delivered order: the emailed link (/review/{token}; only the hash is kept) and the private
 * service rating the buyer gives with it. The token is the proof of purchase: only buyers can review.
 */
export const siteReviewRequests = pgTable("site_review_requests", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .unique()
    .references(() => siteOrders.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  sentCount: integer("sent_count").notNull().default(0),
  /** ZeronixOS users.id of whoever sent it by hand; null = the automatic one. */
  sentBy: integer("sent_by"),
  lastError: text("last_error").notNull().default(""),
  /** Delivery and service, 1-5, for the team only (a shop's reviews of itself get no stars in Google). */
  serviceRating: integer("service_rating"),
  serviceComment: text("service_comment").notNull().default(""),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A buyer's review of one product from one order. Shown on the product page once an admin approves it. */
export const siteReviews = pgTable(
  "site_reviews",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => siteProducts.id, { onDelete: "cascade" }),
    orderId: integer("order_id").references(() => siteOrders.id, { onDelete: "set null" }),
    requestId: integer("request_id").references(() => siteReviewRequests.id, { onDelete: "set null" }),
    /** As shown: first name and initial ("Ahmed K."). */
    authorName: text("author_name").notNull(),
    email: text("email").notNull(),
    rating: integer("rating").notNull(),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    /** pending -> approved / rejected (reasons are the Google policy list: never "negative"). */
    status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
    rejectReason: text("reject_reason").notNull().default(""),
    moderatedBy: integer("moderated_by"),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_reviews_order_product_uq").on(t.orderId, t.productId), index("site_reviews_product_idx").on(t.productId, t.status), index("site_reviews_status_idx").on(t.status, t.createdAt)],
);

/** A buyer's photo with a review (up to 5): served only while the review is approved and the photo not hidden. */
export const siteReviewPhotos = pgTable(
  "site_review_photos",
  {
    id: serial("id").primaryKey(),
    reviewId: integer("review_id").references(() => siteReviews.id, { onDelete: "cascade" }),
    /** The request it was uploaded with, before the review is saved. */
    requestId: integer("request_id").references(() => siteReviewRequests.id, { onDelete: "cascade" }),
    storedName: text("stored_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    width: integer("width").notNull().default(0),
    height: integer("height").notNull().default(0),
    /** Hidden by an admin (a screenshot, a person's face): the review can still show. */
    hidden: boolean("hidden").notNull().default(false),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("site_review_photos_review_idx").on(t.reviewId)],
);
