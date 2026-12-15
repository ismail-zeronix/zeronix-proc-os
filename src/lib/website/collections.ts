import "server-only";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { siteDb, siteSchema } from "@/db/site";
import { audit } from "@/lib/audit";
import { collectionChecks, collectionIndexable, previewTokenOk, type CollectionQuality } from "./collections-core";
import { CONTRACT_VERSION, type SiteCollectionCard, type SiteCollectionChip, type SiteCollectionPage, type SiteCollectionsResponse, type SiteProductSummary } from "./contract";
import { renderMarkdown, slugify } from "./markdown";
import { imageRef, ruleProducts } from "./site-catalog";
import type { SiteCheck, SiteCollectionRule, SiteFaq, SiteImage, SiteSeo } from "./types";

/**
 * Collections (Website › Collections, /collections/{slug}): reusable product sets with their own page. Products are
 * never copied: a collection is a rule plus picks over site_products (site-catalog.ts ruleProducts). Anyone with the
 * Website app saves drafts; publishing and archiving are for admins (collection-actions.ts). Every change is in the
 * ZeronixOS audit_log as website.collection.*.
 */

const T = siteSchema.siteCollections;
type Row = typeof T.$inferSelect;

export interface CollectionInput {
  slug: string;
  name: string;
  heading: string;
  summary: string;
  criteria: string;
  intro: string;
  rule: SiteCollectionRule;
  faq: SiteFaq[];
  seo: SiteSeo;
  image: SiteImage | null;
  sort: number;
}

export type CollectionStatus = "draft" | "published" | "archived";

const quality = (r: Pick<Row, "name" | "summary" | "criteria" | "intro" | "faq" | "rule" | "seo">, products: number): CollectionQuality => ({
  name: r.name,
  summary: r.summary,
  criteria: r.criteria,
  intro: r.intro,
  faqCount: r.faq.length,
  products,
  rule: r.rule,
  seo: r.seo,
});

// ---------- the live set, kept a minute (the hub, the sitemap, llms.txt and the chips on product pages all read it) ----------

interface Live {
  row: Row;
  products: (SiteProductSummary & { id: number })[];
  indexable: boolean;
}

let memo: { at: number; stamp: string; data: Promise<Live[]> } | null = null;
const MEMO_MS = 60_000;

/** Forget the kept set (after a collection change in this process). */
export function forgetLiveCollections() {
  memo = null;
}

/**
 * When collections or products last changed, in one cheap query. The kept set is used only while this is the same, so a
 * publish is seen at once even when it ran in another copy of this module (a server action and a route handler do not
 * always share one); the minute's limit still covers what this misses (a category or brand switched off, a sale ending).
 */
async function changeStamp(): Promise<string> {
  const res = await siteDb.execute<{ stamp: string }>(
    sql`select concat_ws('|', (select max(updated_at)::text || ':' || count(*) from site_collections), (select max(updated_at)::text || ':' || count(*) from site_products where status = 'published')) as stamp`,
  );
  return res.rows[0]?.stamp ?? "";
}

/** Every published collection with the products it shows now, in the editor's order. */
export async function liveCollections(): Promise<Live[]> {
  const stamp = await changeStamp();
  if (memo && memo.stamp === stamp && Date.now() - memo.at < MEMO_MS) return memo.data;
  const data = (async () => {
    const rows = await siteDb.select().from(T).where(eq(T.status, "published")).orderBy(asc(T.sort), asc(T.name));
    return Promise.all(
      rows.map(async (row) => {
        const products = await ruleProducts(row.rule);
        return { row, products, indexable: collectionIndexable(quality(row, products.length)) };
      }),
    );
  })();
  memo = { at: Date.now(), stamp, data };
  data.catch(() => (memo = null));
  return data;
}

