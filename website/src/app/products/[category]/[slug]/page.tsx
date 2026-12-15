import { ArrowDown, ArrowLeftRight, Check, ExternalLink, Keyboard, MessageCircle, Minus, ShieldCheck, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Action, ArrowCircle, SectionHeading, Tag } from "@/components/brand/action";
import { ProductGallery } from "@/components/catalog/product-gallery";
import { ProductReviews } from "@/components/catalog/product-reviews";
import { Stars } from "@/components/catalog/stars";
import { BuyBox } from "@/components/store/buy-box";
import { STOCK_SCHEMA } from "@/components/store/stock";
import { Breadcrumbs, CtaStrip, Faq, JsonLd, quoteLink } from "@/components/catalog/page-parts";
import { ProductRail } from "@/components/home/product-rail";
import { SpecTable } from "@/components/catalog/spec-table";
import { AddToQuote } from "@/components/quote/quote-buttons";
import { ChatNowButton } from "@/components/quote/chat-now";
import { getProduct, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { canonicalPair } from "@/lib/seo";
import { cardBadges } from "@/lib/badges";
import { formatPrice } from "@/lib/price";
import { aboutModel, productDescription, productFaq, productTitle, shortName } from "@/lib/product-copy";

export const revalidate = 600;

/** Spec rows that make a good one-line highlight, in this order, with the word that follows the value. */
const HIGHLIGHT_ROWS: [RegExp, string][] = [
  [/^processor|^cpu/i, "processor"],
  [/^graphics|^gpu/i, "graphics"],
  [/^memory|^ram/i, "memory"],
  [/^storage/i, "storage"],
  [/^display|^screen/i, "display"],
  [/^operating system|^os$/i, ""],
];

/**
 * The tick list next to the title: the editor's highlights, or else (owner 2026-11-29) the product's own key spec
 * rows as plain facts, "AMD Ryzen 7 170 processor", "16GB memory". Nothing is said that the spec table does not say.
 */
function highlightsOf(p: { highlights: string[]; specGroups: { rows: { label: string; value: string }[] }[] }): string[] {
  if (p.highlights.length) return p.highlights;
  const rows = p.specGroups.flatMap((g) => g.rows);
  const out: string[] = [];
  for (const [re, word] of HIGHLIGHT_ROWS) {
    const r = rows.find((x) => re.test(x.label.trim()) && x.value.trim());
    if (!r) continue;
    const v = r.value.trim();
    out.push(word && !v.toLowerCase().includes(word) ? `${v} ${word}` : v);
  }
  return out.slice(0, 5);
}

const AVAILABILITY_TEXT = {
  in_stock: "In stock, delivered across the Emirates",
  ships_soon: "Ships in 2–5 days, delivered across the Emirates",
  on_order: "Ordered in for you; we confirm the date",
} as const;

export async function generateMetadata({ params }: PageProps<"/products/[category]/[slug]">): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return {};
  // short, part number first: competitors win "<model> price in UAE" searches with exactly this (website/SEO-STRATEGY.md)
  return {
    title: { absolute: productTitle(p) },
    description: productDescription(p),
    // another part number of the same model: that page is the one for search (the portal's lib/website/same-model.ts)
    alternates: { canonical: `/products/${p.categorySlug}/${p.canonicalSlug ?? p.slug}` },
    // no picture yet: the site's share image, so a shared link still shows a card
    openGraph: { images: [p.image ? p.image.src : "/opengraph-image"] },
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[category]/[slug]">) {
  const { category, slug } = await params;
  const [p, { brand }] = await Promise.all([getProduct(slug), getSettings()]);
  if (!p) notFound();
  // one address per product: a wrong category in the link moves to the right one
  if (p.categorySlug !== category) permanentRedirect(`/products/${p.categorySlug}/${p.slug}`);
  const quote = quoteLink({ product: p.slug });
  const url = `${SITE_URL}/products/${p.categorySlug}/${p.slug}`;
  const sold = p.priceMode === "public" && Boolean(p.price);
  // a Zeronix-built PC (gaming builds): our own warranty, no business "who it suits" copy, a WhatsApp way to a higher spec
  const own = /zeronix/i.test(p.brand ?? "");
  const wa = brand.whatsapp.replace(/\D/g, "");
  const about = p.summaryHtml || own ? [] : aboutModel(p);
  const faq = productFaq(p);
  const highlights = highlightsOf(p);
  const store = p.store;
  const facts = [
    p.uae.keyboard && { icon: Keyboard, label: "Keyboard", value: p.uae.keyboard },
    p.uae.warranty && { icon: ShieldCheck, label: "Warranty", value: p.uae.warranty },
    p.uaeAvailable && { icon: Truck, label: "Availability", value: AVAILABILITY_TEXT[p.priceMode === "public" ? p.availability : "in_stock"] },
  ].filter(Boolean) as { icon: typeof Keyboard; label: string; value: string }[];

  return (
    <>
      <section className="container-site pt-3 pb-6 sm:pt-6 sm:pb-12">
        <Breadcrumbs
          items={[
            { href: "/products", label: "Products" },
            { href: `/products/${p.categorySlug}`, label: p.category },
            { href: `/products/${p.categorySlug}/${p.slug}`, label: p.name },
          ]}
        />
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:mt-5 sm:gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-8">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start">
            <ProductGallery images={p.images} name={p.name} />
          </div>

          {/* desktop: the details and buy box stay in view while the gallery column scrolls */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3.5 sm:gap-5 lg:sticky lg:top-16 lg:self-start">
            <div className="flex flex-wrap gap-2">
              {p.brand && <Tag>{p.brand}</Tag>}
              <Tag>{p.category}</Tag>
            </div>
            <h1 className="text-h2 break-words text-ink">{p.h1 || p.name}</h1>
            {p.reviews && (
              <a href="#reviews" className="-mt-1.5 inline-flex w-fit items-center gap-2 text-sm text-muted-ink hover:text-ink sm:-mt-2">
                <Stars value={p.reviews.average} />
                <span className="font-semibold text-ink tabular-nums">{p.reviews.average.toFixed(1)}</span>
                <span className="underline-offset-2 hover:underline">
                  {p.reviews.count} review{p.reviews.count === 1 ? "" : "s"}
                </span>
              </a>
            )}
            <div className="-mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-ink sm:-mt-2 sm:text-sm">
              {p.mpn && (
                <span>
                  Part no. <span className="font-semibold text-ink tabular-nums">{p.mpn}</span>
                </span>
              )}
              {p.specGroups.length > 0 && (
                <a href="#specs" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-950">
                  Full specifications <ArrowDown className="size-3.5" />
                </a>
              )}
            </div>
            {p.sameModel && p.sameModel.length > 0 && (
              <p className="-mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-ink sm:text-sm">
                <span>Also sold as</span>
                {p.sameModel.map((t) => (
                  <Link key={t.slug} href={`/products/${p.categorySlug}/${t.slug}`} className="rounded-full border border-line bg-panel px-2.5 py-0.5 text-ink tabular-nums hover:border-brand-700/40">
                    <span className="font-semibold">{t.mpn || "Other version"}</span>
                    {t.note && <span className="text-muted-ink"> · {t.note}</span>}
                    {t.price && <span className="text-muted-ink"> · {formatPrice(t.price, p.currency)}</span>}
                  </Link>
                ))}
              </p>
            )}
            {p.keySpecs.length > 0 && p.highlights.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 sm:gap-2">
                {p.keySpecs.map((s) => (
                  <li key={s} className="max-w-full truncate rounded-full bg-surface px-2.5 py-1 text-xs text-brand-900 sm:px-3 sm:py-1.5 sm:text-sm">
                    {s}
                  </li>
                ))}
              </ul>
            )}
            {highlights.length > 0 && (
              <ul className="grid gap-2 text-[0.8125rem] sm:gap-2.5 sm:text-[0.9375rem]">
                {highlights.map((h) => (
                  <li key={h} className="flex gap-2.5 sm:gap-3">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-cta text-on-brand">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {h}
                  </li>
                ))}
              </ul>
            )}
            {sold && p.price ? (
              <BuyBox item={{ slug: p.slug, name: p.name, href: `/products/${p.categorySlug}/${p.slug}`, image: p.images[0]?.src ?? null, price: p.price }} quoteHref={quote} stock={p.availability} own={own} whatsapp={wa} was={p.compareAtPrice} saleEnds={p.saleEndsAt} warranty={own ? "1-year Zeronix warranty" : (p.uae.warranty ?? "")} badges={cardBadges(p)} />
            ) : (
            <div className="mark-corner rounded-card bg-band p-4 text-white sm:p-6">
              <p className="text-xs text-white/60 sm:text-sm">Price</p>
              <p className="mt-0.5 font-heading text-lg font-semibold sm:mt-1 sm:text-2xl">B2B price on request</p>
              <p className="mt-1 text-xs text-white/60 sm:text-sm">Volume pricing for your quantity.</p>
              <div className="mt-3.5 flex flex-wrap gap-2 sm:mt-5 sm:gap-3">
                <Action href={quote} variant="light">Get B2B price</Action>
                <AddToQuote slug={p.slug} name={p.name} label className="border-white/20 text-white hover:border-cta" />
                {p.related[0] && (
                  <Action href={canonicalPair([p.slug, p.related[0].slug])} variant="onDark" arrow={false}>
                    Compare
                  </Action>
                )}
              </div>
              <ChatNowButton message={`Hi, I'm looking for B2B pricing on the ${p.name}.`} context={{ product: p.slug, category: p.categorySlug, cta: "Product page" }} className="mt-3 bg-white/10 hover:bg-white/15" />
              {/* phones: the quote actions in a bar fixed to the bottom of the screen (the tab bar is hidden here) */}
              <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-line bg-white/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] text-ink backdrop-blur-xl sm:hidden">
                <p className="min-w-0 flex-1 text-sm leading-tight font-semibold">Price on request</p>
                <AddToQuote slug={p.slug} name={p.name} className="size-11 border-brand-900 text-brand-900" />
                <Action href={quote} variant="dark" className="h-11 px-5">
                  Get B2B price
                </Action>
              </div>
            </div>
            )}
            {own && wa && (
              <a
                href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I'm interested in the ${p.name} but need a higher spec. My games, screen and budget: `)}`}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center gap-3 rounded-card border border-line/70 bg-panel px-4 py-3 text-sm transition-colors hover:border-brand-700/40"
                data-track="gaming-higher-spec"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-800">
                  <MessageCircle className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">Need a higher spec?</span>
                  <span className="block text-xs text-muted-ink">WhatsApp us your games and budget; we reply with a build and price.</span>
                </span>
              </a>
            )}
            {sold && p.related[0] && (
              <Link href={canonicalPair([p.slug, p.related[0].slug])} className="group flex items-center gap-3 rounded-card border border-line/70 bg-panel px-4 py-3 text-sm transition-colors hover:border-brand-700/40">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-800">
                  <ArrowLeftRight className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">Compare side by side</span>
                  <span className="block truncate text-xs text-muted-ink">with {p.related[0].name}</span>
                </span>
              </Link>
            )}
            {facts.length > 0 && (
              <dl className="grid gap-2 sm:grid-cols-3 sm:gap-3">
                {facts.map((f) => (
                  <div key={f.label} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-card border border-line/70 bg-panel p-3 sm:block sm:p-4">
                    <f.icon className="row-span-2 mt-0.5 size-4.5 text-brand-700 sm:size-5" strokeWidth={1.75} />
                    <dt className="text-[0.6875rem] text-muted-ink sm:mt-3 sm:text-xs">{f.label}</dt>
                    <dd className="text-[0.8125rem] font-semibold sm:text-sm">{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      </section>

      {p.bestFor.length > 0 && (
        <section className="container-site pb-6 sm:pb-12">
          <h2 className="text-h2 font-semibold">Best for</h2>
          <div className="mt-3 grid gap-2 sm:mt-5 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {p.bestFor.map((b) => (
              <Link key={`${b.industrySlug}${b.role}`} href={`/industries/${b.industrySlug}`} className="group flex items-center justify-between gap-4 rounded-card bg-panel p-3.5 transition-shadow hover:shadow-lift sm:p-5">
                <span className="grid">
                  {b.label && <span className="text-xs font-semibold tracking-[0.12em] text-brand-700 uppercase">{b.label}</span>}
                  <span className="font-semibold">{b.industry}</span>
                  {b.role && <span className="text-sm text-muted-ink">{b.role}</span>}
                </span>
                <ArrowCircle />
              </Link>
            ))}
          </div>
        </section>
      )}

      {(p.summaryHtml || p.pros.length > 0 || p.cons.length > 0) && (
        <section className="bg-surface-soft py-5 sm:py-10">
          <div className="container-site grid gap-4 sm:gap-6 lg:grid-cols-[1.4fr_1fr]">
            {p.summaryHtml ? <div className="prose prose-sm max-w-none sm:prose-base lg:prose-lg prose-h2:text-h2 prose-h3:text-h3 prose-headings:font-heading prose-headings:font-semibold prose-a:text-brand-700" dangerouslySetInnerHTML={{ __html: p.summaryHtml }} /> : <div />}
            <div className="grid content-start gap-4">
              {p.pros.length > 0 && (
                <div className="rounded-card bg-panel p-4 sm:p-6">
                  <h2 className="font-semibold">Why we like it</h2>
                  <ul className="mt-3 grid gap-2 sm:mt-4 sm:gap-2.5">
                    {p.pros.map((x) => (
                      <li key={x} className="flex gap-3 text-sm">
                        <Check className="mt-0.5 size-4 shrink-0 text-brand-700" /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.cons.length > 0 && (
                <div className="rounded-card bg-panel p-4 sm:p-6">
                  <h2 className="font-semibold">Worth knowing</h2>
                  <ul className="mt-3 grid gap-2 sm:mt-4 sm:gap-2.5">
                    {p.cons.map((x) => (
                      <li key={x} className="flex gap-3 text-sm">
                        <Minus className="mt-0.5 size-4 shrink-0 text-muted-ink" /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {about.length > 0 && (
        <section className="bg-surface-soft py-5 sm:py-10">
          <div className="container-site">
            <h2 className="text-h2">About the {shortName(p)}</h2>
            <div className="mt-3 grid gap-x-8 gap-y-3.5 sm:mt-5 sm:gap-y-5 md:grid-cols-2">
              {about.map((b) => (
                <div key={b.heading}>
                  <h3 className="font-semibold text-ink">{b.heading}</h3>
                  <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted-ink sm:mt-1.5 sm:text-base">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <nav aria-label="Related pages" className="container-site flex flex-wrap items-center gap-1.5 pt-5 text-xs sm:gap-2 sm:pt-8 sm:text-sm">
          <span className="mr-1 font-semibold text-ink">{p.guides?.length ? "Read before buying:" : "See also:"}</span>
          {p.guides?.map((g) => (
            <Link key={g.path} href={g.path} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
              {g.title}
            </Link>
          ))}
          <Link href={`/products/${p.categorySlug}`} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
            All {p.category.toLowerCase()}
          </Link>
          {p.brandSlug && (
            <Link href={`/brands/${p.brandSlug}`} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
              {p.brand} in the UAE
            </Link>
          )}
          {/* the collections this model is in (Website › Collections): links into pages built around a buyer's question */}
          {p.collections?.map((x) => (
            <Link key={x.slug} href={`/collections/${x.slug}`} className="rounded-full border border-line bg-panel px-3.5 py-1.5 hover:border-brand-700/40">
              {x.name}
            </Link>
          ))}
        </nav>

      <section id="specs" className="container-site scroll-mt-32 py-5 sm:py-10">
        <SectionHeading tag="Specifications" title="Full specifications" />
        <div className="mt-3 sm:mt-5">
          <SpecTable groups={p.specGroups} />
        </div>
        {p.sourceUrl && (
          <p className="mt-6 flex flex-wrap items-center gap-1.5 text-sm text-muted-ink">
            Specifications from the
            <a href={p.sourceUrl} target="_blank" rel="noreferrer nofollow" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
              brand&apos;s page <ExternalLink className="size-3.5" />
            </a>
            {p.specsCheckedAt && <>, checked {new Date(p.specsCheckedAt).toLocaleDateString("en-AE", { month: "long", year: "numeric" })}</>}. Configurations can change; we confirm them on your quote.
          </p>
        )}
      </section>

      {p.reviews && <ProductReviews reviews={p.reviews} name={shortName(p)} />}

      <Faq items={faq} title={`${shortName(p)}: questions we get asked`} />

      {p.related.length > 0 && (
        <section className="container-site pb-6 sm:pb-14">
          <SectionHeading tag="Related" title={`More ${p.category.toLowerCase()}`} />
          {/* a full-width swipe row with arrows (up to 10 from the portal), no empty space at the end of a short grid */}
          <div className="mt-3 sm:mt-5">
            <ProductRail products={p.related} label={`More ${p.category.toLowerCase()}`} />
          </div>
          <div className="mt-5 flex flex-wrap gap-2 sm:mt-8">
            {p.related.slice(0, 3).map((r) => (
              <Link key={r.slug} href={canonicalPair([p.slug, r.slug])} className="inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-panel px-4 py-2 text-sm hover:border-brand-700/40">
                <ArrowLeftRight className="size-3.5 shrink-0 text-brand-700" />
                <span className="truncate">Compare with {r.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {own ? (
        <CtaStrip title="Want it with different parts?" text="Every Zeronix PC is built to order. Tell us the graphics card, memory or case you want and we send the new price." quoteHref={quote} label={brand.ctaLabel} />
      ) : (
        <CtaStrip title={`Need the ${p.name} for your team?`} text="Tell us how many and where. We reply with B2B pricing and delivery time, usually within a working day." quoteHref={quote} label={brand.ctaLabel} />
      )}

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: p.name,
          sku: p.mpn || undefined,
          mpn: p.mpn || undefined,
          gtin: p.gtin || undefined,
          brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
          category: p.category,
          image: p.images.map((i) => `${SITE_URL}${i.src}`),
          url,
          description: p.highlights.join(". ") || about[0]?.text || undefined,
          additionalProperty: p.specGroups.flatMap((g) => g.rows.map((r) => ({ "@type": "PropertyValue", name: r.label, value: r.value }))),
          // buyer reviews shown on this page (Google: marked-up reviews must be visible, from buyers, about this product)
          aggregateRating: p.reviews ? { "@type": "AggregateRating", ratingValue: p.reviews.average.toFixed(1), reviewCount: p.reviews.count, bestRating: 5, worstRating: 1 } : undefined,
          review: p.reviews
            ? p.reviews.items.slice(0, 10).map((r) => ({
                "@type": "Review",
                author: { "@type": "Person", name: r.author },
                datePublished: r.date.slice(0, 10),
                name: r.title || undefined,
                reviewBody: r.body,
                reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
              }))
            : undefined,
          // a price only when the product shows one; "price on request" products carry no offer rather than a made-up one
          offers:
            p.priceMode === "public" && Number(p.price) > 0
              ? {
                  "@type": "Offer",
                  url,
                  // p.price is what a buyer pays now (a running sale included); the portal's Claude connector previews
                  // these Offer fields (src/lib/website/agent-catalog-core.ts structuredDataPreview): keep the two in step
                  price: Number(p.price).toFixed(2),
                  priceCurrency: p.currency || "AED",
                  priceValidUntil: p.saleEndsAt ? p.saleEndsAt.slice(0, 10) : undefined,
                  availability: STOCK_SCHEMA[p.availability] ?? STOCK_SCHEMA.in_stock,
                  itemCondition: "https://schema.org/NewCondition",
                  priceSpecification: { "@type": "UnitPriceSpecification", price: Number(p.price).toFixed(2), priceCurrency: p.currency || "AED", valueAddedTaxIncluded: true },
                  eligibleRegion: { "@type": "Country", name: "AE" },
                  seller: { "@id": `${SITE_URL}/#organization` },
                  // from Website › Settings › Store; nothing is published that the store settings do not state. With charges by emirate
                  // the portal sends the most this product alone costs to deliver anywhere in the UAE
                  shippingDetails: store
                    ? {
                        "@type": "OfferShippingDetails",
                        shippingDestination: { "@type": "DefinedRegion", addressCountry: "AE" },
                        shippingRate: { "@type": "MonetaryAmount", value: (store.zones ? store.deliveryFee : store.freeAbove > 0 && Number(p.price) >= store.freeAbove ? 0 : store.deliveryFee).toFixed(2), currency: p.currency || "AED" },
                      }
                    : undefined,
                  hasMerchantReturnPolicy:
                    store && store.returnDays > 0
                      ? {
                          "@type": "MerchantReturnPolicy",
                          applicableCountry: "AE",
                          returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
                          merchantReturnDays: store.returnDays,
                          // the /returns page: brought back to the Bur Dubai office, no restocking fee
                          returnMethod: "https://schema.org/ReturnInStore",
                          returnFees: "https://schema.org/FreeReturn",
                          merchantReturnLink: `${SITE_URL}/returns`,
                        }
                      : undefined,
                }
              : undefined,
        }}
      />
    </>
  );
}
