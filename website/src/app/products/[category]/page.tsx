import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Action } from "@/components/brand/action";
import { CtaStrip, Faq, JsonLd, PageHero, ProductGrid, quoteLink } from "@/components/catalog/page-parts";
import { X } from "lucide-react";
import { GRID_COLS, GRID_COLS_FILTERED } from "@/components/brand/skeleton";
import { FilterSheet } from "@/components/catalog/filter-sheet";
import { Pagination } from "@/components/catalog/pagination";
import { getCategory, getSettings } from "@/lib/api";
import { withSubcategories } from "@/lib/gaming-pcs";
import { SITE_URL } from "@/lib/defaults";
import { listProducts, sortOf, SORTS, type SortId } from "@/lib/catalog-list";
import { imageFor } from "@/lib/images";
import { categoryTitle } from "@/lib/product-copy";
import { BuyingLead, ChipLinks, CompareTable, mergeFaq, SpecGuide } from "@/components/catalog/seo-blocks";
import { ShortQuote } from "@/components/quote/short-quote";
import { pagedDescription } from "@/lib/seo";
import { BRAND_SEO } from "@/lib/seo-brands";
import { CATEGORY_SEO, isVc, VC_NAMES, VC_PARENT, VC_SUBS } from "@/lib/seo-categories";
import { EMIRATE_PAGES } from "@/lib/seo-emirates";
import { cn } from "@/lib/utils";

/** Products per page: four rows of the desktop grid. */
const PER_PAGE = 15; // owner 2026-11-29: never more than 15 cards at once (was 24)

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const pageOf = (sp: Query) => Math.max(1, Math.floor(Number(one(sp.page))) || 1);

/** The address of a list view: filters first, then ?page (left out on page 1). */
function listHref(base: string, q: Record<string, string | number | undefined>) {
  const params = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v && !(k === "page" && v === 1) ? [[k, String(v)]] : [])));
  return params.size ? `${base}?${params}` : base;
}

export async function generateMetadata({ params, searchParams }: PageProps<"/products/[category]">): Promise<Metadata> {
  const [c, sp] = await Promise.all([getCategory((await params).category), searchParams]);
  if (!c) return {};
  const page = pageOf(sp);
  const base = `/products/${c.slug}`;
  const filtered = Boolean(one(sp.brand) || one(sp.industry) || one(sp.sort));
  // a category with nothing in it yet ("Models are being added") stays out of search until it has products; the
  // meeting-room parent shows its kinds' products instead of its own (SEO, 2026-12-06)
  const empty = !c.products.length && !c.subcategories?.length && c.slug !== VC_PARENT;
  const title = c.seo.title || CATEGORY_SEO[c.slug]?.title || categoryTitle(c.name, c.brands.slice(0, 3).map((b) => b.name));
  const description =
    c.seo.description ||
    CATEGORY_SEO[c.slug]?.description ||
    c.summary ||
    `Compare ${c.name.toLowerCase()} for business${c.brands.length ? ` from ${c.brands.slice(0, 3).map((b) => b.name).join(", ")}` : ""}. UAE stock, VAT invoice and B2B pricing from Dubai.`.slice(0, 155);
  return {
    title: page > 1 ? `${title} · Page ${page}` : title,
    // each numbered page says which page it is, so no two pages share a description (site check, 2026-12-09)
    description: page > 1 ? pagedDescription(description, page) : description,
    // each numbered page is its own canonical; filtered views point at the plain category and stay out of the index
    alternates: { canonical: filtered ? base : listHref(base, { page }) },
    ...(filtered || empty ? { robots: { index: false, follow: true } } : {}),
  };
}

