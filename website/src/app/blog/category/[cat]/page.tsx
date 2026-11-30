import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostList } from "@/components/content/post-list";
import { getPosts, getSettings } from "@/lib/api";

/**
 * One blog category (a tab on /blog): its blog posts, with the other categories as tabs. A category with no blog posts
 * yet shows its buying guides instead, so older links to these pages keep working.
 */
async function load(cat: string, page: number) {
  const articles = await getPosts({ kind: "articles", category: cat, page });
  if (articles.total) return articles;
  return getPosts({ category: cat, page });
}

export async function generateMetadata({ params }: PageProps<"/blog/category/[cat]">): Promise<Metadata> {
  const cat = (await params).cat;
  const data = await load(cat, 1);
  const name = data.posts[0]?.category || cat.replace(/-/g, " ");
  return {
    title: `${name}: articles and advice`,
    description: `Practical articles on ${name.toLowerCase()} for UAE businesses and resellers: what to buy, how to compare and how to order.`,
    alternates: { canonical: `/blog/category/${cat}` },
  };
}

export default async function BlogCategoryPage({ params, searchParams }: PageProps<"/blog/category/[cat]">) {
  const cat = (await params).cat;
  const page = Number((await searchParams).page) || 1;
  const [data, all, { brand }] = await Promise.all([load(cat, page), getPosts({ kind: "articles" }), getSettings()]);
  if (!data.total) notFound();
  const name = data.posts[0]?.category || cat;
  const chips = [{ href: "/blog", label: `All (${all.total})`, active: false }, ...(all.categories ?? []).map((c) => ({ href: `/blog/category/${c.slug}`, label: `${c.name} (${c.count})`, active: c.slug === cat }))];
  return (
    <PostList
      brand={brand}
      data={data}
      page={page}
      base={`/blog/category/${cat}`}
      crumbs={[
        { href: "/blog", label: "Blog" },
        { href: `/blog/category/${cat}`, label: name },
      ]}
      tag="Blog category"
      title={name}
      lead={`Everything we have written on ${name.toLowerCase()}.`}
      chips={chips}
      empty=""
    />
  );
}
