import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { siteDb, siteSchema } from "@/db/site";
import { CodedError } from "@/lib/user-error";
import {
  checkPriceChange,
  decodeCursor,
  encodeCursor,
  imageHostAllowed,
  money2,
  normaliseName,
  productFull,
  productRow,
  seoLengthCheck,
  type AgentLinks,
  type AgentProductDetail,
  type AgentProductSource,
} from "./agent-catalog-core";
import { catalogChange, priceHistory, recordCatalogChanges, type CatalogChange } from "./catalog-audit";
import { listCategories, picturesFromLinks, saveProduct } from "./catalog";
import { renderMarkdown, slugify } from "./markdown";
import { SITE_PUBLIC_URL } from "./openai-feed";
import { revalidateSite } from "./revalidate";
import { modelKey } from "./same-model";
import { specGroups } from "./site-catalog";
import { getStore } from "./store";
import { effectivePrice, EXPORT_PAYMENT_LABEL } from "./store-core";
import type { SiteFaq, SiteImage, SiteSeo, SiteSpecTemplate } from "./types";

/**
 * The website catalogue as the Claude connector's Website tools see it (lib/mcp/website-tools.ts): reads shaped by
 * agent-catalog-core.ts (no procurement link, no cost), and writes that are compare-and-set, audited in the same step
 * (catalog-audit.ts) and followed by a site refresh. No function here deletes a product, publishes one, changes a slug
 * or touches orders, payments or shipping.
 */

const P = siteSchema.siteProducts;
const V = siteSchema.siteProductVariants;
const C = siteSchema.siteCategories;
const PC = alias(siteSchema.siteCategories, "pc");
const B = siteSchema.siteBrands;

/** Who makes a change: the connected person, and the connection and tool it came through. */
export interface Actor {
  userId: number;
  orgId?: number;
  via: { grantId: number; tool: string };
}

export const agentLinks = (portal: string): AgentLinks => ({ site: SITE_PUBLIC_URL, portal: portal.replace(/\/+$/, "") });

const sourceCols = {
  id: P.id,
  slug: P.slug,
  name: P.name,
  mpn: P.mpn,
  status: P.status,
  brand: B.name,
  category: C.name,
  categorySlug: C.slug,
  parentCategory: PC.name,
  priceMode: P.priceMode,
  listPrice: P.listPrice,
  salePrice: P.salePrice,
  saleStartsAt: P.saleStartsAt,
  saleEndsAt: P.saleEndsAt,
  priceLocked: P.priceLocked,
  priceLockedReason: P.priceLockedReason,
  availability: P.availability,
  seo: P.seo,
  updatedAt: P.updatedAt,
};

const sourceQuery = () =>
  siteDb.select(sourceCols).from(P).leftJoin(C, eq(C.id, P.categoryId)).leftJoin(PC, eq(PC.id, C.parentId)).leftJoin(B, eq(B.id, P.brandId));

const asSource = (r: Awaited<ReturnType<ReturnType<typeof sourceQuery>["execute"]>>[number]): AgentProductSource => ({ ...r, seo: (r.seo ?? {}) as SiteSeo });

/** The price a buyer pays now, in SQL: store-core.ts effectivePrice. */
const ON_SALE = sql`(${P.salePrice} > 0 and ${P.salePrice} < ${P.listPrice} and (${P.saleStartsAt} is null or ${P.saleStartsAt} <= now()) and (${P.saleEndsAt} is null or ${P.saleEndsAt} > now()))`;
const SHOWN = sql`(${P.priceMode} = 'public' and ${P.listPrice} > 0)`;
const SEO_TITLE = sql`coalesce(btrim(${P.seo}->>'title'), '') <> ''`;
const SEO_META = sql`coalesce(btrim(${P.seo}->>'description'), '') <> ''`;
/** updated_at to the millisecond: Postgres keeps microseconds, JavaScript dates and the agent's copy only milliseconds. */
const UPDATED_MS = sql`date_trunc('milliseconds', ${P.updatedAt})`;

// ---------- reads ----------

