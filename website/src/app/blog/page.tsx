import type { Metadata } from "next";
import { PostList } from "@/components/content/post-list";
import { getPosts, getSettings } from "@/lib/api";

export const metadata: Metadata = {
  title: "Blog: business IT in the UAE",
  description: "Practical advice on laptops, servers, networking, monitors, video conferencing and buying IT in bulk or for export, for UAE companies and resellers.",
  alternates: { canonical: "/blog" },
};

/** The blog, with a tab for each product category it covers (owner 2026-11-29: a blog organised by our categories). */
export default async function BlogPage({ searchParams }: PageProps<"/blog">) {
  const page = Number((await searchParams).page) || 1;
  const [data, { brand }] = await Promise.all([getPosts({ kind: "articles", page }), getSettings()]);
  const chips = [{ href: "/blog", label: `All (${data.total})`, active: true }, ...(data.categories ?? []).map((c) => ({ href: `/blog/category/${c.slug}`, label: `${c.name} (${c.count})`, active: false }))];
  return (
    <PostList
      brand={brand}
      data={data}
      page={page}
      base="/blog"
      crumbs={[{ href: "/blog", label: "Blog" }]}
      tag="Blog"
      title="Notes on business IT"
      lead="Practical advice on laptops, servers, networking, monitors and video conferencing, and on buying in bulk or for export from Dubai."
      chips={chips}
      empty="The first posts are on their way."
    />
  );
}
