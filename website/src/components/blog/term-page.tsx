import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getPosts } from "@/lib/api";
import { OLD_BLOG_CATEGORIES, type BlogTermKind } from "@/lib/blog-redirects";
import { fitTitle, pagedDescription } from "@/lib/seo";
import { BlogHub, pageHref } from "./blog-hub";

/**
 * /blog/category/x, /blog/topic/x and /blog/brand/x: one filter at a time. A page with no posts is a 404; one with
 * too few posts or no words of its own is shown but kept out of search (noindex,follow), so thin pages never get
 * indexed. Each page number has its own canonical (Google: never point page 2 at page 1).
 */

const PARAM = { category: "blogCategory", topic: "topic", brand: "brand" } as const;

/** ?page=2 → 2; anything else → 1. */
export const pageOf = (sp: Record<string, string | string[] | undefined>) => Math.max(1, Math.floor(Number(sp.page)) || 1);

async function load(kind: BlogTermKind, slug: string, page: number) {
  const data = await getPosts({ kind: "blog", [PARAM[kind]]: slug, page });
  if (!data.term || !data.total) {
    // an old category address (they were product areas until 2026-12-06): the proxy normally sends the 308 first
    if (kind === "category" && OLD_BLOG_CATEGORIES[slug]) permanentRedirect(OLD_BLOG_CATEGORIES[slug]);
    notFound();
  }
  if (page > Math.ceil(data.total / (data.perPage ?? 12))) notFound();
  return { data, term: data.term };
}

export async function termMetadata(kind: BlogTermKind, slug: string, page: number): Promise<Metadata> {
  const { term } = await load(kind, slug, page);
  const title = page > 1 ? `${term.title}, page ${page}` : term.title;
  const description = page > 1 ? pagedDescription(term.description, page) : term.description;
  return {
    title: fitTitle(title),
    description,
    alternates: { canonical: pageHref(term.href, page) },
    // left out when indexable, so the layout's robots (max-image-preview etc.) apply; `robots: undefined` would clear it
    ...(term.indexable ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title, description, url: pageHref(term.href, page), type: "website" },
  };
}

export async function TermPage({ kind, slug, page }: { kind: BlogTermKind; slug: string; page: number }) {
  const { data, term } = await load(kind, slug, page);
  return (
    <BlogHub
      data={data}
      page={page}
      base={term.href}
      crumbs={[
        { href: "/blog", label: "Blog" },
        { href: term.href, label: term.name },
      ]}
      title={term.name}
      lead={term.lead}
      // the long intro on page 1 only: later pages are lists, the words would only repeat
      intro={page === 1 ? term.intro : undefined}
      shop={page === 1 && term.shop ? { href: term.shop, label: kind === "brand" ? `Shop ${term.name}` : `Browse ${term.name.toLowerCase()}` } : undefined}
      active={{ kind, slug }}
      empty="No posts here yet."
      topic={`Blog · ${term.name}`}
    />
  );
}