export async function catalogueSummary() {
  const count = sql<number>`count(*)::int`;
  const [[t], byStatus, byCategory, byBrand] = await Promise.all([
    siteDb
      .select({
        total: count,
        priceShown: sql<number>`count(*) filter (where ${SHOWN})::int`,
        publicNoPrice: sql<number>`count(*) filter (where ${P.priceMode} = 'public' and not coalesce(${P.listPrice} > 0, false))::int`,
        onRequest: sql<number>`count(*) filter (where ${P.priceMode} = 'on_request')::int`,
        hidden: sql<number>`count(*) filter (where ${P.priceMode} = 'hidden')::int`,
        seoTitle: sql<number>`count(*) filter (where ${SEO_TITLE})::int`,
        seoMeta: sql<number>`count(*) filter (where ${SEO_META})::int`,
        seoBoth: sql<number>`count(*) filter (where ${SEO_TITLE} and ${SEO_META})::int`,
        locked: sql<number>`count(*) filter (where ${P.priceLocked})::int`,
        onSale: sql<number>`count(*) filter (where ${ON_SALE})::int`,
        noCategory: sql<number>`count(*) filter (where ${P.categoryId} is null)::int`,
        lastUpdated: sql<Date | null>`max(${P.updatedAt})`,
      })
      .from(P),
    siteDb.select({ status: P.status, n: count }).from(P).groupBy(P.status),
    siteDb
      .select({ id: C.id, name: C.name, slug: C.slug, parent: PC.name, n: count, published: sql<number>`count(*) filter (where ${P.status} = 'published')::int` })
      .from(P)
      .innerJoin(C, eq(C.id, P.categoryId))
      .leftJoin(PC, eq(PC.id, C.parentId))
      .groupBy(C.id, C.name, C.slug, PC.name)
      .orderBy(desc(count)),
    siteDb
      .select({ id: B.id, name: B.name, slug: B.slug, n: count, published: sql<number>`count(*) filter (where ${P.status} = 'published')::int` })
      .from(P)
      .innerJoin(B, eq(B.id, P.brandId))
      .groupBy(B.id, B.name, B.slug)
      .orderBy(desc(count)),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s.n])) as Record<string, number>;
  return {
    total: t.total,
    byStatus: { published: status.published ?? 0, draft: status.draft ?? 0, archived: status.archived ?? 0 },
    prices: { shown: t.priceShown, sellOnlineButNoPrice: t.publicNoPrice, onRequest: t.onRequest, hidden: t.hidden, locked: t.locked, onSale: t.onSale },
    seo: { titleFilled: t.seoTitle, metaDescriptionFilled: t.seoMeta, both: t.seoBoth, neither: t.total - t.seoTitle - t.seoMeta + t.seoBoth },
    withoutCategory: t.noCategory,
    lastUpdatedAt: t.lastUpdated ? new Date(t.lastUpdated).toISOString() : null,
    byCategory: byCategory.map((c) => ({ categoryId: c.id, name: c.parent ? `${c.parent} › ${c.name}` : c.name, slug: c.slug, products: c.n, published: c.published })),
    byBrand: byBrand.map((b) => ({ brandId: b.id, name: b.name, slug: b.slug, products: b.n, published: b.published })),
  };
}

export interface AgentListFilter {
  query?: string;
  category?: string | number;
  brand?: string | number;
  status?: "published" | "unpublished" | "draft" | "archived" | "any";
  hasPrice?: boolean;
  priceLocked?: boolean;
  updatedSince?: Date;
  limit: number;
  cursor?: string;
}

async function categoryIds(ref: string | number): Promise<number[]> {
  const rows = await siteDb.select({ id: C.id, slug: C.slug, name: C.name, parentId: C.parentId }).from(C);
  const s = String(ref).trim().toLowerCase();
  const hit = rows.find((c) => String(c.id) === s || c.slug === s || c.name.toLowerCase() === s);
  if (!hit) throw new CodedError("NOT_FOUND", `There is no category "${ref}". Use website_categories for the ids and slugs.`);
  return [hit.id, ...rows.filter((c) => c.parentId === hit.id).map((c) => c.id)];
}

async function brandRow(ref: string | number) {
  const rows = await siteDb.select({ id: B.id, slug: B.slug, name: B.name, website: B.website }).from(B);
  const s = String(ref).trim().toLowerCase();
  return rows.find((b) => String(b.id) === s || b.slug === s || b.name.toLowerCase() === s) ?? null;
}