const card = (l: Live): SiteCollectionCard => ({
  slug: l.row.slug,
  name: l.row.name,
  summary: l.row.summary,
  criteria: l.row.criteria,
  count: l.products.length,
  indexable: l.indexable,
  image: imageRef(l.row.image, l.row.name) ?? l.products.find((p) => p.image)?.image ?? null,
  updatedAt: l.row.updatedAt.toISOString(),
});

/** The /collections hub: every published collection with products, the ones in search first. */
export async function publicCollections(): Promise<SiteCollectionsResponse> {
  const live = (await liveCollections()).filter((l) => l.products.length > 0);
  return { contract: CONTRACT_VERSION, collections: [...live.filter((l) => l.indexable), ...live.filter((l) => !l.indexable)].map(card) };
}

function page(row: Row, products: (SiteProductSummary & { id: number })[], others: Live[], preview: boolean): SiteCollectionPage {
  const cats = new Map<string, { slug: string; name: string; count: number }>();
  for (const p of products) cats.set(p.categorySlug, { slug: p.categorySlug, name: p.category, count: (cats.get(p.categorySlug)?.count ?? 0) + 1 });
  const indexable = !preview && collectionIndexable(quality(row, products.length));
  return {
    contract: CONTRACT_VERSION,
    slug: row.slug,
    name: row.name,
    heading: row.heading || row.name,
    summary: row.summary,
    criteria: row.criteria,
    count: products.length,
    indexable,
    image: imageRef(row.image, row.name) ?? products.find((p) => p.image)?.image ?? null,
    updatedAt: row.updatedAt.toISOString(),
    introHtml: row.introHtml,
    faq: row.faq,
    products: products.map(({ id: _id, ...p }) => p),
    seo: { title: row.seo.title, description: row.seo.description },
    categories: [...cats.values()].sort((a, b) => b.count - a.count),
    related: others.filter((o) => o.row.id !== row.id && o.indexable).slice(0, 8).map((o) => ({ slug: o.row.slug, name: o.row.name })),
    ...(preview ? { preview: true } : {}),
  };
}

/**
 * One collection page: published ones for everybody; any status with a valid preview token (the editor's live preview,
 * collections-core.ts previewToken over "collection:{id}" and SITE_API_KEY).
 */
export async function publicCollection(slug: string, previewToken?: string | null): Promise<SiteCollectionPage | null> {
  const live = await liveCollections();
  if (previewToken) {
    const [row] = await siteDb.select().from(T).where(eq(T.slug, slug));
    if (!row || !previewTokenOk(process.env.SITE_API_KEY ?? "", `collection:${row.id}`, previewToken)) return null;
    return page(row, await ruleProducts(row.rule), live, true);
  }
  const l = live.find((x) => x.row.slug === slug);
  return l ? page(l.row, l.products, live, false) : null;
}

/** "Featured in" on a product page: the indexable collections that show this product. */
export async function collectionsWithProduct(productSlug: string): Promise<SiteCollectionChip[]> {
  return (await liveCollections()).filter((l) => l.indexable && l.products.some((p) => p.slug === productSlug)).map((l) => ({ slug: l.row.slug, name: l.row.name }));
}

/** "Related collections" on a category page: indexable collections with products from it (or its sub-categories). */
export async function collectionsFromCategory(categorySlug: string, subcategorySlugs: string[] = []): Promise<SiteCollectionChip[]> {
  const mine = new Set([categorySlug, ...subcategorySlugs]);
  return (await liveCollections()).filter((l) => l.indexable && l.products.some((p) => mine.has(p.categorySlug))).map((l) => ({ slug: l.row.slug, name: l.row.name }));
}

// ---------- Website › Collections ----------

export async function listCollections() {
  const [rows, live] = await Promise.all([siteDb.select().from(T).orderBy(asc(T.sort), desc(T.updatedAt)), liveCollections().catch(() => [] as Live[])]);
  return rows.map((r) => {
    const l = live.find((x) => x.row.id === r.id);
    return { id: r.id, slug: r.slug, name: r.name, status: r.status, updatedAt: r.updatedAt, products: l?.products.length ?? null, indexable: l?.indexable ?? false };
  });
}

