import "server-only";
import { and, desc, eq, gte, inArray, ne, sql, type SQL } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import {
  CONTRACT_VERSION,
  type SiteAuthor,
  type SiteBlogFacet,
  type SiteBlogTerm,
  type SiteBlogTermRef,
  type SiteAuthorPage,
  type SitePostBlock,
  type SitePostPage,
  type SitePostsResponse,
  type SitePostSummary,
  type SiteSitemapResponse,
} from "./contract";
import { BLOG_BRANDS, BLOG_CATEGORIES, BLOG_TOPICS, blogTerm, blogTermPath, termIndexable, type BlogTermKind } from "./blog-terms";
import { pickTrending } from "./blog-trending";
import { slugify } from "./markdown";
import { getBlogSettings, getBrand } from "./settings";
import { MARKER, postPath, readingMinutes, tocOf } from "./post-parse";
import { modelLeads } from "./same-model";
import { storeProject } from "./seo-projects";
import { viewsByPath } from "./analytics";
import { campaignSitemap } from "./campaigns";
import { liveCollections, publicCollections } from "./collections";
import { imageRef, productCards, publicCompare } from "./site-catalog";
import type { SiteImage } from "./types";

/** Guides and blog for the public site: published posts only, the byline from the author's site_authors row. */

const S = siteSchema.sitePosts;
const U = siteSchema.siteAuthors;
const I = siteSchema.siteIndustries;

const GUIDE_TYPES = ["guide", "comparison", "industry_page"] as const;

const cols = {
  id: S.id,
  slug: S.slug,
  type: S.type,
  title: S.title,
  excerpt: S.excerpt,
  metaDescription: S.metaDescription,
  cover: S.cover,
  category: S.category,
  blogCategory: S.blogCategory,
  topics: S.topics,
  brands: S.brands,
  publishedAt: S.publishedAt,
  body: S.body,
  industrySlug: I.slug,
  industryName: I.name,
  authorSlug: U.slug,
  authorName: U.name,
  authorTitle: U.jobTitle,
};

type Row = { [K in keyof typeof cols]: (typeof cols)[K]["_"]["data"] | null };

const author = (r: Row): SiteAuthor | null => (r.authorName && r.authorSlug ? { slug: r.authorSlug, name: r.authorName, jobTitle: r.authorTitle ?? "" } : null);

/** Catalog brands (slug and name), for brand filters the blog list in blog-terms.ts does not name. */
type CatalogBrand = { slug: string; name: string };
const catalogBrands = (): Promise<CatalogBrand[]> => siteDb.select({ slug: siteSchema.siteBrands.slug, name: siteSchema.siteBrands.name }).from(siteSchema.siteBrands);

const ref = (kind: BlogTermKind, slug: string, brands: CatalogBrand[]): SiteBlogTermRef[] => {
  const t = blogTerm(kind, slug, brands);
  return t ? [{ slug: t.slug, name: t.name, href: blogTermPath(kind, t) }] : [];
};

function toSummary(r: Row, brands: CatalogBrand[] = []): SitePostSummary {
  return {
    slug: r.slug!,
    type: r.type!,
    path: postPath(r.type!, r.slug!),
    title: r.title!,
    excerpt: r.excerpt || r.metaDescription || "",
    cover: imageRef(r.cover, r.title ?? ""),
    category: r.category ?? "",
    industry: r.industrySlug ? { slug: r.industrySlug, name: r.industryName ?? "" } : null,
    author: author(r),
    publishedAt: (r.publishedAt ?? new Date()).toISOString(),
    readingMinutes: readingMinutes(r.body ?? ""),
    blogCategory: ref("category", r.blogCategory ?? "", brands)[0] ?? null,
    topics: (r.topics ?? []).flatMap((t) => ref("topic", t, brands)),
    brands: (r.brands ?? []).flatMap((b) => ref("brand", b, brands)),
  };
}

/** The posts on the blog: articles and guides (company pages and services are not). */
const BLOG_TYPES = ["article", ...GUIDE_TYPES] as const;
const isBlog = (type: string | null) => (BLOG_TYPES as readonly string[]).includes(type ?? "");

