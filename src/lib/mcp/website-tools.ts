import "server-only";
import { z } from "zod";
import { assertApp, runAsClaude } from "@/lib/auth/session";
import {
  agentLinks,
  catalogueSummary,
  categoryTree,
  createDraftProduct,
  listForAgent,
  priceHistory,
  productForAgent,
  resolveProduct,
  rollbackPrice,
  setPriceLock,
  updatePrice,
  updateSeo,
  type Actor,
} from "@/lib/website/agent-catalog";
import { CodedError } from "@/lib/user-error";
import { app, defineTool, type McpCtx, type McpTool } from "./tool";

/**
 * Website app tools: the zeronixtech.com catalogue for an AI agent (README "Claude connector › Website tools"). Every
 * tool needs the Website app; the writes also need a connection with Write, and run the portal's own check (the app and
 * punch-in, lib/auth/session.ts assertApp) as the connected person. Reads and writes go through
 * lib/website/agent-catalog.ts, which never returns procurement data (supplier, cost, margin, the procurement link).
 * No tool deletes, publishes, changes a web address or touches orders, quotes, invoices, payments or shipping.
 */

const NEEDS = "needs the Website app";
const website = app("website");

const VAT = "AED including 5% UAE VAT (what the site shows)";
const ERRORS_PRICE =
  "Refusals come back as an error whose text starts with a code: PRICE_LOCKED (a person locked the price), PROMO_ACTIVE (a sale price set in the portal is running), CONFLICT (the stored price is not expected_current_price_aed: someone changed it; read again and ask the user), CHANGE_TOO_LARGE (more than 10%, or a first price: ask the user, then call again with allow_large_change: true), INVALID_PRICE, NOT_FOUND. Report the code to the user; never retry with a different expected price on your own.";

const reason = z.string().trim().min(3).max(500).describe("Why this change is made, in a sentence (kept in the audit log)");
const sourceUrls = z.array(z.url().max(500)).max(10).default([]).describe("Pages the change is based on (brand spec page, price source)");
const priceValue = z.union([z.number(), z.string()]).describe(`A price, ${VAT}, e.g. 4149 or 4149.50`);
const toPrice = (v: number | string) => (typeof v === "number" ? v : v.trim() === "" ? NaN : Number(v.replace(/,/g, "")));

/** The connected person making a change, after the portal's own Website check (the app, and punch-in for sales staff). */
async function actor(c: McpCtx, tool: string): Promise<Actor> {
  const user = { id: c.auth.userId, name: c.auth.name, email: c.auth.email, role: c.auth.role, sv: c.auth.sv };
  await runAsClaude(user, () => assertApp("website"));
  return { userId: c.auth.userId, orgId: c.auth.orgId, via: { grantId: c.auth.grantId, tool } };
}

const summary = defineTool({
  name: "website_catalogue_summary",
  title: "Website catalogue summary",
  description: `Totals of the zeronixtech.com product catalogue: by status (published, draft, archived), by category and brand (with ids and slugs for the other tools), how many show a price versus "price on request" or hidden, how many are price-locked or on sale, how many have their own SEO title and meta description, and when the catalogue last changed. Read only.`,
  needs: website,
  needsText: NEEDS,
  input: z.object({}),
  async run() {
    return catalogueSummary();
  },
});

const products = defineTool({
  name: "website_products",
  title: "List website products",
  description: `Search and list zeronixtech.com products, most recently changed first, ${50} per page by default (max 200). Each row: productId, sku/mpn (the part number), name, brand, category, subcategory, url (public page), link (portal), listPriceAedInclVat, priceAedInclVat (what the page shows now, ${VAT}; empty when not shown), compareAtPriceAedInclVat (list price struck through during a sale), priceLocked, promoActive/promoEndsAt, availability as shown, status, updatedAt (pass it to website_update_seo as expected_updated_at), seoComplete (own SEO title and meta both set). Returns total and nextCursor (give it back as cursor for the next page). No supplier, cost or margin data is ever included.`,
  needs: website,
  needsText: NEEDS,
  input: z.object({
    query: z.string().max(120).optional().describe("Words that must all appear in the name, part number (SKU/MPN) or series"),
    category: z.union([z.number().int(), z.string().max(90)]).optional().describe("Category id, slug or name; a parent category includes its subcategories"),
    brand: z.union([z.number().int(), z.string().max(60)]).optional().describe("Brand id, slug or name"),
    status: z.enum(["published", "unpublished", "draft", "archived", "any"]).default("any").describe("unpublished = draft or archived"),
    has_price: z.boolean().optional().describe("true: only products whose page shows a price; false: price on request, hidden or no price"),
    price_locked: z.boolean().optional(),
    updated_since: z.iso.date().or(z.iso.datetime({ offset: true })).optional().describe("ISO date or date-time"),
    limit: z.number().int().min(1).max(200).default(50),
    cursor: z.string().max(200).optional().describe("nextCursor from the previous page"),
  }),
  async run(a, c) {
    return listForAgent(
      { query: a.query, category: a.category, brand: a.brand, status: a.status, hasPrice: a.has_price, priceLocked: a.price_locked, updatedSince: a.updated_since ? new Date(a.updated_since) : undefined, limit: a.limit, cursor: a.cursor },
      agentLinks(c.base),
    );
  },
});

