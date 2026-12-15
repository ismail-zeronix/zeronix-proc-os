import "server-only";
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import {
  CONTRACT_VERSION,
  SITE_ICONS,
  type SiteBadge,
  type SiteBrandPage,
  type SiteCategoriesResponse,
  type SiteCategoryPage,
  type SiteCompareResponse,
  type SiteIcon,
  type SiteImageRef,
  type SiteIndustriesResponse,
  type SiteIndustryPage,
  type SitePostLink,
  type SiteProductPage,
  type SiteProductsResponse,
  type SiteProductSummary,
  type SiteSpecGroup,
} from "./contract";
import { postPath } from "./post-parse";
import { modelKey, rankRelated, twinNote } from "./same-model";
import { getStore } from "./store";
import { deliveryZones, effectivePrice, highestDeliveryFee } from "./store-core";
import { ruleHasFilter } from "./collections-core";
import type { SiteCollectionRule, SiteImage, SiteSpecTemplate } from "./types";

/**
 * Catalog data for the public site (/api/site/*). Only published rows of published parents leave here, and only the
 * fields in the contract: no part costs, no internal notes, no portal product links.
 */

const P = siteSchema.siteProducts;
const C = siteSchema.siteCategories;
const B = siteSchema.siteBrands;
const I = siteSchema.siteIndustries;

const SP = siteSchema.sitePosts;

/** Published posts whose picks include any of these products, newest first: the "buying guides" links on product and category pages. */
export async function guidesPicking(productIds: number[], limit = 6): Promise<SitePostLink[]> {
  if (!productIds.length) return [];
  const ids = sql.join(productIds.map((i) => sql`${i}`), sql`, `);
  const rows = await siteDb
    .select({ slug: SP.slug, type: SP.type, title: SP.title })
    .from(SP)
    .where(and(eq(SP.status, "published"), sql`exists (select 1 from jsonb_array_elements(${SP.products}) e where (e->>'productId')::int in (${ids}))`))
    .orderBy(desc(SP.publishedAt))
    .limit(limit);
  return rows.map((r) => ({ path: postPath(r.type, r.slug), title: r.title }));
}

const icon = (v: string): SiteIcon | "" => ((SITE_ICONS as readonly string[]).includes(v) ? (v as SiteIcon) : "");
export const imageRef = (img: SiteImage | null | undefined, fallbackAlt = ""): SiteImageRef | null => (img?.fileId ? { src: `/media/${img.fileId}`, alt: img.alt || fallbackAlt } : null);

/** Template fields in order, then any extra spec keys the template does not name. */
export function specGroups(specs: Record<string, string>, template: SiteSpecTemplate | null): SiteSpecGroup[] {
  const used = new Set<string>();
  const groups: SiteSpecGroup[] = (template?.groups ?? [])
    .map((g) => ({
      label: g.label,
      rows: g.fields.filter((f) => specs[f.key]).map((f) => (used.add(f.key), { key: f.key, label: f.label, value: specs[f.key] })),
    }))
    .filter((g) => g.rows.length);
  const extra = Object.entries(specs).filter(([k]) => !used.has(k));
  if (extra.length) groups.push({ label: "More", rows: extra.map(([k, v]) => ({ key: k, label: k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), value: v })) });
  return groups;
}

const summaryCols = {
  id: P.id,
  slug: P.slug,
  name: P.name,
  images: P.images,
  specs: P.specs,
  highlights: P.highlights,
  priceMode: P.priceMode,
  listPrice: P.listPrice,
  salePrice: P.salePrice,
  saleStartsAt: P.saleStartsAt,
  saleEndsAt: P.saleEndsAt,
  currency: P.currency,
  mpn: P.mpn,
  availability: P.availability,
  brand: B.name,
  brandSlug: B.slug,
  category: C.name,
  categorySlug: C.slug,
  template: C.specTemplate,
  // the badges still running, in the badge list's order (Website › Settings › Badges)
  badgeList: sql<SiteBadge[]>`coalesce((select json_agg(json_build_object('label', b.label, 'color', b.color) order by b.sort, b.id) from jsonb_to_recordset(${P.badges}) as x(id int, until timestamptz) join site_badges b on b.id = x.id where x.until is null or x.until > now()), '[]'::json)`,
  // approved buyer reviews: "4.5|12", or null with none
  ratingText: sql<string | null>`(select round(avg(r.rating)::numeric, 1)::text || '|' || count(*) from site_reviews r where r.product_id = ${P.id} and r.status = 'approved' having count(*) > 0)`,
};