/** How many blog posts each category, topic and brand has (filters with none are left out). */
function blogFacets(list: Pick<Row, "type" | "blogCategory" | "topics" | "brands">[], brands: CatalogBrand[]) {
  const blog = list.filter((r) => isBlog(r.type));
  const count = (kind: BlogTermKind, has: (r: (typeof blog)[number], slug: string) => boolean, slugs: string[]): SiteBlogFacet[] =>
    slugs.flatMap((slug) => {
      const t = blogTerm(kind, slug, brands);
      const n = blog.filter((r) => has(r, slug)).length;
      return t && n ? [{ slug, name: t.name, href: blogTermPath(kind, t), count: n, indexable: termIndexable(t, n) }] : [];
    });
  const used = (pick: (r: (typeof blog)[number]) => string[]) => [...new Set(blog.flatMap(pick))];
  const byCount = (a: SiteBlogFacet, b: SiteBlogFacet) => b.count - a.count || a.name.localeCompare(b.name);
  return {
    total: blog.length,
    // categories and topics keep the order of blog-terms.ts; brands go by post count
    categories: count("category", (r, s) => r.blogCategory === s, BLOG_CATEGORIES.map((c) => c.slug)),
    topics: count("topic", (r, s) => (r.topics ?? []).includes(s), BLOG_TOPICS.map((c) => c.slug)),
    brands: count("brand", (r, s) => (r.brands ?? []).includes(s), [...new Set([...BLOG_BRANDS.map((b) => b.slug), ...used((r) => r.brands ?? [])])]).sort(byCount),
  };
}

/** Google searches of the last 28 days that land on a blog post or an indexable blog page, plus the owner's pins. */
async function trending(pages: Set<string>) {
  const D = siteSchema.siteSearchDaily;
  const since = new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);
  const seo = await storeProject();
  const [rows, settings, brand] = await Promise.all([
    siteDb
      .select({ query: D.query, page: D.page, impressions: sql<number>`sum(${D.impressions})::int`, clicks: sql<number>`sum(${D.clicks})::int` })
      .from(D)
      // searches made in the UAE: the blog is for UAE buyers, and other countries bring odd ones (Dutch, part numbers)
      .where(and(eq(D.projectId, seo?.id ?? 0), gte(D.day, since), eq(D.country, "ARE")))
      .groupBy(D.query, D.page),
    getBlogSettings(),
    getBrand(),
  ]);
  return pickTrending(rows, { pages, settings, brandWords: brand.name.split(/\s+/) });
}

/** The posts with their all-time page views (one query for the whole list). */
async function withViews(list: SitePostSummary[]): Promise<SitePostSummary[]> {
  const views = await viewsByPath(list.map((p) => p.path));
  return list.map((p) => ({ ...p, views: views.get(p.path) ?? 0 }));
}

/** Published posts whose title or summary holds every word (company pages excluded). */
export async function searchPosts(words: string[], limit = 8): Promise<SitePostSummary[]> {
  if (!words.length) return [];
  const hay = sql`lower(concat_ws(' ', ${S.title}, ${S.excerpt}, ${S.metaDescription}))`;
  const [found, brands] = await Promise.all([rows(and(ne(S.type, "page"), ...words.map((w) => sql`${hay} like ${"%" + w + "%"}`)), limit), catalogBrands()]);
  return found.map((r) => toSummary(r, brands));
}

async function rows(where: SQL | undefined, limit = 24, offset = 0): Promise<Row[]> {
  return siteDb
    .select(cols)
    .from(S)
    .leftJoin(U, eq(U.portalUserId, S.authorUserId))
    .leftJoin(I, eq(I.id, S.industryId))
    .where(and(eq(S.status, "published"), where))
    .orderBy(desc(S.publishedAt))
    .limit(limit)
    .offset(offset);
}