/** One filter group (Brand, Industry) as plain links (?brand=hp&industry=legal), so filtered lists work without JavaScript. */
function FilterGroup({ title, name, items, active, base, other }: { title: string; name: string; items: { slug: string; name: string; count: number }[]; active?: string; base: string; other: Record<string, string | undefined> }) {
  if (items.length < 2) return null;
  const href = (v?: string) => listHref(base, { ...other, [name]: v });
  const row = "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors";
  const dot = (on: boolean) => <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", on ? "border-brand-900 bg-brand-900" : "border-line bg-panel")}>{on && <span className="size-1.5 rounded-full bg-panel" />}</span>;
  return (
    <section className="grid gap-1">
      <h2 className="px-2 text-xs font-semibold tracking-[0.12em] text-muted-ink uppercase">{title}</h2>
      <ul className="grid">
        <li>
          <Link href={href()} aria-current={!active ? "true" : undefined} className={cn(row, !active ? "font-semibold text-ink" : "text-ink/80 hover:bg-surface-soft")}>
            {dot(!active)} All
          </Link>
        </li>
        {items.map((x) => (
          <li key={x.slug}>
            <Link href={href(x.slug)} aria-current={active === x.slug ? "true" : undefined} className={cn(row, active === x.slug ? "font-semibold text-ink" : "text-ink/80 hover:bg-surface-soft")}>
              {dot(active === x.slug)}
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className="text-xs text-muted-ink tabular-nums">{x.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Sort as plain links too (?sort=price-asc), a compact segmented control next to the count. */
function SortLinks({ active, base, other }: { active: SortId; base: string; other: Record<string, string | undefined> }) {
  const short: Record<SortId, string> = { "": "Recommended", "price-asc": "Price ↑", "price-desc": "Price ↓" };
  return (
    <nav aria-label="Sort" className="flex items-center gap-2 text-sm">
      <span className="hidden text-muted-ink sm:inline">Sort</span>
      <div className="inline-flex rounded-full border border-line bg-panel p-0.5">
        {SORTS.map((s) => (
          <Link
            key={s.id || "recommended"}
            href={listHref(base, { ...other, sort: s.id || undefined })}
            aria-label={s.label}
            aria-current={active === s.id ? "true" : undefined}
            rel="nofollow"
            className={cn("rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm", active === s.id ? "bg-brand-900 text-on-brand" : "text-ink hover:bg-surface")}
          >
            {short[s.id]}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/products/[category]">) {
  const [found, { brand }] = await Promise.all([getCategory((await params).category), getSettings()]);
  if (!found) notFound();
  // a parent such as Gaming PCs keeps its products in sub-categories (1080p, 1440p…): list theirs too
  const c = found.slug !== VC_PARENT && found.subcategories?.length ? { ...found, products: await withSubcategories(found) } : found;
  const seo = CATEGORY_SEO[c.slug];
  // the meeting-room parent holds no products itself: show a few from its six kinds instead
  const fromKinds =
    c.slug === VC_PARENT && !c.products.length
      ? (await Promise.all(VC_SUBS.map((x) => getCategory(x).catch(() => null)))).flatMap((p) => (p?.products ?? []).slice(0, 2)).slice(0, 8)
      : [];
  const sp = await searchParams;
  const brandFilter = one(sp.brand);
  const industryFilter = one(sp.industry);
  const sort = sortOf(one(sp.sort));
  const matching = listProducts(c.products, { brand: brandFilter, industry: industryFilter, sort });
  const pages = Math.max(1, Math.ceil(matching.length / PER_PAGE));
  const page = pageOf(sp);
  if (page > pages) notFound();
  const shown = matching.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const base = `/products/${c.slug}`;
  const filters = { brand: brandFilter, industry: industryFilter, sort: sort || undefined };
  // buying advice and questions belong to the category itself: page 1, no filters
  const landing = page === 1 && !brandFilter && !industryFilter && !sort;
  // no category picture yet: show four of its real product pictures rather than an empty photo slot
  const photo = c.image?.src ?? imageFor(`category-${c.slug}`);
  const mosaic = photo ? undefined : c.products.flatMap((p) => (p.image ? [p.image.src] : [])).slice(0, 4);
  const hasFilters = c.brands.length > 1 || c.industries.length > 1;
  const cols = hasFilters ? GRID_COLS_FILTERED : GRID_COLS;
  const activeBrand = c.brands.find((b) => b.slug === brandFilter)?.name;
  const activeIndustry = c.industries.find((x) => x.slug === industryFilter)?.name;
  const activeCount = (activeBrand ? 1 : 0) + (activeIndustry ? 1 : 0);
  const filterPanel = (
    <div className="grid gap-4">
      <FilterGroup title="Brand" name="brand" items={c.brands} active={brandFilter} base={base} other={{ industry: industryFilter, sort: filters.sort }} />
      <FilterGroup title="Industry" name="industry" items={c.industries} active={industryFilter} base={base} other={{ brand: brandFilter, sort: filters.sort }} />
    </div>
  );

  return (
    <>
      <PageHero
        crumbs={[
          { href: "/products", label: "Products" },
          { href: base, label: c.name },
        ]}
        tag="Products"
        title={/business/i.test(c.name) ? `${c.name} in the UAE` : `${c.name} for business`}
        lead={c.summary}
        photo={photo}
        mosaic={mosaic}
        photoSubject={mosaic?.length === 4 ? undefined : `${c.name}: product shot on a light background`}
      />
      {landing && isVc(c.slug) && (
        <nav aria-label="Meeting room hardware" className="container-site grid gap-2.5 pt-3 sm:pt-5">
          <ChipLinks
            label={c.slug === VC_PARENT ? "Shop by type:" : "More meeting room hardware:"}
            items={[VC_PARENT, ...VC_SUBS].filter((x) => x !== c.slug).map((x) => ({ href: `/products/${x}`, label: VC_NAMES[x] }))}
          />
          <ChipLinks label="By emirate:" items={EMIRATE_PAGES.map((e) => ({ href: `/video-conferencing/${e.slug}`, label: `Video conferencing in ${e.place}` }))} />
        </nav>
      )}
      <section className={cn("container-site grid items-start gap-3 py-3 sm:gap-4 sm:py-6", hasFilters && "lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-6")}>
        {hasFilters && (
          <aside aria-label="Filters" className="sticky top-16 hidden max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-card border border-line/70 bg-panel p-3 lg:block">
            {filterPanel}
          </aside>
        )}
        <div className="grid min-w-0 gap-3 sm:gap-4">
          {matching.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2.5 sm:pb-3">
              <div className="flex items-center gap-3">
                {hasFilters && <FilterSheet active={activeCount}>{filterPanel}</FilterSheet>}
                <p className="text-xs text-muted-ink sm:text-sm">
                  {pages > 1 ? `${(page - 1) * PER_PAGE + 1}–${(page - 1) * PER_PAGE + shown.length} of ${matching.length}` : `${matching.length}`} {matching.length === 1 ? "model" : "models"}
                </p>
              </div>
              {matching.length > 1 && <SortLinks active={sort} base={base} other={{ brand: brandFilter, industry: industryFilter }} />}
            </div>
          )}
          {activeCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {activeBrand && (
                <Link href={listHref(base, { industry: industryFilter, sort: filters.sort })} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-900 pr-2.5 pl-3.5 text-on-brand hover:bg-brand-800" aria-label={`Remove filter ${activeBrand}`}>
                  {activeBrand} <X className="size-3.5" />
                </Link>
              )}
              {activeIndustry && (
                <Link href={listHref(base, { brand: brandFilter, sort: filters.sort })} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-900 pr-2.5 pl-3.5 text-on-brand hover:bg-brand-800" aria-label={`Remove filter ${activeIndustry}`}>
                  {activeIndustry} <X className="size-3.5" />
                </Link>
              )}
              <Link href={listHref(base, { sort: filters.sort })} className="font-semibold text-brand-700 hover:text-brand-950">
                Clear all
              </Link>
            </div>
          )}
          {shown.length ? (
            <ProductGrid products={shown} cols={cols} />
          ) : (
            <div className="rounded-card bg-panel p-10 text-center">
              <h2 className="text-xl font-semibold">{c.products.length ? "Nothing matches these filters" : "Models are being added"}</h2>
              <p className="mx-auto mt-2 max-w-md text-muted-ink">Tell us what you need and we will send options with B2B pricing.</p>
              <div className="mt-6 flex justify-center">
                <Action href={quoteLink({ category: c.slug })}>{brand.ctaLabel}</Action>
              </div>
            </div>
          )}
          {/* numbered pages, 15 models each (owner 2026-11-29: no endless scrolling) */}
          <Pagination page={page} pages={pages} href={(n) => listHref(base, { ...filters, page: n })} label={`${c.name} pages`} />
        </div>
      </section>

      {/* the buying advice comes after the products (owner 2026-11-29: products first, under the page header) */}
      {landing && seo && <BuyingLead paragraphs={seo.lead} title={`Choosing ${c.name.toLowerCase()} for your business`} />}
      {landing && fromKinds.length > 0 && (
        <section className="container-site py-4 sm:py-6">
          <h2 className="text-h2">Featured meeting room products</h2>
          <div className="mt-3">
            <ProductGrid products={fromKinds} />
          </div>
        </section>
      )}
      {landing && seo && <SpecGuide title={`Key specs to compare`} items={seo.compare} />}
      {landing && seo && <CompareTable title={`Compare top ${c.name.toLowerCase()}`} products={c.products} labels={seo.table} />}
      {landing && (c.brands.length > 0 || (seo?.brands.length ?? 0) > 0) && (
        <nav aria-label="Brands" className="container-site py-2 sm:py-4">
          <ChipLinks
            label={`${c.name} by brand:`}
            items={c.brands.map((b) => ({ href: BRAND_SEO[b.slug]?.categories[c.slug] ? `/brands/${b.slug}/${c.slug}` : `/brands/${b.slug}`, label: BRAND_SEO[b.slug]?.categories[c.slug]?.heading ?? b.name }))}
            plain={(seo?.brands ?? []).filter((n) => !c.brands.some((b) => b.name.toLowerCase() === n.toLowerCase()))}
          />
        </nav>
      )}
      {landing && c.introHtml && (
        <section className="container-site py-4 sm:py-8">
          <div className="rounded-frame border border-line/70 bg-panel p-4 sm:p-8">
            <div
              className="prose prose-sm max-w-3xl sm:prose-base prose-headings:font-heading prose-headings:font-semibold prose-h2:text-h2 prose-h3:text-lg prose-a:text-brand-700 prose-li:my-0.5"
              dangerouslySetInnerHTML={{ __html: c.introHtml }}
            />
          </div>
        </section>
      )}
      {landing && (c.collections?.length ?? 0) > 0 && (
        <nav aria-label="Collections" className="container-site py-2 sm:py-4">
          <ChipLinks label="Shop by need:" items={c.collections!.map((x) => ({ href: `/collections/${x.slug}`, label: x.name }))} />
        </nav>
      )}
      {landing && ((c.guides?.length ?? 0) > 0 || c.industries.length > 0) && (
        <nav aria-label="Guides and industries" className="container-site grid gap-2.5 py-4 text-xs sm:gap-3 sm:py-8 sm:text-sm">
          {(c.guides?.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-semibold text-ink">Buying guides:</span>
              {c.guides!.map((g) => (
                <Link key={g.path} href={g.path} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
                  {g.title}
                </Link>
              ))}
            </div>
          )}
          {c.industries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-semibold text-ink">{c.name} by industry:</span>
              {c.industries.map((x) => (
                <Link key={x.slug} href={`/industries/${x.slug}`} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
                  {x.name}
                </Link>
              ))}
            </div>
          )}
        </nav>
      )}
      {landing && <Faq items={mergeFaq(c.faq, seo?.faq ?? [])} title={`${c.name}: questions we get asked`} />}
      {isVc(c.slug) && (
        <ShortQuote
          title="Get product pricing for your meeting rooms"
          text="Tell us how many rooms, their size and your platform (Teams, Zoom or BYOD). We reply with options and B2B pricing, usually within a working day."
          cta="Get product pricing"
          topic={c.name}
          placeholder="e.g. 2 huddle rooms and 1 boardroom for 12 people, Microsoft Teams"
        />
      )}

      <CtaStrip title={`Buying ${c.name.toLowerCase()} in volume?`} text="Corporate pricing, VAT invoices and delivery across the Emirates." quoteHref={quoteLink({ category: c.slug })} label={brand.ctaLabel} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: page > 1 ? `${c.name} · Page ${page}` : c.name,
          url: `${SITE_URL}${listHref(base, { page })}`,
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: matching.length,
            itemListElement: shown.map((p, i) => ({ "@type": "ListItem", position: (page - 1) * PER_PAGE + i + 1, url: `${SITE_URL}${base}/${p.slug}`, name: p.name })),
          },
        }}
      />
    </>
  );
}
