import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogHub, pageHref } from "@/components/blog/blog-hub";
import { pageOf } from "@/components/blog/term-page";
import { getPosts } from "@/lib/api";
import { pagedDescription } from "@/lib/seo";

const TITLE = "Blog: business IT in the UAE";
const LEAD = "Buying advice, comparisons and setup notes on laptops, desktops, servers, networking and meeting rooms, for UAE companies and resellers.";

/** Each page number is its own canonical; other query strings are ignored (they never make a new page). */
export async function generateMetadata({ searchParams }: PageProps<"/blog">): Promise<Metadata> {
  const page = pageOf(await searchParams);
  return {
    title: page > 1 ? `${TITLE}, page ${page}` : TITLE,
    description: page > 1 ? pagedDescription(LEAD, page) : LEAD,
    alternates: { canonical: pageHref("/blog", page) },
  };
}

/** The blog (owner 2026-12-06): every article and guide, filters left, trending and a contact form right. */
export default async function BlogPage({ searchParams }: PageProps<"/blog">) {
  const page = pageOf(await searchParams);
  const data = await getPosts({ kind: "blog", page });
  if (page > 1 && page > Math.ceil(data.total / (data.perPage ?? 12))) notFound();
  return (
    <BlogHub
      data={data}
      page={page}
      base="/blog"
      crumbs={[{ href: "/blog", label: "Blog" }]}
      title="Blog"
      lead={LEAD}
      active={{ kind: "all", slug: "" }}
      empty="The first posts are on their way."
      topic="Blog"
    />
  );
}