/**
 * List: `kind` blog (articles and guides), guides (guides, comparisons, industry pages), articles or services; filters
 * by industry slug, category (old free-text) or author slug, and on the blog by one of blogCategory, topic or brand.
 * Blog and guide lists also carry the filter sidebar, the landing page's words and the trending searches.
 */
export async function publicPosts(q: {
  kind?: string;
  industry?: string;
  category?: string;
  author?: string;
  page?: number;
  blogCategory?: string;
  topic?: string;
  brand?: string;
}): Promise<SitePostsResponse> {
  const blogList = q.kind === "blog" || q.kind === "guides";
  const filters: (SQL | undefined)[] = [
    q.kind === "blog"
      ? inArray(S.type, [...BLOG_TYPES])
      : q.kind === "guides"
        ? inArray(S.type, [...GUIDE_TYPES])
        : q.kind === "articles"
          ? eq(S.type, "article")
          : q.kind === "services"
            ? eq(S.type, "service")
            : undefined,
    q.industry ? eq(I.slug, q.industry) : undefined,
  ];
  const [all, brands] = await Promise.all([rows(and(...filters), 500), catalogBrands()]);
  let list = all;
  // the category tabs: every category among these posts, before the category filter, most posts first
  const tally = new Map<string, { slug: string; name: string; count: number }>();
  for (const r of list) {
    const name = (r.category ?? "").trim();
    if (!name) continue;
    const slug = slugify(name);
    const t = tally.get(slug) ?? { slug, name, count: 0 };
    t.count++;
    tally.set(slug, t);
  }
  const categories = [...tally.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
  // category and author pages use the slug of the name, so compare slugs
  if (q.category) list = list.filter((r) => slugify(r.category ?? "") === q.category);
  if (q.author) list = list.filter((r) => r.authorSlug === q.author);

  let term: SiteBlogTerm | null = null;
  let extras: Pick<SitePostsResponse, "facets" | "trending"> = {};
  if (blogList) {
    // the sidebar counts every blog post, whatever this list shows (one query, the guides hub shares it)
    const blogRows = q.kind === "blog" ? all : await rows(inArray(S.type, [...BLOG_TYPES]), 500);
    const facets = blogFacets(blogRows, brands);
    const [kind, slug] = q.blogCategory ? (["category", q.blogCategory] as const) : q.topic ? (["topic", q.topic] as const) : q.brand ? (["brand", q.brand] as const) : [null, ""];
    if (kind) {
      const has = (r: Row) => (kind === "category" ? r.blogCategory === slug : kind === "topic" ? (r.topics ?? []).includes(slug) : (r.brands ?? []).includes(slug));
      list = list.filter(has);
      const t = blogTerm(kind, slug, brands);
      if (t) {
        const indexable = termIndexable(t, list.length);
        term = { kind, slug: t.slug, name: t.name, href: blogTermPath(kind, t), lead: t.lead, intro: t.intro ?? "", title: t.title || `${t.name} articles`, description: t.description || t.lead, shop: t.shop, indexable };
      }
    }
    const pages = new Set(blogRows.map((r) => postPath(r.type!, r.slug!)));
    for (const f of [...facets.categories, ...facets.topics, ...facets.brands]) if (f.indexable) pages.add(f.href);
    extras = { facets, trending: await trending(pages) };
  }

  const per = q.kind === "blog" ? 12 : 24;
  const page = Math.max(1, q.page ?? 1);
  const posts = await withViews(list.slice((page - 1) * per, page * per).map((r) => toSummary(r, brands)));
  return { contract: CONTRACT_VERSION, total: list.length, posts, categories, perPage: per, term, ...extras };
}

export async function publicPost(slug: string): Promise<SitePostPage | null> {
  const [r] = await siteDb
    .select({ ...cols, bodyHtml: S.bodyHtml, faq: S.faq, products: S.products, keywords: S.keywords, ctaText: S.ctaText, schema: S.schema, metaTitle: S.metaTitle, updatedAt: S.updatedAt, industryId: S.industryId, takeaways: S.takeaways })
    .from(S)
    .leftJoin(U, eq(U.portalUserId, S.authorUserId))
    .leftJoin(I, eq(I.id, S.industryId))
    .where(and(eq(S.slug, slug), eq(S.status, "published")));
  if (!r) return null;

  // body: split at the shortcode markers, resolve product shortcodes against published products
  const parts = r.bodyHtml.split(MARKER);
  const refs: string[] = [];
  for (let i = 1; i < parts.length; i += 3) if (parts[i] === "product") refs.push(decodeURIComponent(parts[i + 1]));
  const shortcodeProducts = refs.length ? await productCards({ refs }) : [];
  const shortcodeCollections = parts.some((x, i) => i % 3 === 1 && x === "collection") ? (await publicCollections()).collections : [];
  const blocks: SitePostBlock[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i].trim()) blocks.push({ kind: "html", html: parts[i] });
    const kind = parts[i + 1];
    if (!kind) continue;
    const arg = decodeURIComponent(parts[i + 2] ?? "");
    if (kind === "compare") blocks.push({ kind: "compare" });
    else if (kind === "cta") blocks.push({ kind: "cta", text: arg });
    else if (kind === "collection") {
      // an unpublished or empty collection is left out, like a product that is not on the site
      const c = shortcodeCollections.find((x) => x.slug === arg.toLowerCase());
      if (c) blocks.push({ kind: "collection", collection: c });
    }
    else {
      const p = shortcodeProducts.find((x) => x.slug === arg || x.mpn.toLowerCase() === arg.toLowerCase());
      if (p) blocks.push({ kind: "product", product: p });
    }
  }

  const pickRows = r.products.length ? await productCards({ ids: r.products.map((p) => p.productId) }) : [];
  const picks = r.products.flatMap((p) => {
    const card = pickRows.find((x) => x.id === p.productId);
    if (!card) return [];
    const { id: _id, ...summary } = card; // eslint-disable-line @typescript-eslint/no-unused-vars -- the row id stays in the portal
    return [{ ...summary, rank: p.rank, label: p.label, verdict: p.verdict, pros: p.pros, cons: p.cons }];
  });
  const compare = picks.length >= 2 ? ((await publicCompare(picks.slice(0, 4).map((p) => p.slug)))?.groups ?? []) : [];
  const brands = await catalogBrands();
  const related = await withViews((await relatedRows(r)).map((x) => toSummary(x, brands)));
  const [self] = await withViews([toSummary(r, brands)]);
  // the cover's credit lives on the picture (Admin › Media library), so one edit there shows on every post using it
  const coverId = r.cover?.fileId;
  const [media] = coverId ? await siteDb.select({ source: siteSchema.siteMedia.source }).from(siteSchema.siteMedia).where(eq(siteSchema.siteMedia.id, coverId)) : [];

  return {
    contract: CONTRACT_VERSION,
    ...self,
    updatedAt: r.updatedAt.toISOString(),
    blocks,
    toc: tocOf(r.bodyHtml),
    faq: r.faq,
    picks,
    compare,
    keywords: r.keywords,
    ctaText: r.ctaText,
    schema: r.schema,
    seo: { title: r.metaTitle || undefined, description: r.metaDescription || undefined },
    related,
    coverSource: media?.source.trim() || undefined,
    takeaways: r.takeaways,
  };
}