export async function listForAgent(f: AgentListFilter, links: AgentLinks) {
  const words = (f.query ?? "").toLowerCase().replace(/[%_\\]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
  const hay = sql`lower(concat_ws(' ', ${P.name}, ${P.mpn}, ${P.series}))`;
  let brandId: number | undefined;
  if (f.brand !== undefined && f.brand !== "") {
    const b = await brandRow(f.brand);
    if (!b) throw new CodedError("NOT_FOUND", `There is no brand "${f.brand}". website_catalogue_summary lists the brands.`);
    brandId = b.id;
  }
  const cats = f.category !== undefined && f.category !== "" ? await categoryIds(f.category) : null;
  const where = and(
    ...words.map((w) => sql`${hay} like ${"%" + w + "%"}`),
    cats ? inArray(P.categoryId, cats) : undefined,
    brandId ? eq(P.brandId, brandId) : undefined,
    f.status === "unpublished" ? ne(P.status, "published") : f.status && f.status !== "any" ? eq(P.status, f.status) : undefined,
    f.hasPrice === true ? SHOWN : f.hasPrice === false ? sql`not ${SHOWN}` : undefined,
    f.priceLocked !== undefined ? eq(P.priceLocked, f.priceLocked) : undefined,
    f.updatedSince ? gte(P.updatedAt, f.updatedSince) : undefined,
  );
  const after = f.cursor ? decodeCursor(f.cursor) : null;
  if (f.cursor && !after) throw new CodedError("INVALID_INPUT", "That cursor is not valid: pass next_cursor from the previous page unchanged.");
  const [[{ total }], rows] = await Promise.all([
    siteDb.select({ total: sql<number>`count(*)::int` }).from(P).where(where),
    sourceQuery()
      .where(and(where, after ? sql`(${UPDATED_MS}, ${P.id}) < (${after.updatedAt.toISOString()}::timestamptz, ${after.id})` : undefined))
      .orderBy(desc(UPDATED_MS), desc(P.id))
      .limit(f.limit + 1),
  ]);
  const page = rows.slice(0, f.limit);
  const last = page[page.length - 1];
  return {
    total,
    products: page.map((r) => productRow(asSource(r), links)),
    nextCursor: rows.length > f.limit && last ? encodeCursor(last.updatedAt, last.id) : null,
  };
}

/** A product by id, or by part number (sku = mpn). */
export async function resolveProduct(ref: { productId?: number; sku?: string }): Promise<number> {
  if (ref.productId) return ref.productId;
  const sku = ref.sku?.trim().toLowerCase();
  if (!sku) throw new CodedError("INVALID_INPUT", "Give product_id or sku (the part number).");
  const rows = await siteDb.select({ id: P.id, name: P.name }).from(P).where(sql`lower(${P.mpn}) = ${sku}`).limit(5);
  if (!rows.length) throw new CodedError("NOT_FOUND", `No website product has the part number ${ref.sku}.`);
  if (rows.length > 1) throw new CodedError("INVALID_INPUT", `${rows.length} products share the part number ${ref.sku}; use product_id.`, { productIds: rows.map((r) => r.id) });
  return rows[0].id;
}

async function source(id: number): Promise<AgentProductSource> {
  const [r] = await sourceQuery().where(eq(P.id, id));
  if (!r) throw new CodedError("NOT_FOUND", `There is no website product ${id}.`);
  return asSource(r);
}

async function detail(id: number): Promise<AgentProductDetail> {
  const [r] = await siteDb
    .select({
      categoryId: P.categoryId,
      name: P.name,
      series: P.series,
      summary: P.summary,
      summaryHtml: P.summaryHtml,
      highlights: P.highlights,
      specs: P.specs,
      pros: P.pros,
      cons: P.cons,
      faq: P.faq,
      images: P.images,
      tags: P.tags,
      gtin: P.gtin,
      relatedIds: P.relatedIds,
      uaeAvailable: P.uaeAvailable,
      uaeNotes: P.uaeNotes,
      sourceUrl: P.sourceUrl,
      specsCheckedAt: P.specsCheckedAt,
      template: C.specTemplate,
      brandWarrantyNote: B.uaeWarrantyNote,
    })
    .from(P)
    .leftJoin(C, eq(C.id, P.categoryId))
    .leftJoin(B, eq(B.id, P.brandId))
    .where(eq(P.id, id));
  if (!r) throw new CodedError("NOT_FOUND", `There is no website product ${id}.`);
  const [variants, twins, related, store] = await Promise.all([
    // the variant's procurement link (portalProductId) is deliberately not selected
    siteDb.select({ id: V.id, label: V.label, mpn: V.mpn, specs: V.specs, listPrice: V.listPrice }).from(V).where(eq(V.productId, id)).orderBy(asc(V.sort), asc(V.id)),
    r.categoryId ? siteDb.select({ id: P.id, slug: P.slug, name: P.name }).from(P).where(and(eq(P.categoryId, r.categoryId), eq(P.status, "published"))).orderBy(asc(P.id)) : [],
    r.relatedIds.length
      ? siteDb.select({ id: P.id, name: P.name, slug: P.slug, categorySlug: C.slug, status: P.status }).from(P).leftJoin(C, eq(C.id, P.categoryId)).where(inArray(P.id, r.relatedIds))
      : [],
    getStore(),
  ]);
  // as the product page: among published products of the same model, the oldest page is the canonical one
  const key = modelKey(r.categoryId, r.name);
  const first = twins.find((t) => t.id !== id && modelKey(r.categoryId, t.name) === key);
  const specs = (r.specs ?? {}) as Record<string, string>;
  return {
    series: r.series,
    summary: r.summary,
    summaryHtml: r.summaryHtml,
    highlights: r.highlights,
    specs,
    specGroups: specGroups(specs, (r.template as SiteSpecTemplate | null) ?? null),
    pros: r.pros,
    cons: r.cons,
    faq: r.faq,
    images: r.images,
    tags: r.tags,
    gtin: r.gtin,
    relatedIds: r.relatedIds,
    uaeAvailable: r.uaeAvailable,
    uaeNotes: r.uaeNotes,
    brandWarrantyNote: r.brandWarrantyNote ?? "",
    sourceUrl: r.sourceUrl,
    specsCheckedAt: r.specsCheckedAt,
    variants: variants.map((v) => ({ ...v, specs: (v.specs ?? {}) as Record<string, string> })),
    canonicalSlug: first && first.id < id ? first.slug : null,
    related: r.relatedIds.flatMap((rid) => related.find((x) => x.id === rid) ?? []),
    international: {
      allowed: true,
      policy: `Buyers outside the UAE send an international order request from the cart for products with a shown price: no online payment, prices without the 5% UAE VAT, shipping confirmed by the export team; ${EXPORT_PAYMENT_LABEL.toLowerCase()}.${store.abroadWhatsApp ? " A WhatsApp link is offered too." : ""}`,
    },
  };
}

export async function productForAgent(id: number, links: AgentLinks) {
  const [s, d] = await Promise.all([source(id), detail(id)]);
  return productFull(s, d, links);
}

export async function categoryTree() {
  const [counts, rows] = await Promise.all([
    listCategories(),
    siteDb.select({ id: C.id, slug: C.slug, name: C.name, parentId: C.parentId, status: C.status, description: C.description, seo: C.seo, intro: C.intro, faq: C.faq, sort: C.sort }).from(C).orderBy(asc(C.sort), asc(C.name)),
  ]);
  const node = (c: (typeof rows)[number]) => {
    const n = counts.find((x) => x.id === c.id);
    return {
      categoryId: c.id,
      slug: c.slug,
      name: c.name,
      status: c.status,
      url: `${SITE_PUBLIC_URL}/products/${c.slug}`,
      products: n?.products ?? 0,
      publishedProducts: n?.live ?? 0,
      description: c.description,
      seoTitle: c.seo.title ?? "",
      metaDescription: c.seo.description ?? "",
      hasBuyingGuide: Boolean(c.intro.trim()),
      faqs: c.faq.length,
    };
  };
  return {
    categories: rows.filter((c) => !c.parentId || !rows.some((p) => p.id === c.parentId)).map((c) => ({ ...node(c), subcategories: rows.filter((s) => s.parentId === c.id).map(node) })),
    note: "A parent category's counts include its subcategories' products.",
  };
}

export { priceHistory };

// ---------- writes ----------

/** Refreshes the storefront (page, JSON-LD, feeds, sitemap) when the product is live; drafts need nothing. */
async function refresh(status: string): Promise<boolean | "not needed (not published)"> {
  return status === "published" ? revalidateSite(["catalog"]) : "not needed (not published)";
}

interface PriceRequest {
  productId: number;
  variantId?: number;
  expected: number | null;
  next: number;
  allowLarge: boolean;
  reason: string;
  sources: string[];
  action: string;
  rollbackOf?: number;
}

/** website_update_price and website_rollback_price: guards, one compare-and-set, the audit row, the site refresh. */
async function applyPrice(req: PriceRequest, actor: Actor, links: AgentLinks) {
  const state = async () => {
    const [p] = await siteDb.select({ status: P.status, listPrice: P.listPrice, salePrice: P.salePrice, saleStartsAt: P.saleStartsAt, saleEndsAt: P.saleEndsAt, priceLocked: P.priceLocked }).from(P).where(eq(P.id, req.productId));
    if (!p) throw new CodedError("NOT_FOUND", `There is no website product ${req.productId}.`);
    let current = p.listPrice;
    if (req.variantId) {
      const [v] = await siteDb.select({ listPrice: V.listPrice }).from(V).where(and(eq(V.id, req.variantId), eq(V.productId, req.productId)));
      if (!v) throw new CodedError("NOT_FOUND", `Product ${req.productId} has no variant ${req.variantId}.`);
      current = v.listPrice;
    }
    return { p, current: money2(current) };
  };
  const guard = (s: Awaited<ReturnType<typeof state>>) =>
    checkPriceChange({ current: s.current, expected: req.expected, next: req.next, locked: s.p.priceLocked, promoActive: effectivePrice(s.p).onSale, allowLarge: req.allowLarge });

  const before = await state();
  const check = guard(before);
  if (!check.ok) throw new CodedError(check.code, check.message, check.details);
  if (check.unchanged) {
    return { unchanged: true, oldPriceAedInclVat: before.current, newPriceAedInclVat: before.current, changePct: 0, auditLogId: null, siteRefreshed: "not needed (no change)", product: await productForAgent(req.productId, links) };
  }
  const next = money2(req.next)!;
  const expected = req.expected === null ? null : money2(req.expected);
  const now = new Date();
  const ids = await siteDb.transaction(async (tx) => {
    // the same guards once more, inside the update: a lock, a sale or another change that landed meanwhile wins
    const productFree = and(eq(P.id, req.productId), eq(P.priceLocked, false), sql`not coalesce(${ON_SALE}, false)`);
    let hit: { id: number }[];
    if (req.variantId) {
      const [ok] = await tx.update(P).set({ updatedAt: now }).where(productFree).returning({ id: P.id });
      hit = ok
        ? await tx
            .update(V)
            .set({ listPrice: next })
            .where(and(eq(V.id, req.variantId), eq(V.productId, req.productId), expected === null ? isNull(V.listPrice) : eq(V.listPrice, expected)))
            .returning({ id: V.id })
        : [];
    } else {
      hit = await tx
        .update(P)
        .set({ listPrice: next, updatedAt: now })
        .where(and(productFree, expected === null ? isNull(P.listPrice) : eq(P.listPrice, expected)))
        .returning({ id: P.id });
    }
    if (!hit.length) {
      const again = guard(await state());
      if (!again.ok) throw new CodedError(again.code, again.message, again.details);
      throw new CodedError("CONFLICT", "The price changed while this call ran. Read the product again.", {});
    }
    const change: CatalogChange = { productId: req.productId, variantId: req.variantId ?? null, field: "list_price", old: before.current, value: next };
    return recordCatalogChanges({ userId: actor.userId, orgId: actor.orgId, action: req.action, reason: req.reason, sources: req.sources, via: actor.via, largeChange: check.large, rollbackOf: req.rollbackOf }, [change]);
  });
  return {
    unchanged: false,
    oldPriceAedInclVat: before.current,
    newPriceAedInclVat: next,
    changePct: check.changePct,
    largeChange: check.large,
    auditLogId: ids[0],
    siteRefreshed: req.variantId ? "not needed (variant prices are not shown on the site)" : await refresh(before.p.status),
    product: await productForAgent(req.productId, links),
  };
}

export function updatePrice(
  a: { productId: number; variantId?: number; expected: number | null; next: number; allowLarge: boolean; reason: string; sources: string[] },
  actor: Actor,
  links: AgentLinks,
) {
  return applyPrice({ ...a, action: "claude.website_update_price" }, actor, links);
}

export async function rollbackPrice(a: { productId: number; auditLogId: number; allowLarge: boolean; reason: string }, actor: Actor, links: AgentLinks) {
  const ch = await catalogChange(a.auditLogId);
  if (!ch || ch.productId !== a.productId) throw new CodedError("NOT_FOUND", `Audit entry ${a.auditLogId} is not a change of website product ${a.productId}. Use website_price_history for the ids.`);
  if (ch.field !== "list_price") throw new CodedError("INVALID_INPUT", `Audit entry ${a.auditLogId} changed ${ch.field}, not the price; only list_price changes can be rolled back here.`);
  const target = ch.old === null || ch.old === undefined ? null : Number(ch.old);
  if (target === null || !(target > 0)) throw new CodedError("INVALID_PRICE", "Before that change the product had no price; clearing a price is not something this tool does. Ask a person to set it to Price on request in Website › Products.");
  const later = (await priceHistory(a.productId)).filter((h) => h.field === "list_price" && (h.variantId ?? null) === (ch.variantId ?? null) && h.auditLogId > ch.auditLogId);
  const state = await siteDb.select({ listPrice: P.listPrice }).from(P).where(eq(P.id, a.productId));
  let current = state[0]?.listPrice ?? null;
  if (ch.variantId) {
    const [v] = await siteDb.select({ listPrice: V.listPrice }).from(V).where(eq(V.id, ch.variantId));
    current = v?.listPrice ?? null;
  }
  const r = await applyPrice(
    { productId: a.productId, variantId: ch.variantId ?? undefined, expected: current === null ? null : Number(current), next: target, allowLarge: a.allowLarge, reason: a.reason, sources: [], action: "claude.website_rollback_price", rollbackOf: a.auditLogId },
    actor,
    links,
  );
  return {
    rolledBack: a.auditLogId,
    ...r,
    warning: later.length ? `${later.length} later price change(s) were made after entry ${a.auditLogId} (ids ${later.map((l) => l.auditLogId).join(", ")}); this sets the price back to AED ${target.toFixed(2)} regardless.` : undefined,
  };
}

export async function setPriceLock(a: { productId: number; locked: boolean; reason: string }, actor: Actor, links: AgentLinks) {
  const [p] = await siteDb.select({ locked: P.priceLocked }).from(P).where(eq(P.id, a.productId));
  if (!p) throw new CodedError("NOT_FOUND", `There is no website product ${a.productId}.`);
  if (p.locked === a.locked) return { unchanged: true, priceLocked: a.locked, auditLogId: null, product: await productForAgent(a.productId, links) };
  const ids = await siteDb.transaction(async (tx) => {
    await tx
      .update(P)
      .set({ priceLocked: a.locked, priceLockedReason: a.locked ? a.reason : "", priceLockedAt: a.locked ? new Date() : null, priceLockedBy: a.locked ? actor.userId : null })
      .where(eq(P.id, a.productId));
    return recordCatalogChanges({ userId: actor.userId, orgId: actor.orgId, action: "claude.website_set_price_lock", reason: a.reason, via: actor.via }, [{ productId: a.productId, field: "price_locked", old: p.locked, value: a.locked }]);
  });
  // the lock is not shown on the site: nothing to refresh
  return { unchanged: false, priceLocked: a.locked, auditLogId: ids[0], product: await productForAgent(a.productId, links) };
}

export interface SeoPatch {
  seoTitle?: string;
  metaDescription?: string;
  h1?: string;
  description?: string;
  features?: string[];
  specifications?: Record<string, string>;
  faqs?: SiteFaq[];
  imageAltTexts?: Record<string, string>;
  tags?: string[];
  relatedProductIds?: number[];
}

const specKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function updateSeo(a: { productId: number; expectedUpdatedAt: Date; patch: SeoPatch; reason: string; sources: string[] }, actor: Actor, links: AgentLinks) {
  const [row] = await siteDb
    .select({ status: P.status, seo: P.seo, summary: P.summary, highlights: P.highlights, specs: P.specs, faq: P.faq, images: P.images, tags: P.tags, relatedIds: P.relatedIds, updatedMs: sql<string>`to_char(${UPDATED_MS} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')` })
    .from(P)
    .where(eq(P.id, a.productId));
  if (!row) throw new CodedError("NOT_FOUND", `There is no website product ${a.productId}.`);
  const x = a.patch;
  const { warnings, errors } = seoLengthCheck({ title: x.seoTitle, meta: x.metaDescription, h1: x.h1 });
  if (errors.length) throw new CodedError("INVALID_INPUT", errors.join(" "), { limits: { seoTitle: 70, metaDescription: 170, h1: 160 } });

  const seo: SiteSeo = { ...(row.seo ?? {}) };
  const set: Partial<typeof P.$inferInsert> = {};
  const changes: CatalogChange[] = [];
  const note = (field: string, old: unknown, value: unknown) => {
    if (!same(old, value)) changes.push({ productId: a.productId, field, old, value });
  };
  if (x.seoTitle !== undefined) {
    note("seo_title", row.seo.title ?? "", x.seoTitle);
    seo.title = x.seoTitle || undefined;
  }
  if (x.metaDescription !== undefined) {
    note("meta_description", row.seo.description ?? "", x.metaDescription);
    seo.description = x.metaDescription || undefined;
  }
  if (x.h1 !== undefined) {
    note("h1", row.seo.h1 ?? "", x.h1);
    seo.h1 = x.h1 || undefined;
  }
  if (!same(seo, row.seo)) set.seo = seo;
  if (x.description !== undefined) {
    note("description", row.summary, x.description);
    set.summary = x.description;
    // Markdown, rendered and sanitised once here (markdown.ts): raw HTML and scripts never reach the site
    set.summaryHtml = renderMarkdown(x.description);
  }
  if (x.features !== undefined) {
    note("features", row.highlights, x.features);
    set.highlights = x.features;
  }
  if (x.specifications !== undefined) {
    const specs = { ...(row.specs as Record<string, string>) };
    for (const [k, v] of Object.entries(x.specifications)) {
      const key = specKey(k);
      if (!key) continue;
      if (v.trim()) specs[key] = v.trim();
      else delete specs[key];
    }
    note("specifications", row.specs, specs);
    set.specs = specs;
  }
  if (x.faqs !== undefined) {
    note("faqs", row.faq, x.faqs);
    set.faq = x.faqs;
  }
  if (x.imageAltTexts !== undefined) {
    const images: SiteImage[] = row.images.map((i) => ({ ...i }));
    for (const [id, alt] of Object.entries(x.imageAltTexts)) {
      const img = images.find((i) => String(i.fileId) === id);
      if (!img) throw new CodedError("INVALID_INPUT", `Product ${a.productId} has no image ${id}; image ids are in website_product_get.`, { imageIds: images.map((i) => i.fileId) });
      img.alt = alt;
    }
    note("image_alt_texts", row.images.map((i) => ({ imageId: i.fileId, alt: i.alt })), images.map((i) => ({ imageId: i.fileId, alt: i.alt })));
    set.images = images;
  }
  if (x.tags !== undefined) {
    const tags = [...new Set(x.tags.map((t) => t.trim()).filter(Boolean))];
    note("tags", row.tags, tags);
    set.tags = tags;
  }
  if (x.relatedProductIds !== undefined) {
    const ids = [...new Set(x.relatedProductIds)].filter((i) => i !== a.productId);
    const found = ids.length ? await siteDb.select({ id: P.id }).from(P).where(inArray(P.id, ids)) : [];
    const missing = ids.filter((i) => !found.some((f) => f.id === i));
    if (missing.length) throw new CodedError("INVALID_INPUT", `No website product ${missing.join(", ")}.`, { missing });
    note("related_product_ids", row.relatedIds, ids);
    set.relatedIds = ids;
  }
  if (!changes.length) return { unchanged: true, changes: [], warnings, auditLogIds: [], siteRefreshed: "not needed (no change)", product: await productForAgent(a.productId, links) };

  const expected = a.expectedUpdatedAt.toISOString();
  const ids = await siteDb.transaction(async (tx) => {
    const hit = await tx
      .update(P)
      .set({ ...set, updatedAt: new Date() })
      .where(and(eq(P.id, a.productId), sql`${UPDATED_MS} = ${expected}::timestamptz`))
      .returning({ id: P.id });
    if (!hit.length) throw new CodedError("CONFLICT", `The product changed since you read it (updated_at is now ${row.updatedMs}, you gave ${expected}). Read it again with website_product_get and redo the change.`, { currentUpdatedAt: row.updatedMs });
    return recordCatalogChanges({ userId: actor.userId, orgId: actor.orgId, action: "claude.website_update_seo", reason: a.reason, sources: a.sources, via: actor.via }, changes);
  });
  return {
    unchanged: false,
    changes: changes.map((c, i) => ({ field: c.field, old: c.old, new: c.value, auditLogId: ids[i] })),
    warnings,
    auditLogIds: ids,
    siteRefreshed: await refresh(row.status),
    product: await productForAgent(a.productId, links),
  };
}

export interface DraftInput {
  name: string;
  brand: string | number;
  mpn: string;
  category: string | number;
  subcategory?: string | number;
  specifications: Record<string, string>;
  description: string;
  features: string[];
  priceAedInclVat?: number;
  seoTitle?: string;
  metaDescription?: string;
  tags: string[];
  imageUrls: string[];
  sourceUrls: string[];
  reason: string;
}

export async function createDraftProduct(a: DraftInput, actor: Actor, links: AgentLinks) {
  const brand = await brandRow(a.brand);
  if (!brand) {
    const all = await siteDb.select({ name: B.name }).from(B).orderBy(asc(B.name)).limit(60);
    throw new CodedError("INVALID_INPUT", `There is no brand "${a.brand}" in the catalogue; a person adds brands in Website › Brands.`, { brands: all.map((b) => b.name) });
  }
  const cats = await siteDb.select({ id: C.id, slug: C.slug, name: C.name, parentId: C.parentId }).from(C);
  const pick = (ref: string | number) => {
    const s = String(ref).trim().toLowerCase();
    return cats.find((c) => String(c.id) === s || c.slug === s || c.name.toLowerCase() === s);
  };
  const category = pick(a.category);
  if (!category) throw new CodedError("INVALID_INPUT", `There is no category "${a.category}". Use website_categories.`, { categories: cats.filter((c) => !c.parentId).map((c) => c.slug) });
  let categoryId = category.id;
  if (a.subcategory !== undefined && a.subcategory !== "") {
    const sub = pick(a.subcategory);
    if (!sub || sub.parentId !== category.id) throw new CodedError("INVALID_INPUT", `"${a.subcategory}" is not a subcategory of ${category.name}.`, { subcategories: cats.filter((c) => c.parentId === category.id).map((c) => c.slug) });
    categoryId = sub.id;
  }
  const { warnings, errors } = seoLengthCheck({ title: a.seoTitle, meta: a.metaDescription });
  if (errors.length) throw new CodedError("INVALID_INPUT", errors.join(" "));
  if (a.priceAedInclVat !== undefined && !checkPriceChange({ current: null, expected: null, next: a.priceAedInclVat, locked: false, promoActive: false, allowLarge: true }).ok) {
    throw new CodedError("INVALID_PRICE", "The price must be a number above 0 with at most two decimals (AED including VAT).");
  }

  // duplicates: the same part number (any brand), the generated web address, or the same name for this brand
  const mpn = a.mpn.trim();
  const slugBase = slugify(`${a.name.split(",")[0]} ${mpn}`);
  const dupes = await siteDb
    .select({ id: P.id, name: P.name, mpn: P.mpn, slug: P.slug, brandId: P.brandId })
    .from(P)
    .where(or(mpn ? sql`lower(${P.mpn}) = ${mpn.toLowerCase()}` : undefined, eq(P.slug, slugBase), eq(P.brandId, brand.id)) as SQL);
  const key = normaliseName(a.name);
  const dup = dupes.filter((d) => (mpn && d.mpn.toLowerCase() === mpn.toLowerCase()) || d.slug === slugBase || (d.brandId === brand.id && normaliseName(d.name) === key));
  if (dup.length) {
    throw new CodedError("DUPLICATE", `This product is already in the catalogue: ${dup.map((d) => `${d.id} "${d.name}"${d.mpn ? ` (${d.mpn})` : ""}`).join("; ")}. Update it instead (website_update_seo / website_update_price).`, { existingProductIds: dup.map((d) => d.id) });
  }
  const badImages = a.imageUrls.filter((u) => !brand.website || !imageHostAllowed(u, brand.website));
  if (badImages.length) {
    throw new CodedError("IMAGE_SOURCE_NOT_ALLOWED", brand.website ? `Pictures may only come from ${brand.name}'s own website (${new URL(brand.website).hostname} over https).` : `${brand.name} has no website in Website › Brands, so no picture links are allowed for it.`, { rejected: badImages });
  }

  const { images, problems } = a.imageUrls.length ? await picturesFromLinks(a.imageUrls, a.name.slice(0, 300), actor.userId) : { images: [], problems: [] };
  const specs = Object.fromEntries(Object.entries(a.specifications).flatMap(([k, v]) => (specKey(k) && v.trim() ? [[specKey(k), v.trim()]] : [])));
  const sourceUrl = a.sourceUrls.find((u) => /^https?:\/\//.test(u)) ?? "";
  const price = a.priceAedInclVat !== undefined ? money2(a.priceAedInclVat) : null;
  // always a draft: a person reviews and publishes it in Website › Products
  const id = await saveProduct(
    {
      slug: slugBase,
      name: a.name,
      series: "",
      mpn,
      categoryId,
      brandId: brand.id,
      summary: a.description,
      highlights: a.features,
      specs,
      images,
      uaeAvailable: true,
      uaeNotes: {},
      sourceUrl,
      specsChecked: false,
      pros: [],
      cons: [],
      faq: [],
      seo: { title: a.seoTitle || undefined, description: a.metaDescription || undefined },
      portalProductId: null,
      status: "draft",
      links: [],
      priceMode: price ? "public" : "on_request",
      listPrice: price,
    },
    actor.userId,
  ).catch((e: { code?: string }) => {
    if (e.code === "23505") throw new CodedError("DUPLICATE", `Another product already uses the web address ${slugBase}.`);
    throw e;
  });
  await siteDb.update(P).set({ tags: [...new Set(a.tags.map((t) => t.trim()).filter(Boolean))] }).where(eq(P.id, id));
  let auditLogIds: number[];
  try {
    auditLogIds = await recordCatalogChanges({ userId: actor.userId, orgId: actor.orgId, action: "claude.website_create_draft_product", reason: a.reason, sources: a.sourceUrls, via: actor.via }, [
      { productId: id, field: "created", old: null, value: { name: a.name, mpn, status: "draft" } },
      ...(price ? [{ productId: id, field: "list_price", old: null, value: price }] : []),
    ]);
  } catch (e) {
    // no change without its audit row: the draft made a moment ago goes again
    await siteDb.delete(P).where(and(eq(P.id, id), eq(P.status, "draft")));
    throw e;
  }
  return {
    created: true,
    productId: id,
    status: "draft",
    auditLogIds,
    warnings: [...warnings, ...problems.map((p) => `Picture not added: ${p}`)],
    nextStep: "A person reviews the draft and publishes it in Website › Products; this tool cannot publish.",
    product: await productForAgent(id, links),
  };
}
