import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompareTable } from "@/components/catalog/compare-table";
import { Breadcrumbs, CtaStrip, quoteLink } from "@/components/catalog/page-parts";
import { getCompare, getSettings } from "@/lib/api";
import { canonicalPair, fitTitle } from "@/lib/seo";

export const revalidate = 600;

/** "/compare/hp-elitebook-840-vs-dell-latitude-7450" → the two slugs (up to four). */
const slugsOf = (pair: string) => decodeURIComponent(pair).split("-vs-").filter(Boolean).slice(0, 4);

export async function generateMetadata({ params }: PageProps<"/compare/[pair]">): Promise<Metadata> {
  const c = await getCompare(slugsOf((await params).pair));
  if (!c) return {};
  const names = c.products.map((p) => p.name).join(" vs ");
  const short = c.products.map((p) => p.name.split(/[,(]/)[0].trim()).join(" vs ");
  return {
    // within 60 characters with the site name, or the pair alone (cut at a word) when that is already long (site check 2026-12-09)
    title: short.length > 60 ? { absolute: `${short.slice(0, 58).replace(/\s+\S*$/, "")}…` } : fitTitle(short),
    description: `${names} side by side: processor, memory, display, weight and warranty, with UAE B2B pricing.`.slice(0, 160),
    // A vs B and B vs A are the same page: one canonical, the slugs in alphabetical order
    alternates: { canonical: canonicalPair(c.products.map((p) => p.slug)) },
    // any two products make a page; only pairs a guide picks deserve their own search result (claude-seo programmatic rule)
    ...(c.curated ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ComparePage({ params }: PageProps<"/compare/[pair]">) {
  const [c, { brand }] = await Promise.all([getCompare(slugsOf((await params).pair)), getSettings()]);
  if (!c) notFound();
  const names = c.products.map((p) => p.name).join(" vs ");

  return (
    <>
      <section className="container-site pt-8 pb-12">
        <Breadcrumbs items={[{ href: canonicalPair(c.products.map((p) => p.slug)), label: "Compare" }]} />
        <h1 className="mt-6 max-w-4xl text-h1">{names}</h1>
        <p className="mt-4 max-w-2xl text-lead text-muted-ink">Side by side, spec by spec. We confirm the exact part number, keyboard and warranty on your quote.</p>
      </section>
      <section className="container-site pb-12">
        <CompareTable products={c.products} groups={c.groups} />
      </section>
      <CtaStrip title="Still deciding?" text="Tell us who will use them and for what. We'll recommend one and send B2B pricing." quoteHref={quoteLink({ product: c.products[0].slug })} label={brand.ctaLabel} />
    </>
  );
}