export async function getCollection(id: number) {
  const [row] = await siteDb.select().from(T).where(eq(T.id, id));
  return row ?? null;
}

/** The editor's checks and product list for the rule as it stands (saved or not). */
export async function previewCollection(input: Pick<CollectionInput, "name" | "summary" | "criteria" | "intro" | "faq" | "rule" | "seo">): Promise<{ products: SiteProductSummary[]; checks: SiteCheck[] }> {
  const products = await ruleProducts(input.rule);
  return { products: products.map(({ id: _id, ...p }) => p), checks: collectionChecks(quality({ ...input, seo: input.seo ?? {} }, products.length)) };
}

const summaryOf = (r: Pick<Row, "name" | "slug" | "status">) => `${r.name} (/collections/${r.slug}, ${r.status})`;

/** Saves the content (never the status: see setCollectionStatus). Returns the id. */
export async function saveCollection(input: CollectionInput, id: number | undefined, userId: number): Promise<number> {
  const values = { ...input, slug: slugify(input.slug || input.name), introHtml: renderMarkdown(input.intro), updatedBy: userId, updatedAt: new Date() };
  let saved: Row;
  if (id) {
    const [row] = await siteDb.update(T).set(values).where(eq(T.id, id)).returning();
    if (!row) throw new Error("This collection no longer exists.");
    saved = row;
  } else {
    [saved] = await siteDb.insert(T).values({ ...values, createdBy: userId }).returning();
  }
  forgetLiveCollections();
  await audit(db, { userId, action: id ? "website.collection.update" : "website.collection.create", entity: "site_collection", entityId: saved.id, summary: summaryOf(saved) });
  return saved.id;
}

/** Publish, unpublish (draft) or archive. The caller checks that the user is an admin. */
export async function setCollectionStatus(ids: number[], status: CollectionStatus, userId: number): Promise<Row[]> {
  if (!ids.length) return [];
  const rows = await siteDb
    .update(T)
    .set({ status, updatedBy: userId, updatedAt: new Date(), ...(status === "published" ? { publishedAt: new Date() } : {}) })
    .where(inArray(T.id, ids))
    .returning();
  forgetLiveCollections();
  for (const r of rows) await audit(db, { userId, action: `website.collection.${status === "published" ? "publish" : status === "archived" ? "archive" : "unpublish"}`, entity: "site_collection", entityId: r.id, summary: summaryOf(r) });
  return rows;
}

/** A draft copy under a free "-copy" address. Returns the new id. */
export async function duplicateCollection(id: number, userId: number): Promise<number> {
  const row = await getCollection(id);
  if (!row) throw new Error("This collection no longer exists.");
  const taken = new Set((await siteDb.select({ slug: T.slug }).from(T)).map((r) => r.slug));
  let slug = `${row.slug}-copy`;
  for (let n = 2; taken.has(slug); n++) slug = `${row.slug}-copy-${n}`;
  const { id: _id, createdAt: _c, updatedAt: _u, publishedAt: _p, ...rest } = row;
  const [copy] = await siteDb.insert(T).values({ ...rest, slug, name: `${row.name} (copy)`, status: "draft", createdBy: userId, updatedBy: userId }).returning();
  await audit(db, { userId, action: "website.collection.duplicate", entity: "site_collection", entityId: copy.id, summary: `${summaryOf(copy)} copied from ${row.id}` });
  return copy.id;
}

/** Every tag used on a product, for the editor's tag filter. */
export async function productTags(): Promise<string[]> {
  const rows = await siteDb.execute<{ tag: string }>(sql`select distinct unnest(tags) as tag from site_products order by 1`);
  return rows.rows.map((r) => r.tag).filter(Boolean);
}
