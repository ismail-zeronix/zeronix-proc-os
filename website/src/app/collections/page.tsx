import type { Metadata } from "next";
import Link from "next/link";
import { CollectionCard } from "@/components/catalog/collection-card";
import { JsonLd, PageHero } from "@/components/catalog/page-parts";
import { getCollections } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  const { collections } = await getCollections();
  return {
    title: fitTitle("Shop by Need: IT Collections in the UAE"),
    description: "Business IT grouped by what you need it for: AI-ready laptops, developer machines, budget picks and more, with live UAE prices and stock.",
    alternates: { canonical: "/collections" },
    // a hub with nothing to list stays out of search until it has collections of its own
    ...(collections.some((c) => c.indexable) ? {} : { robots: { index: false, follow: true } }),
  };
}

/** /collections: every published collection, the ones in search first (Website › Collections). */
export default async function CollectionsPage() {
  const { collections } = await getCollections();
  return (
    <>
      <PageHero crumbs={[{ href: "/collections", label: "Collections" }]} tag="Shop by need" title="Shop by need" lead="Products grouped around a question: what to buy for AI, for developers, on a budget. Prices and stock are live." />
      <section className="container-site py-6 sm:py-10">
        {collections.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c) => (
              <li key={c.slug}>
                <CollectionCard c={c} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-card bg-panel p-6 text-center text-sm text-muted-ink">
            Collections are on their way. Meanwhile, <Link href="/products" className="font-semibold text-brand-700 hover:underline">browse all products</Link>.
          </p>
        )}
      </section>
      {collections.length > 0 && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Shop by need",
            url: `${SITE_URL}/collections`,
            isPartOf: { "@id": `${SITE_URL}/#website` },
            mainEntity: { "@type": "ItemList", itemListElement: collections.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/collections/${c.slug}`, name: c.name })) },
          }}
        />
      )}
    </>
  );
}