type ColData<X> = X extends SQL<infer T> ? T : X extends { _: { data: infer D } } ? D : never;
type SummaryRow = { [K in keyof typeof summaryCols]: ColData<(typeof summaryCols)[K]> | null };

function toSummary(r: SummaryRow): SiteProductSummary {
  const specs = (r.specs ?? {}) as Record<string, string>;
  const keys = (r.template as SiteSpecTemplate | null)?.groups.flatMap((g) => g.fields.map((f) => f.key)) ?? [];
  const keySpecs = [...keys, ...Object.keys(specs)].filter((k, i, a) => a.indexOf(k) === i && specs[k]).slice(0, 3).map((k) => specs[k]);
  const images = (r.images ?? []) as SiteImage[];
  // a running sale is the price shown everywhere, with the list price struck through (store-core.ts effectivePrice)
  const eff = effectivePrice({ listPrice: r.listPrice as string | null, salePrice: r.salePrice as string | null, saleStartsAt: r.saleStartsAt as Date | null, saleEndsAt: r.saleEndsAt as Date | null });
  const shown = r.priceMode === "public";
  return {
    slug: r.slug!,
    name: r.name!,
    brand: r.brand ?? "",
    brandSlug: r.brandSlug ?? "",
    category: r.category ?? "",
    categorySlug: r.categorySlug ?? "",
    image: imageRef(images[0], r.name ?? ""),
    keySpecs: keySpecs.map((s) => (s.length > 28 ? `${s.slice(0, 26)}…` : s)),
    highlights: (r.highlights ?? []) as string[],
    priceMode: r.priceMode ?? "on_request",
    price: shown ? eff.price : null,
    ...(shown && eff.onSale ? { compareAtPrice: eff.compareAt, saleEndsAt: eff.saleEndsAt } : {}),
    currency: r.currency ?? "AED",
    mpn: r.mpn ?? "",
    availability: r.availability ?? "in_stock",
    ...(r.badgeList?.length ? { badges: r.badgeList.slice(0, 2) } : {}),
    ...(r.ratingText ? { rating: { value: Number(r.ratingText.split("|")[0]), count: Number(r.ratingText.split("|")[1]) } } : {}),
  };
}

/** The price a buyer pays now, in SQL: the same rule as store-core.ts effectivePrice. */
const PAID = sql`(case when ${P.salePrice} > 0 and ${P.salePrice} < ${P.listPrice} and (${P.saleStartsAt} is null or ${P.saleStartsAt} <= now()) and (${P.saleEndsAt} is null or ${P.saleEndsAt} > now()) then ${P.salePrice} else ${P.listPrice} end)`;

/** Published products in published categories (a product with no brand is still shown). */
async function products(where?: SQL, limit = 200, newest = false, order?: SQL[]): Promise<(SummaryRow & { id: number })[]> {
  return (await siteDb
    .select(summaryCols)
    .from(P)
    .innerJoin(C, eq(C.id, P.categoryId))
    .leftJoin(B, eq(B.id, P.brandId))
    .where(and(eq(P.status, "published"), eq(C.status, "published"), where))
    .orderBy(...(order ?? (newest ? [desc(P.updatedAt), asc(P.name)] : [asc(P.name)])))
    .limit(limit)) as (SummaryRow & { id: number })[];
}

/** Published product cards by id or by slug / part number (for guides and shortcodes), with their ids. */
export async function productCards(by: { ids?: number[]; refs?: string[] }): Promise<(SiteProductSummary & { id: number; mpn: string })[]> {
  const where = by.ids?.length
    ? inArray(P.id, by.ids)
    : by.refs?.length
      ? sql`(${P.slug} in (${sql.join(by.refs.map((r) => sql`${r}`), sql`, `)}) or lower(${P.mpn}) in (${sql.join(by.refs.map((r) => sql`${r.toLowerCase()}`), sql`, `)}))`
      : undefined;
  if (!where) return [];
  const rows = await siteDb
    .select({ ...summaryCols, mpn: P.mpn })
    .from(P)
    .innerJoin(C, eq(C.id, P.categoryId))
    .leftJoin(B, eq(B.id, P.brandId))
    .where(and(eq(P.status, "published"), eq(C.status, "published"), where));
  return rows.map((r) => ({ ...toSummary(r as SummaryRow), id: r.id as number, mpn: r.mpn }));
}