const productGet = defineTool({
  name: "website_product_get",
  title: "Website product details",
  description: `One zeronixtech.com product in full, by product_id or sku (part number): everything website_products gives, plus variants, specifications (and their groups), description (Markdown) and its HTML, features, pros/cons, FAQs, images (imageId, url, alt), tags, gtin, the SEO fields (seoTitle, metaDescription, h1, canonicalUrl, og) and the structured data the page outputs (Product, and an Offer only when a price is shown, at the price a buyer pays now, ${VAT}), related products, warranty, keyboard and region, and the store's international order policy. Prices are ${VAT}. No supplier, cost or margin data.`,
  needs: website,
  needsText: NEEDS,
  input: z.object({ product_id: z.number().int().positive().optional(), sku: z.string().trim().max(80).optional().describe("The part number (MPN), when product_id is not known") }),
  async run(a, c) {
    return productForAgent(await resolveProduct({ productId: a.product_id, sku: a.sku }), agentLinks(c.base));
  },
});

const history = defineTool({
  name: "website_price_history",
  title: "Website price history",
  description:
    "Every recorded change of a product's price fields (list_price, sale_price, sale_ends_at, price_locked), newest first: old and new value (AED including VAT), reason, sources, who made it, whether it came through Claude (via: connection and tool) or the portal (product editor, Import listing), when, and auditLogId. Pass an auditLogId of a list_price change to website_rollback_price to undo it. Changes made before this history started are not listed.",
  needs: website,
  needsText: NEEDS,
  input: z.object({
    product_id: z.number().int().positive(),
    from: z.iso.date().or(z.iso.datetime({ offset: true })).optional(),
    to: z.iso.date().or(z.iso.datetime({ offset: true })).optional(),
  }),
  async run(a) {
    const to = a.to ? new Date(a.to.length === 10 ? `${a.to}T23:59:59.999Z` : a.to) : undefined;
    const rows = await priceHistory(a.product_id, { from: a.from ? new Date(a.from) : undefined, to });
    return {
      productId: a.product_id,
      changes: rows.map((r) => ({ auditLogId: r.auditLogId, at: r.at.toISOString(), field: r.field, variantId: r.variantId, old: r.old, new: r.value, reason: r.reason, sources: r.sources, by: r.by, via: r.via ? `Claude (${r.via.tool}, connection ${r.via.grantId})` : "portal", action: r.action, largeChange: r.largeChange || undefined, rollbackOf: r.rollbackOf })),
    };
  },
});

const categories = defineTool({
  name: "website_categories",
  title: "Website categories",
  description: "The zeronixtech.com category tree: ids, slugs, names, status, public url, product counts (all and published; a parent counts its subcategories' products) and the category SEO fields (seoTitle, metaDescription, whether it has a buying guide and FAQs). Read only.",
  needs: website,
  needsText: NEEDS,
  input: z.object({}),
  async run() {
    return categoryTree();
  },
});

