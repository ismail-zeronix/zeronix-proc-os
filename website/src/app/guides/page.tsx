import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogHub, pageHref } from "@/components/blog/blog-hub";
import { pageOf } from "@/components/blog/term-page";
import { getNav, getPosts } from "@/lib/api";
import { pagedDescription } from "@/lib/seo";

const TITLE = "Buying guides for business IT in the UAE";
const LEAD = "Which laptop, desktop, workstation or server fits each industry and role: what matters, which UAE models fit, and how they compare.";

/** The industry chips are filters on one list: they all point at /guides (or its page number) as the canonical. */
export async function generateMetadata({ searchParams }: PageProps<"/guides">): Promise<Metadata> {
  const sp = await searchParams;
  const page = typeof sp.industry === "string" ? 1 : pageOf(sp);
  return { title: page > 1 ? `${TITLE}, page ${page}` : TITLE, description: page > 1 ? pagedDescription(LEAD, page) : LEAD, alternates: { canonical: pageHref("/guides", page) } };
}

/** The buying guides: the blog's "Buying guides" category, at its own long-standing address. */
export default async function GuidesPage({ searchParams }: PageProps<"/guides">) {
  const sp = await searchParams;
  const industry = typeof sp.industry === "string" ? sp.industry : undefined;
  const page = pageOf(sp);
  const [data, nav] = await Promise.all([getPosts({ kind: "guides", industry, page }), getNav()]);
  if (page > 1 && page > Math.ceil(data.total / (data.perPage ?? 24))) notFound();
  return (
    <BlogHub
      data={data}
      page={page}
      base={industry ? `/guides?industry=${industry}` : "/guides"}
      crumbs={[{ href: "/guides", label: "Buying guides" }]}
      title="Buying guides"
      lead={LEAD}
      active={{ kind: "category", slug: "buying-guides" }}
      chips={[{ href: "/guides", label: "All industries", active: !industry }, ...nav.industries.map((i) => ({ href: `/guides?industry=${i.slug}`, label: i.name, active: industry === i.slug }))]}
      empty="No guides for this industry yet."
      topic={industry ? `Guides · ${industry}` : "Buying guides"}
    />
  );
}
