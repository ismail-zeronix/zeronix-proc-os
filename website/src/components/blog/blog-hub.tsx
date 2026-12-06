import Link from "next/link";
import { JsonLd, PageHero, type Crumb } from "@/components/catalog/page-parts";
import { Pagination } from "@/components/catalog/pagination";
import { PostGrid } from "@/components/content/post-card";
import type { SitePostsResponse } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { cn } from "@/lib/utils";
import { BlogAside, FilterSidebar, MobileFilters, type ActiveTerm } from "./blog-sidebar";

/** Where each page of a list lives: page 1 is the plain address, the rest add ?page=N (each its own canonical). */
export const pageHref = (base: string, n: number) => (n === 1 ? base : `${base}${base.includes("?") ? "&" : "?"}page=${n}`);

/**
 * A blog list page (owner 2026-12-06): a small header with breadcrumbs, filters on the left, the posts and page numbers
 * in the middle, trending searches and a short contact form on the right. Phones: filters on top, the side column
 * under the posts. Used by /blog, its category, topic and brand pages, and /guides.
 */
export function BlogHub({
  data,
  crumbs,
  title,
  lead,
  intro,
  shop,
  active,
  page,
  base,
  empty,
  topic,
  chips,
}: {
  data: SitePostsResponse;
  crumbs: Crumb[];
  title: string;
  lead: string;
  /** The landing page's own words, under the header. */
  intro?: string;
  shop?: { href: string; label: string };
  active: ActiveTerm;
  page: number;
  base: string;
  empty: string;
  /** What the contact form says the visitor asked about. */
  topic: string;
  /** Extra filter chips above the posts (the guides' industries). */
  chips?: { href: string; label: string; active: boolean }[];
}) {
  const facets = data.facets;
  const per = data.perPage ?? 24;
  const pages = Math.max(1, Math.ceil(data.total / per));
  const url = `${SITE_URL}${pageHref(base, page)}`;
  return (
    <>
      <PageHero crumbs={crumbs} title={title} lead={lead} />
      <div className="container-site grid grid-cols-[minmax(0,1fr)] gap-4 py-4 sm:gap-6 sm:py-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_18rem]">
        {facets && <FilterSidebar facets={facets} active={active} total={facets.total} />}

        <div className="grid min-w-0 content-start gap-4 sm:gap-5">
          {facets && <MobileFilters facets={facets} active={active} total={facets.total} />}
          {(intro || shop) && (
            <div className="grid gap-2 rounded-card bg-panel p-4 sm:p-5">
              {intro && <p className="max-w-3xl text-sm leading-relaxed text-muted-ink sm:text-base">{intro}</p>}
              {shop && (
                <Link href={shop.href} className="w-fit text-sm font-semibold text-brand-700 hover:underline">
                  {shop.label} →
                </Link>
              )}
            </div>
          )}
          {chips && chips.length > 1 && (
            <div className="scroll-row sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {chips.map((c) => (
                <Link key={c.href} href={c.href} className={cn("inline-flex h-8 items-center rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors", c.active ? "border-brand-900 bg-brand-900 text-on-brand" : "border-line bg-panel hover:border-brand-700/40")}>
                  {c.label}
                </Link>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-ink" aria-live="polite">
            {data.total} post{data.total === 1 ? "" : "s"}
            {pages > 1 ? ` · page ${page} of ${pages}` : ""}
          </p>
          {data.posts.length ? <PostGrid posts={data.posts} narrow /> : <p className="rounded-card bg-panel p-10 text-center text-muted-ink">{empty}</p>}
          <Pagination page={page} pages={pages} href={(n) => pageHref(base, n)} label="Post pages" />
        </div>

        <BlogAside trending={data.trending ?? []} topic={topic} className="lg:col-start-2 xl:col-start-3 xl:row-start-1" />
      </div>

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          "@id": url,
          url,
          name: page > 1 ? `${title}, page ${page}` : title,
          description: lead,
          isPartOf: { "@type": "Blog", "@id": `${SITE_URL}/blog#blog`, name: "Zeronix Tech blog", url: `${SITE_URL}/blog` },
          mainEntity: {
            "@type": "ItemList",
            itemListElement: data.posts.map((p, i) => ({ "@type": "ListItem", position: (page - 1) * per + i + 1, url: `${SITE_URL}${p.path}` })),
          },
        }}
      />
    </>
  );
}
