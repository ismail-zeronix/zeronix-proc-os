import { CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Action, SectionHeading } from "@/components/brand/action";
import { CtaStrip, Faq, JsonLd, PageHero, ProductGrid, quoteLink } from "@/components/catalog/page-parts";
import { ChipLinks } from "@/components/catalog/seo-blocks";
import { getCollection, getCollectionPreview, getSettings } from "@/lib/api";
import type { SiteCollectionPage } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

type Props = PageProps<"/collections/[slug]">;

/** The published collection, or the draft a signed preview link asks for (Website › Collections live preview). */
async function load({ params, searchParams }: Props): Promise<SiteCollectionPage | null> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.preview === "string" ? sp.preview : "";
  return token ? getCollectionPreview(slug, token) : getCollection(slug);
}

/** A description of at most 160 characters, cut at a whole word. */
const clip = (s: string) => (s.length <= 160 ? s : `${s.slice(0, 157).replace(/\s+\S*$/, "")}…`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const c = await load(props);
  if (!c) return {};
  return {
    title: fitTitle(c.seo.title || c.heading),
    description: clip(c.seo.description || c.summary),
    alternates: { canonical: `/collections/${c.slug}` },
    ...(c.image ? { openGraph: { images: [c.image.src] } } : {}),
    // left out when indexable, so the layout's robots (max-image-preview etc.) apply
    ...(c.indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

const updated = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" });

/**
 * /collections/{slug}: a buyer's question answered with live catalogue products (Website › Collections). The short
 * answer and the qualifying criteria come first, in plain text, because that is what search snippets and AI assistants
 * quote; then the products (each linking to its own page), the buying advice, questions and links.
 */
export default async function CollectionPage(props: Props) {
  const [c, { brand }] = await Promise.all([load(props), getSettings()]);
  if (!c) notFound();
  const quote = quoteLink({ category: c.categories[0]?.slug });
  const url = `${SITE_URL}/collections/${c.slug}`;

  return (
    <>
      {c.preview && (
        <div className="sticky top-0 z-50 bg-amber-400 px-3 py-1.5 text-center text-xs font-semibold text-black">Preview · not live. Only people with this link see it, and search engines never do.</div>
      )}
      <PageHero
        crumbs={[
          { href: "/collections", label: "Collections" },
          { href: `/collections/${c.slug}`, label: c.name },
        ]}
        tag="Collection"
        title={c.heading}
        actions={
          c.products.length > 0 ? (
            <Action href="#products" size="lg" arrow={false}>
              See the {c.products.length} models
            </Action>
          ) : undefined
        }
      />

      {(c.summary || c.criteria) && (
        <section className="container-site pt-4 sm:pt-6">
          <div className="grid gap-3 rounded-card border border-line/70 bg-panel p-4 sm:p-6">
            {c.summary && <p className="max-w-3xl text-sm leading-6 text-ink sm:text-base sm:leading-7">{c.summary}</p>}
            {c.criteria && (
              <p className="flex max-w-3xl gap-2 text-sm text-muted-ink">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
                <span>
                  <strong className="font-semibold text-ink">Why these qualify:</strong> {c.criteria}
                </span>
              </p>
            )}
            <p className="flex items-center gap-1.5 text-xs text-muted-ink">
              <Clock className="size-3.5" aria-hidden /> Updated {updated(c.updatedAt)} · {c.products.length} model{c.products.length === 1 ? "" : "s"} · prices in AED including VAT
            </p>
          </div>
        </section>
      )}

      <section id="products" data-promo={c.preview ? undefined : `col:${c.slug}`} className="container-site scroll-mt-32 py-6 sm:py-10">
        {c.products.length > 0 ? (
          <ProductGrid products={c.products} />
        ) : (
          <p className="rounded-card bg-panel p-6 text-center text-sm text-muted-ink">New models are being added. Ask us for the current options and B2B pricing.</p>
        )}
        {c.categories.length > 0 && (
          <div className="mt-5">
            <ChipLinks label="View all:" items={c.categories.slice(0, 6).map((x) => ({ href: `/products/${x.slug}`, label: x.name }))} />
          </div>
        )}
      </section>

      {c.introHtml && (
        <section className="container-site py-4 sm:py-8">
          <div className="rounded-frame border border-line/70 bg-panel p-4 sm:p-8">
            <SectionHeading title={`How to choose ${c.name.toLowerCase()}`} />
            <div
              className="prose prose-sm mt-4 max-w-3xl sm:prose-base prose-headings:font-heading prose-headings:font-semibold prose-h2:text-h2 prose-h3:text-lg prose-a:text-brand-700 prose-li:my-0.5"
              dangerouslySetInnerHTML={{ __html: c.introHtml }}
            />
          </div>
        </section>
      )}

      <CtaStrip title={`Buying ${c.name.toLowerCase()} for a team?`} text="Tell us how many and what they run. We reply with matched models, B2B pricing and a VAT invoice, usually within a working day." quoteHref={quote} label={brand.ctaLabel} />

      <Faq items={c.faq} title={`${c.name}: questions we get asked`} />

      {c.related.length > 0 && (
        <nav aria-label="More collections" className="container-site pb-8">
          <ChipLinks label="More collections:" items={c.related.map((x) => ({ href: `/collections/${x.slug}`, label: x.name }))} />
        </nav>
      )}

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          "@id": `${url}#page`,
          name: c.heading,
          description: c.summary || c.seo.description || undefined,
          url,
          dateModified: c.updatedAt,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          publisher: { "@id": `${SITE_URL}/#organization` },
          inLanguage: "en-AE",
          ...(c.products.length
            ? {
                mainEntity: {
                  "@type": "ItemList",
                  numberOfItems: c.products.length,
                  itemListElement: c.products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${p.categorySlug}/${p.slug}`, name: p.name })),
                },
              }
            : {}),
        }}
      />
    </>
  );
}