const updatePriceTool = defineTool({
  name: "website_update_price",
  title: "Change a website price",
  write: true,
  needs: website,
  needsText: NEEDS,
  description: [
    `Sets a zeronixtech.com product's list price, ${VAT}. Ask the user before calling and never invent a price: use one the user gave or a source you cite.`,
    "Give the price you read (expected_current_price_aed, null when the product has no price) so a change made meanwhile is never overwritten.",
    ERRORS_PRICE,
    "Setting the price it already has changes nothing and succeeds (safe to retry).",
    "It does not switch a 'price on request' product to showing its price (priceShown says whether the page shows it), does not set or end a sale, and never publishes.",
    "variant_id changes a variant's price instead (variant prices are not shown on the site yet).",
    "Returns old and new price, changePct, auditLogId and the product as saved; the page, its JSON-LD and the shopping feeds refresh together (siteRefreshed).",
  ].join(" "),
  input: z.object({
    product_id: z.number().int().positive(),
    variant_id: z.number().int().positive().optional(),
    expected_current_price_aed: priceValue.nullable().describe("The list price you read (listPriceAedInclVat), null when it has none"),
    new_price_aed: priceValue,
    reason,
    source_urls: sourceUrls,
    allow_large_change: z.boolean().default(false).describe("Only after the user approved a change over 10% (or a first price) in the chat"),
  }),
  async run(a, c) {
    const who = await actor(c, "website_update_price");
    const expected = a.expected_current_price_aed === null ? null : toPrice(a.expected_current_price_aed);
    if (expected !== null && !Number.isFinite(expected)) throw new CodedError("INVALID_PRICE", "expected_current_price_aed is not a number.");
    return updatePrice({ productId: a.product_id, variantId: a.variant_id, expected, next: toPrice(a.new_price_aed), allowLarge: a.allow_large_change, reason: a.reason, sources: a.source_urls }, who, agentLinks(c.base));
  },
});

const lockTool = defineTool({
  name: "website_set_price_lock",
  title: "Lock or unlock a website price",
  write: true,
  needs: website,
  needsText: NEEDS,
  description:
    "Locks a product's price against automatic repricing (website_update_price, website_rollback_price and the portal's Import listing then leave it alone), or unlocks it. A person can still change a locked price in Website › Products. Ask the user before calling. Audited; returns auditLogId and the product.",
  input: z.object({ product_id: z.number().int().positive(), locked: z.boolean(), reason }),
  async run(a, c) {
    return setPriceLock({ productId: a.product_id, locked: a.locked, reason: a.reason }, await actor(c, "website_set_price_lock"), agentLinks(c.base));
  },
});

const seoTool = defineTool({
  name: "website_update_seo",
  title: "Update a website product's SEO and content",
  write: true,
  needs: website,
  needsText: NEEDS,
  description: [
    "Changes a product's SEO and content fields; only the fields you give change. Ask the user before calling.",
    "expected_updated_at is the product's updatedAt as you read it: if it changed since, the call is refused with CONFLICT (read again and redo it).",
    "seo_title: a warning over 60 characters, refused over 70. meta_description: a warning over 160, refused over 170. Nothing is cut short.",
    "description is Markdown; it is rendered and sanitised, and raw HTML in it is dropped.",
    "specifications are merged into the existing ones (an empty value removes that key); features (max 8), faqs (max 20), tags and related_product_ids replace the whole list; image_alt_texts maps imageId to alt text.",
    "It cannot change the name, web address (slug), canonical URL, price, status or anything else, and never publishes.",
    "Returns each changed field old → new with its auditLogId, warnings, and the product as saved (its new updatedAt for a next call).",
  ].join(" "),
  input: z.strictObject({
    product_id: z.number().int().positive(),
    expected_updated_at: z.iso.datetime({ offset: true }).describe("updatedAt from website_products / website_product_get"),
    seo_title: z.string().trim().max(200).optional(),
    meta_description: z.string().trim().max(400).optional(),
    h1: z.string().trim().max(300).optional().describe("Page heading; empty = the product name"),
    description: z.string().max(20000).optional().describe("Markdown"),
    features: z.array(z.string().trim().min(1).max(300)).max(8).optional(),
    specifications: z.record(z.string().max(60), z.string().max(400)).optional(),
    faqs: z.array(z.strictObject({ q: z.string().trim().min(1).max(300), a: z.string().trim().min(1).max(2000) })).max(20).optional(),
    image_alt_texts: z.record(z.string().regex(/^\d+$/), z.string().trim().max(300)).optional().describe("{ imageId: alt text }"),
    tags: z.array(z.string().trim().max(40)).max(30).optional(),
    related_product_ids: z.array(z.number().int().positive()).max(12).optional(),
    reason,
    source_urls: sourceUrls,
  }),
  async run(a, c) {
    const who = await actor(c, "website_update_seo");
    return updateSeo(
      {
        productId: a.product_id,
        expectedUpdatedAt: new Date(a.expected_updated_at),
        reason: a.reason,
        sources: a.source_urls,
        patch: {
          seoTitle: a.seo_title,
          metaDescription: a.meta_description,
          h1: a.h1,
          description: a.description,
          features: a.features,
          specifications: a.specifications,
          faqs: a.faqs,
          imageAltTexts: a.image_alt_texts,
          tags: a.tags,
          relatedProductIds: a.related_product_ids,
        },
      },
      who,
      agentLinks(c.base),
    );
  },
});