/**
 * "Related" (three, one row): blog posts sharing a topic (3 points each), a brand (2), the category or the industry (1), best first; a
 * service or company page keeps the old rule (same industry, else same type).
 */
async function relatedRows(r: Row & { id: number; industryId: number | null }, limit = 3): Promise<Row[]> {
  if (!isBlog(r.type)) return rows(and(ne(S.id, r.id), r.industryId ? eq(S.industryId, r.industryId) : eq(S.type, r.type!)), 3);
  const pool = await siteDb
    .select({ ...cols, id: S.id, industryId: S.industryId })
    .from(S)
    .leftJoin(U, eq(U.portalUserId, S.authorUserId))
    .leftJoin(I, eq(I.id, S.industryId))
    .where(and(eq(S.status, "published"), inArray(S.type, [...BLOG_TYPES]), ne(S.id, r.id)))
    .orderBy(desc(S.publishedAt))
    .limit(500);
  const overlap = (a: string[] | null, b: string[] | null) => (a ?? []).filter((x) => (b ?? []).includes(x)).length;
  const score = (x: (typeof pool)[number]) =>
    overlap(x.topics, r.topics) * 3 + overlap(x.brands, r.brands) * 2 + (x.blogCategory && x.blogCategory === r.blogCategory ? 1 : 0) + (x.industryId && x.industryId === r.industryId ? 1 : 0);
  // newest first among equals (the pool is already newest first and sort is stable)
  return pool
    .map((x) => ({ x, s: score(x) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ x }) => x);
}

