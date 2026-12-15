import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { SiteCheck, SiteCollectionRule } from "./types";

/**
 * Collections (Website › Collections, /collections/{slug}): the parts with no database, shared by the editor, the site
 * API, the sitemap and the tests. See src/db/site-schema.ts siteCollections.
 */

/** Fewest products, words of buying advice and questions before a collection page is offered to search engines. */
export const MIN_COLLECTION_PRODUCTS = 4;
export const MIN_COLLECTION_WORDS = 120;
export const MAX_COLLECTION_PRODUCTS = 48;

export const COLLECTION_SORTS = ["picked", "price_asc", "price_desc", "newest", "name"] as const;
export const COLLECTION_SORT_LABELS: Record<SiteCollectionRule["sort"], string> = {
  picked: "Picked first, then newest",
  price_asc: "Price, low to high",
  price_desc: "Price, high to low",
  newest: "Newest first",
  name: "Name",
};

export const BLANK_RULE: SiteCollectionRule = { pick: [], categories: [], brands: [], tags: [], priceMin: null, priceMax: null, inStockOnly: false, sort: "picked", limit: 24 };

const slugList = z.array(z.string().trim().max(90)).max(30).transform((a) => [...new Set(a.filter(Boolean))]);
const price = z.number().min(0).max(10_000_000).nullable();

export const collectionRuleSchema = z
  .object({
    pick: z.array(z.number().int().positive()).max(MAX_COLLECTION_PRODUCTS).transform((a) => [...new Set(a)]),
    categories: slugList,
    brands: slugList,
    tags: z.array(z.string().trim().toLowerCase().max(40)).max(20).transform((a) => [...new Set(a.filter(Boolean))]),
    priceMin: price,
    priceMax: price,
    inStockOnly: z.boolean(),
    onSaleOnly: z.boolean().optional(),
    sort: z.enum(COLLECTION_SORTS),
    limit: z.number().int().min(MIN_COLLECTION_PRODUCTS).max(MAX_COLLECTION_PRODUCTS),
  })
  .refine((r) => r.priceMin === null || r.priceMax === null || r.priceMin <= r.priceMax, { message: "The lowest price is above the highest price", path: ["priceMax"] });

/** True when the rule matches products by itself (not only the hand-picked ones). */
export const ruleHasFilter = (r: SiteCollectionRule) => r.categories.length > 0 || r.brands.length > 0 || r.tags.length > 0 || r.priceMin !== null || r.priceMax !== null || r.inStockOnly || Boolean(r.onSaleOnly);

/**
 * A rule that is only "everything in one category" makes a page that repeats the category page (a doorway page for
 * search engines): say so in the editor and suggest a narrower rule or the category itself.
 */
export const ruleIsJustOneCategory = (r: SiteCollectionRule) =>
  r.pick.length === 0 && r.categories.length === 1 && r.brands.length === 0 && r.tags.length === 0 && r.priceMin === null && r.priceMax === null;

/** Words in a Markdown text (markup, links and images left out). */
export function wordCount(markdown: string): number {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|~-]+/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export interface CollectionQuality {
  name: string;
  summary: string;
  criteria: string;
  intro: string;
  faqCount: number;
  products: number;
  rule: SiteCollectionRule;
  seo: { title?: string; description?: string };
}

/**
 * In search only when the page has something of its own (the same idea as the blog's term pages): enough products, a
 * summary, the criteria and real buying advice. Below that the page still works for visitors and campaigns, but it is
 * noindex,follow and left out of the sitemap.
 */
export function collectionIndexable(q: CollectionQuality): boolean {
  return q.products >= MIN_COLLECTION_PRODUCTS && q.summary.trim().length > 0 && q.criteria.trim().length > 0 && wordCount(q.intro) >= MIN_COLLECTION_WORDS && !ruleIsJustOneCategory(q.rule);
}

/** The checks panel in the editor: what stands between this collection and a good search page. */
export function collectionChecks(q: CollectionQuality): SiteCheck[] {
  const out: SiteCheck[] = [];
  const add = (key: string, label: string, level: SiteCheck["level"], detail?: string) => out.push({ key, label, level, detail });
  add("products", "Products", q.products >= MIN_COLLECTION_PRODUCTS ? "ok" : q.products > 0 ? "warn" : "fail", `${q.products} shown now (${MIN_COLLECTION_PRODUCTS} or more to be in search)`);
  const sw = wordCount(q.summary);
  add("summary", "Short answer", sw >= 25 && sw <= 80 ? "ok" : sw === 0 ? "fail" : "warn", sw ? `${sw} words (aim for 40–60: the paragraph search engines and AI assistants quote)` : "Missing");
  add("criteria", "Why these qualify", q.criteria.trim() ? "ok" : "fail", q.criteria.trim() ? "Set" : "Missing: say what a product needs to be in this list");
  const iw = wordCount(q.intro);
  add("intro", "Buying advice", iw >= MIN_COLLECTION_WORDS ? "ok" : iw > 0 ? "warn" : "fail", `${iw} words (${MIN_COLLECTION_WORDS} or more)`);
  add("faq", "Questions", q.faqCount >= 3 ? "ok" : "warn", `${q.faqCount} (3 or more helps)`);
  const title = q.seo.title || q.name;
  add("title", "Search title", title.length <= 60 ? "ok" : "warn", `${title.length} characters (60 or fewer)`);
  const d = (q.seo.description ?? "").length;
  add("meta", "Search description", d >= 110 && d <= 160 ? "ok" : "warn",d ? `${d} characters (aim for 110–160)` : "Empty: the short answer is used");
  if (ruleIsJustOneCategory(q.rule)) add("duplicate", "Not the same as a category", "fail", "This rule is just one category, so the page would repeat the category page. Narrow it (brand, tag, price) or link to the category.");
  add("index", "In search", collectionIndexable(q) ? "ok" : "warn", collectionIndexable(q) ? "Yes, once published" : "No: published, but noindex until the checks above pass");
  return out;
}

// ---------- preview links (the editor's live preview of a draft on the real site) ----------

/** How long a preview link works. */
export const PREVIEW_MINUTES = 30;

const sign = (secret: string, payload: string) => createHmac("sha256", `site-preview:${secret}`).update(payload).digest("base64url");

/** A link token for one record ("collection:12"), valid PREVIEW_MINUTES from `now`. */
export function previewToken(secret: string, subject: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + PREVIEW_MINUTES * 60;
  return `${exp}.${sign(secret, `${subject}:${exp}`)}`;
}

/** True when the token was made for this subject with this secret and has not run out. */
export function previewTokenOk(secret: string, subject: string, token: string | null | undefined, now = Date.now()): boolean {
  if (!secret || secret.length < 24 || !token) return false;
  const [exp, mac] = token.split(".");
  const at = Number(exp);
  if (!Number.isInteger(at) || at * 1000 < now || !mac) return false;
  const want = Buffer.from(sign(secret, `${subject}:${at}`));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got);
}