const draftTool = defineTool({
  name: "website_create_draft_product",
  title: "Create a draft website product",
  write: true,
  needs: website,
  needsText: NEEDS,
  description: [
    "Adds a product to the zeronixtech.com catalogue as an unpublished DRAFT; a person reviews and publishes it in Website › Products (no parameter can publish it). Ask the user before calling.",
    "brand and category must already exist (id, slug or name; see website_catalogue_summary and website_categories); subcategory must be a child of category.",
    "Refused with DUPLICATE (and the existing productIds) when the part number, the web address it would get, or the same name for that brand is already in the catalogue: update that product instead.",
    `price_aed_incl_vat is optional, ${VAT}; never invent it. image_urls must be https links on the brand's own website (IMAGE_SOURCE_NOT_ALLOWED otherwise); pictures that fail to download are listed in warnings.`,
    "description is Markdown (sanitised). seo_title over 70 or meta_description over 170 characters is refused.",
  ].join(" "),
  input: z.strictObject({
    name: z.string().trim().min(2).max(160),
    brand: z.union([z.number().int(), z.string().trim().min(1).max(60)]),
    mpn: z.string().trim().min(2).max(80).describe("Manufacturer part number (UAE one where it differs)"),
    category: z.union([z.number().int(), z.string().trim().min(1).max(90)]),
    subcategory: z.union([z.number().int(), z.string().trim().max(90)]).optional(),
    specifications: z.record(z.string().max(60), z.string().max(400)).default({}),
    description: z.string().max(20000).default("").describe("Markdown"),
    features: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
    price_aed_incl_vat: priceValue.optional(),
    seo_title: z.string().trim().max(200).optional(),
    meta_description: z.string().trim().max(400).optional(),
    tags: z.array(z.string().trim().max(40)).max(30).default([]),
    image_urls: z.array(z.url().max(1000)).max(12).default([]),
    source_urls: sourceUrls,
    reason,
  }),
  async run(a, c) {
    const who = await actor(c, "website_create_draft_product");
    const price = a.price_aed_incl_vat === undefined ? undefined : toPrice(a.price_aed_incl_vat);
    return createDraftProduct(
      {
        name: a.name,
        brand: a.brand,
        mpn: a.mpn,
        category: a.category,
        subcategory: a.subcategory,
        specifications: a.specifications,
        description: a.description,
        features: a.features,
        priceAedInclVat: price,
        seoTitle: a.seo_title,
        metaDescription: a.meta_description,
        tags: a.tags,
        imageUrls: a.image_urls,
        sourceUrls: a.source_urls,
        reason: a.reason,
      },
      who,
      agentLinks(c.base),
    );
  },
});

const rollbackTool = defineTool({
  name: "website_rollback_price",
  title: "Roll back a website price change",
  write: true,
  needs: website,
  needsText: NEEDS,
  description: [
    "Sets a product's price back to what it was before one recorded change (audit_log_id of a list_price change, from website_price_history). Ask the user before calling.",
    "The same guards and audit as website_update_price apply, and it warns when later price changes exist (it sets that old price regardless).",
    ERRORS_PRICE,
    "A change from 'no price' cannot be rolled back here (INVALID_PRICE).",
  ].join(" "),
  input: z.object({ product_id: z.number().int().positive(), audit_log_id: z.number().int().positive(), reason, allow_large_change: z.boolean().default(false) }),
  async run(a, c) {
    return rollbackPrice({ productId: a.product_id, auditLogId: a.audit_log_id, allowLarge: a.allow_large_change, reason: a.reason }, await actor(c, "website_rollback_price"), agentLinks(c.base));
  },
});

export const websiteTools: McpTool[] = [summary, products, productGet, history, categories, updatePriceTool, lockTool, seoTool, draftTool, rollbackTool];