/**
 * The products a collection shows (collections-core.ts, SiteCollectionRule): the hand-picked ones in their order, then
 * the published products matching every filter that is set, up to the rule's limit. Live cards: prices, sales and stock
 * as on every other page. A parent category includes its sub-categories; a price filter only matches shown prices.
 */
export async function ruleProducts(rule: SiteCollectionRule, opts: { everything?: boolean } = {}): Promise<(SiteProductSummary & { id: number })[]> {
  const picked = rule.pick.length ? await products(inArray(P.id, rule.pick), rule.pick.length) : [];
  picked.sort((a, b) => rule.pick.indexOf(a.id) - rule.pick.indexOf(b.id));
  let matched: typeof picked = [];
  const room = rule.limit - picked.length;
  // a collection with no filter is only its picks; a campaign section with no filter shows every published product
  if (room > 0 && (ruleHasFilter(rule) || opts.everything)) {
    const where: SQL[] = [];
    if (rule.categories.length) {
      const cats = await siteDb.select({ id: C.id, slug: C.slug, parentId: C.parentId }).from(C);
      const chosen = new Set(cats.filter((c) => rule.categories.includes(c.slug)).map((c) => c.id));
      const ids = cats.filter((c) => chosen.has(c.id) || (c.parentId !== null && chosen.has(c.parentId))).map((c) => c.id);
      // the categories it names are gone: nothing matches (an empty IN list would be invalid SQL)
      where.push(ids.length ? inArray(P.categoryId, ids) : sql`false`);
    }
    if (rule.brands.length) where.push(inArray(B.slug, rule.brands));
    if (rule.tags.length) where.push(sql`${P.tags} && array[${sql.join(rule.tags.map((t) => sql`${t}`), sql`, `)}]::text[]`);
    if (rule.priceMin !== null || rule.priceMax !== null) where.push(eq(P.priceMode, "public"), sql`${PAID} > 0`);
    if (rule.priceMin !== null) where.push(sql`${PAID} >= ${rule.priceMin}`);
    if (rule.priceMax !== null) where.push(sql`${PAID} <= ${rule.priceMax}`);
    if (rule.inStockOnly) where.push(eq(P.availability, "in_stock"));
    // a sale running now (store-core.ts effectivePrice), on a shown price
    if (rule.onSaleOnly) where.push(eq(P.priceMode, "public"), sql`${PAID} < ${P.listPrice}`);
    if (picked.length) where.push(sql`${P.id} not in (${sql.join(picked.map((r) => sql`${r.id}`), sql`, `)})`);
    const shown = sql`(case when ${P.priceMode} = 'public' then ${PAID} end)`;
    const order =
      rule.sort === "price_asc"
        ? [sql`${shown} asc nulls last`, asc(P.name)]
        : rule.sort === "price_desc"
          ? [sql`${shown} desc nulls last`, asc(P.name)]
          : rule.sort === "name"
            ? [asc(P.name)]
            : [desc(P.updatedAt), asc(P.name)];
    matched = await products(where.length ? and(...where) : undefined, room, false, order);
  }
  return [...picked, ...matched].slice(0, rule.limit).map((r) => ({ ...toSummary(r), id: r.id }));
}