export async function publicAuthor(slug: string): Promise<SiteAuthorPage | null> {
  const [list, brands] = await Promise.all([rows(eq(U.slug, slug), 500), catalogBrands()]);
  if (!list.length) return null;
  return { contract: CONTRACT_VERSION, author: author(list[0])!, posts: await withViews(list.map((r) => toSummary(r, brands))) };
}

/**
 * Every public page with its last real change and its pictures, for sitemap.xml. Hubs (home, /products, a brand, an
 * author) take the newest change among what they list, never "now": a date that moves on every request teaches search
 * engines to ignore lastmod.
 */
export async function publicSitemap(): Promise<SiteSitemapResponse> {
  const Cat = siteSchema.siteCategories;
  const Prod = siteSchema.siteProducts;
  const Br = siteSchema.siteBrands;
  // published collections; a failing one must never take the sitemap (and with it the proxy's page list) down
  const collections = await liveCollections().catch(() => []);
  const offers = await campaignSitemap().catch(() => []);
  const [ind, cats, prods, brands, posts] = await Promise.all([
    siteDb.select({ slug: I.slug, at: I.updatedAt }).from(I).where(eq(I.status, "published")),
    siteDb.select({ id: Cat.id, slug: Cat.slug, parentId: Cat.parentId, at: Cat.createdAt }).from(Cat).where(eq(Cat.status, "published")),
    siteDb
      .select({ id: Prod.id, name: Prod.name, slug: Prod.slug, cat: Cat.slug, catId: Prod.categoryId, brandId: Prod.brandId, at: Prod.updatedAt, images: Prod.images })
      .from(Prod)
      .innerJoin(Cat, and(eq(Cat.id, Prod.categoryId), eq(Cat.status, "published")))
      .where(eq(Prod.status, "published")),
    siteDb.select({ id: Br.id, slug: Br.slug, name: Br.name }).from(Br).where(eq(Br.status, "published")),
    siteDb
      .select({ slug: S.slug, type: S.type, at: S.updatedAt, published: S.publishedAt, cover: S.cover, authorSlug: U.slug, blogCategory: S.blogCategory, topics: S.topics, brands: S.brands })
      .from(S)
      .leftJoin(U, eq(U.portalUserId, S.authorUserId))
      .where(eq(S.status, "published")),
  ]);
  const iso = (d: Date) => d.toISOString();
  const latest = (dates: (Date | null | undefined)[], fallback: Date) => {
    let m: Date | null = null;
    for (const d of dates) if (d && (!m || d > m)) m = d;
    return m ?? fallback;
  };
  const postAt = (p: (typeof posts)[number]) => p.at ?? p.published ?? new Date(0);
  const productAt = prods.map((p) => p.at);
  const everything = latest([...productAt, ...ind.map((x) => x.at), ...posts.map(postAt)], new Date(0));
  const pics = (list: SiteImage[] | null | undefined) => (list ?? []).flatMap((i) => (i?.fileId ? [`/media/${i.fileId}`] : [])).slice(0, 10);
  const postsOf = (types: string[]) => posts.filter((p) => types.includes(p.type));
  const authors = [...new Set(posts.flatMap((p) => (p.authorSlug ? [p.authorSlug] : [])))];
  // a category (with its sub-categories) or brand with nothing published yet is still a page, but not one for search
  const stocked = new Set(prods.map((p) => p.catId));
  for (const c of cats) if (c.parentId && stocked.has(c.id)) stocked.add(c.parentId);
  const branded = new Set(prods.map((p) => p.brandId));
  const noindex = (empty: boolean) => (empty ? { noindex: true as const } : {});
  // a second part number of the same model points its canonical at the first one, so only the first is offered
  const leads = modelLeads(prods.map((p) => ({ id: p.id, categoryId: p.catId, name: p.name })));
  // blog landing pages: each one with posts is a page (so it is never a 404), in search only when indexable
  const facets = blogFacets(posts, brands);
  const termAt = (href: string) => {
    const [, , kind, slug] = href.split("/");
    const on = posts.filter((p) => (kind === "category" ? p.blogCategory === slug : kind === "topic" ? p.topics.includes(slug) : p.brands.includes(slug)));
    return iso(latest(on.map(postAt), everything));
  };
  const terms = [...facets.categories, ...facets.topics, ...facets.brands].filter((f) => f.href.startsWith("/blog/"));
  return {
    contract: CONTRACT_VERSION,
    entries: [
      { path: "/", updatedAt: iso(everything) },
      { path: "/industries", updatedAt: iso(latest(ind.map((x) => x.at), everything)) },
      { path: "/products", updatedAt: iso(latest(productAt, everything)) },
      { path: "/services", updatedAt: iso(latest(postsOf(["service"]).map(postAt), everything)) },
      { path: "/guides", updatedAt: iso(latest(postsOf(["guide", "comparison", "industry_page"]).map(postAt), everything)) },
      { path: "/blog", updatedAt: iso(latest(postsOf([...BLOG_TYPES]).map(postAt), everything)) },
      ...terms.map((f) => ({ path: f.href, updatedAt: termAt(f.href), ...noindex(!f.indexable) })),
      { path: "/contact", updatedAt: iso(everything) },
      ...ind.map((x) => ({ path: `/industries/${x.slug}`, updatedAt: iso(x.at) })),
      ...cats.map((x) => ({ path: `/products/${x.slug}`, updatedAt: iso(latest(prods.filter((p) => p.catId === x.id).map((p) => p.at), x.at)), ...noindex(!stocked.has(x.id)) })),
      ...prods.map((x) => ({ path: `/products/${x.cat}/${x.slug}`, updatedAt: iso(x.at), images: pics(x.images as SiteImage[]), ...noindex(leads.get(x.id) !== x.id) })),
      ...brands.map((x) => ({ path: `/brands/${x.slug}`, updatedAt: iso(latest(prods.filter((p) => p.brandId === x.id).map((p) => p.at), everything)), ...noindex(!branded.has(x.id)) })),
      ...posts.map((p) => ({ path: postPath(p.type, p.slug), updatedAt: iso(postAt(p)), images: pics(p.cover ? [p.cover as SiteImage] : []) })),
      ...authors.map((a) => ({ path: `/blog/author/${a}`, updatedAt: iso(latest(posts.filter((p) => p.authorSlug === a).map(postAt), everything)) })),
      // collections: every published one is a page; in search only when indexable (collections-core.ts), and the hub
      // only once one of them is
      ...(collections.length ? [{ path: "/collections", updatedAt: iso(latest(collections.map((c) => c.row.updatedAt), everything)), ...noindex(!collections.some((c) => c.indexable)) }] : []),
      ...collections.map((c) => ({ path: `/collections/${c.row.slug}`, updatedAt: iso(c.row.updatedAt), images: pics(c.row.image ? [c.row.image] : []), ...noindex(!c.indexable) })),
      // offers: every published one keeps its address (an ended one comes back next season)
      ...(offers.length ? [{ path: "/offers", updatedAt: iso(latest(offers.map((o) => o.updatedAt), everything)), ...noindex(!offers.some((o) => o.indexable)) }] : []),
      ...offers.map((o) => ({ path: `/offers/${o.slug}`, updatedAt: iso(o.updatedAt), images: o.image ? [o.image.src] : [], ...noindex(!o.indexable) })),
    ],
  };
}