/** Words to match: each must appear in the product's name, part number, brand or category ("thinkpad i7 16gb"). */
export const searchWords = (q: string) =>
  q
    .toLowerCase()
    .replace(/[%_\\]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .slice(0, 6);

/** Published products matching every word of the query, by name, part number, brand, category or series. */
export async function searchProducts(q: string, limit = 30): Promise<SiteProductSummary[]> {
  const words = searchWords(q);
  if (!words.length) return [];
  const hay = sql`lower(concat_ws(' ', ${P.name}, ${P.mpn}, ${P.series}, ${B.name}, ${C.name}))`;
  const rows = await products(and(...words.map((w) => sql`${hay} like ${"%" + w + "%"}`)), limit);
  return rows.map(toSummary);
}

/** Product cards for a shelf (home page): newest first, optionally one category. */
export async function publicProducts(q: { category?: string; limit?: number }): Promise<SiteProductsResponse> {
  const limit = Math.min(Math.max(q.limit ?? 12, 1), 48);
  const rows = await products(q.category ? eq(C.slug, q.category) : undefined, limit, true);
  return { contract: CONTRACT_VERSION, products: rows.map(toSummary) };
}

export async function publicIndustries(): Promise<SiteIndustriesResponse> {
  const rows = await siteDb.select().from(I).where(eq(I.status, "published")).orderBy(asc(I.sort), asc(I.name));
  return { contract: CONTRACT_VERSION, industries: rows.map((r) => ({ slug: r.slug, name: r.name, icon: icon(r.icon), summary: r.summary, image: imageRef(r.image, r.name) })) };
}

export async function publicIndustry(slug: string): Promise<SiteIndustryPage | null> {
  const [r] = await siteDb.select().from(I).where(and(eq(I.slug, slug), eq(I.status, "published")));
  if (!r) return null;
  const cats = await siteDb.select({ slug: C.slug, name: C.name }).from(C).where(eq(C.status, "published"));
  const links = await siteDb.select().from(siteSchema.siteProductLinks).where(eq(siteSchema.siteProductLinks.industryId, r.id)).orderBy(asc(siteSchema.siteProductLinks.rank));
  const rows = links.length ? await products(inArray(P.id, links.map((l) => l.productId))) : [];
  const byId = new Map(rows.map((p) => [p.id, p]));
  const picked = links.flatMap((l) => {
    const p = byId.get(l.productId);
    return p ? [{ ...toSummary(p), label: l.label, role: l.role }] : [];
  });
  // the categories the roles use, with how many published products each has (for "View more" links)
  const roleCats = [...new Set(r.roles.flatMap((x) => x.categories))].flatMap((s) => cats.filter((c) => c.slug === s));
  const counts = roleCats.length
    ? await siteDb
        .select({ slug: C.slug, count: sql<number>`count(*)::int` })
        .from(P)
        .innerJoin(C, eq(C.id, P.categoryId))
        .where(and(eq(P.status, "published"), inArray(C.slug, roleCats.map((c) => c.slug))))
        .groupBy(C.slug)
    : [];
  // fewer than 8 picks: fill the related grid from those categories in the roles' order, taking turns, pictured and
  // priced models first within each
  const fill: typeof picked = [];
  if (picked.length < 8 && roleCats.length) {
    const exclude = links.length ? sql`${P.id} not in (${sql.join(links.map((l) => sql`${l.productId}`), sql`, `)})` : undefined;
    const pools = await Promise.all(
      roleCats.map(async (c) =>
        (await products(and(eq(C.slug, c.slug), exclude), 24, true))
          .map((p) => ({ ...toSummary(p), label: "", role: "" }))
          .sort((a, b) => Number(Boolean(b.image)) - Number(Boolean(a.image)) || Number(Boolean(b.price)) - Number(Boolean(a.price))),
      ),
    );
    for (let i = 0; picked.length + fill.length < 8 && pools.some((p) => p.length > i); i++)
      for (const pool of pools) if (pool[i] && picked.length + fill.length < 8) fill.push(pool[i]);
  }
  return {
    contract: CONTRACT_VERSION,
    slug: r.slug,
    name: r.name,
    icon: icon(r.icon),
    summary: r.summary,
    image: imageRef(r.image, r.name),
    heroTitle: r.heroTitle,
    introHtml: r.introHtml,
    painPoints: r.painPoints,
    roles: r.roles.map((x) => ({ role: x.role, needs: x.needs, categories: cats.filter((c) => x.categories.includes(c.slug)) })),
    faq: r.faq,
    products: [...picked, ...fill],
    categories: roleCats.map((c) => ({ ...c, count: counts.find((x) => x.slug === c.slug)?.count ?? 0 })),
    seo: { title: r.seo.title, description: r.seo.description },
  };
}

export async function publicCategories(): Promise<SiteCategoriesResponse> {
  const rows = await siteDb
    .select({ slug: C.slug, name: C.name, icon: C.icon, summary: C.description, image: C.image, // the outer row is named in full: drizzle prints ${C.id} as a bare "id" here, which Postgres reads as p.id
      count: sql<number>`(select count(*)::int from site_products p where p.category_id = "site_categories"."id" and p.status = 'published')` })
    .from(C)
    .where(eq(C.status, "published"))
    .orderBy(asc(C.sort), asc(C.name));
  return { contract: CONTRACT_VERSION, categories: rows.map((r) => ({ ...r, icon: icon(r.icon), image: imageRef(r.image, r.name) })) };
}

export async function publicCategory(slug: string): Promise<SiteCategoryPage | null> {
  const [c] = await siteDb.select().from(C).where(and(eq(C.slug, slug), eq(C.status, "published")));
  if (!c) return null;
  const rows = await products(eq(P.categoryId, c.id), 500);
  const links = rows.length
    ? await siteDb
        .select({ productId: siteSchema.siteProductLinks.productId, slug: I.slug, name: I.name })
        .from(siteSchema.siteProductLinks)
        .innerJoin(I, and(eq(I.id, siteSchema.siteProductLinks.industryId), eq(I.status, "published")))
        .where(inArray(siteSchema.siteProductLinks.productId, rows.map((r) => r.id)))
    : [];
  const count = <T extends string>(list: { key: T; name: string }[]) => {
    const m = new Map<T, { slug: T; name: string; count: number }>();
    for (const x of list) m.set(x.key, { slug: x.key, name: x.name, count: (m.get(x.key)?.count ?? 0) + 1 });
    return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };
  return {
    contract: CONTRACT_VERSION,
    slug: c.slug,
    name: c.name,
    icon: icon(c.icon),
    summary: c.description,
    image: imageRef(c.image, c.name),
    brands: count(rows.filter((r) => r.brandSlug).map((r) => ({ key: r.brandSlug!, name: r.brand! }))),
    industries: count(links.map((l) => ({ key: l.slug, name: l.name }))),
    products: rows.map((r) => ({ ...toSummary(r), industries: links.filter((l) => l.productId === r.id).map((l) => l.slug) })),
    introHtml: c.introHtml,
    faq: c.faq,
    seo: { title: c.seo.title, description: c.seo.description },
    guides: await guidesPicking(rows.map((r) => r.id)),
    subcategories: await subcategoriesOf(c.id),
  };
}


/** A parent's published sub-categories that have products (Gaming PCs › 1440p…), cheapest first. */
async function subcategoriesOf(parentId: number) {
  const rows = await siteDb
    .select({
      slug: C.slug,
      name: C.name,
      count: sql<number>`count(${P.id})::int`,
      from: sql<string | null>`min(case when ${P.priceMode} = 'public' then ${PAID} end)::text`,
    })
    .from(C)
    .innerJoin(P, and(eq(P.categoryId, C.id), eq(P.status, "published")))
    .where(and(eq(C.parentId, parentId), eq(C.status, "published")))
    .groupBy(C.id, C.slug, C.name, C.sort)
    .orderBy(sql`min(case when ${P.priceMode} = 'public' then ${PAID} end) asc nulls last`, asc(C.sort), asc(C.name));
  return rows;
}

export async function publicProduct(slug: string): Promise<SiteProductPage | null> {
  const [row] = await siteDb
    .select({ ...summaryCols, mpn: P.mpn, gtin: P.gtin, relatedIds: P.relatedIds, series: P.series, summaryHtml: P.summaryHtml, uaeAvailable: P.uaeAvailable, uae: P.uaeNotes, sourceUrl: P.sourceUrl, checkedAt: P.specsCheckedAt, pros: P.pros, cons: P.cons, faq: P.faq, seo: P.seo, categoryId: P.categoryId, brandWarrantyNote: B.uaeWarrantyNote })
    .from(P)
    .innerJoin(C, eq(C.id, P.categoryId))
    .leftJoin(B, eq(B.id, P.brandId))
    .where(and(eq(P.slug, slug), eq(P.status, "published"), eq(C.status, "published")));
  if (!row) return null;
  const bestFor = await siteDb
    .select({ industrySlug: I.slug, industry: I.name, role: siteSchema.siteProductLinks.role, label: siteSchema.siteProductLinks.label })
    .from(siteSchema.siteProductLinks)
    .innerJoin(I, and(eq(I.id, siteSchema.siteProductLinks.industryId), eq(I.status, "published")))
    .where(eq(siteSchema.siteProductLinks.productId, row.id))
    .orderBy(asc(siteSchema.siteProductLinks.rank));
  const [others, guides, store] = await Promise.all([products(and(eq(P.categoryId, row.categoryId!), ne(P.id, row.id)), 500), guidesPicking([row.id]), getStore()]);
  // the same model under other part numbers: listed here, the oldest page is the canonical one (lib/website/same-model.ts)
  const key = modelKey(row.categoryId, row.name ?? "");
  const twins = others.filter((o) => modelKey(row.categoryId, o.name ?? "") === key).sort((a, b) => a.id - b.id);
  const mySpecs = (row.specs ?? {}) as Record<string, string>;
  // picked by hand first (published ones, in their order), then the best of the rest
  const pinnedIds = (row.relatedIds ?? []).filter((id) => id !== row.id);
  const pinnedRows = pinnedIds.length ? await products(inArray(P.id, pinnedIds), 20) : [];
  const pinned = pinnedIds.flatMap((id) => pinnedRows.find((p) => p.id === id) ?? []);
  const related = [
    ...pinned,
    ...rankRelated(
      others.filter((o) => !twins.includes(o) && !pinnedIds.includes(o.id)),
      row,
    ),
  ]
    .slice(0, Math.max(10, pinned.length))
    .map(toSummary);
  return {
    contract: CONTRACT_VERSION,
    ...toSummary(row),
    mpn: row.mpn,
    series: row.series,
    summaryHtml: row.summaryHtml,
    images: ((row.images ?? []) as SiteImage[]).flatMap((i) => imageRef(i, row.name ?? "") ?? []),
    specGroups: specGroups((row.specs ?? {}) as Record<string, string>, row.template as SiteSpecTemplate | null),
    uaeAvailable: row.uaeAvailable,
    uae: row.uae,
    sourceUrl: row.sourceUrl,
    specsCheckedAt: row.checkedAt?.toISOString() ?? null,
    pros: row.pros,
    cons: row.cons,
    faq: row.faq,
    bestFor,
    related,
    ...(twins.length
      ? {
          sameModel: twins.map((t) => ({ slug: t.slug!, mpn: t.mpn ?? "", note: twinNote(mySpecs, (t.specs ?? {}) as Record<string, string>), price: t.priceMode === "public" ? (t.listPrice as string | null) : null })),
          ...(twins[0].id < row.id ? { canonicalSlug: twins[0].slug! } : {}),
        }
      : {}),
    seo: { title: row.seo.title, description: row.seo.description },
    ...(row.seo.h1?.trim() ? { h1: row.seo.h1.trim() } : {}),
    ...(row.gtin ? { gtin: row.gtin } : {}),
    brandWarrantyNote: row.brandWarrantyNote ?? "",
    guides,
    store: { deliveryFee: highestDeliveryFee(store.delivery, Number(effectivePrice(row).price) || 0), freeAbove: store.delivery.freeAbove, returnDays: store.returnDays ?? 0, zones: deliveryZones(store.delivery) },
  };
}

export async function publicBrand(slug: string): Promise<SiteBrandPage | null> {
  const [b] = await siteDb.select().from(B).where(and(eq(B.slug, slug), eq(B.status, "published")));
  if (!b) return null;
  return { contract: CONTRACT_VERSION, slug: b.slug, name: b.name, website: b.website, uaeWarrantyNote: b.uaeWarrantyNote, products: (await products(eq(P.brandId, b.id))).map(toSummary) };
}

export async function publicCompare(slugs: string[]): Promise<SiteCompareResponse | null> {
  const wanted = [...new Set(slugs)].slice(0, 4);
  if (wanted.length < 2) return null;
  const rows = await products(inArray(P.slug, wanted));
  const ordered = wanted.flatMap((s) => rows.find((r) => r.slug === s) ?? []);
  if (ordered.length < 2) return null;
  const tables = ordered.map((r) => specGroups((r.specs ?? {}) as Record<string, string>, r.template as SiteSpecTemplate | null));
  // rows: the union of every product's groups and rows, in first-seen order
  const groups: SiteCompareResponse["groups"] = [];
  for (const t of tables)
    for (const g of t) {
      let group = groups.find((x) => x.label === g.label);
      if (!group) groups.push((group = { label: g.label, rows: [] }));
      for (const row of g.rows) if (!group.rows.some((x) => x.label === row.label)) group.rows.push({ label: row.label, values: [] });
    }
  for (const g of groups) for (const row of g.rows) row.values = tables.map((t) => t.find((x) => x.label === g.label)?.rows.find((x) => x.label === row.label)?.value ?? "—");
  // curated: one published guide picks every product shown, so the pair is worth a search result of its own
  const picksAll = sql.join(
    ordered.map((r) => sql`exists (select 1 from jsonb_array_elements(${SP.products}) e where (e->>'productId')::int = ${r.id})`),
    sql` and `,
  );
  const [hit] = await siteDb.select({ id: SP.id }).from(SP).where(and(eq(SP.status, "published"), picksAll)).limit(1);
  return { contract: CONTRACT_VERSION, products: ordered.map(toSummary), groups, curated: Boolean(hit) };
}

/** A picture uploaded through the Website app (site_media); nothing from the Files app is ever public. */
export async function publicMediaFile(id: number) {
  const [f] = await siteDb.select().from(siteSchema.siteMedia).where(eq(siteSchema.siteMedia.id, id));
  return f ?? null;
}
