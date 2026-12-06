import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Action, SectionHeading } from "@/components/brand/action";
import { DarkCard } from "@/components/brand/cards";
import { CtaStrip, Faq, JsonLd, PageHero, ProductGrid, quoteLink } from "@/components/catalog/page-parts";
import { ChipLinks } from "@/components/catalog/seo-blocks";
import { getIndustries, getIndustry, getPosts, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

const RELATED_COLS = "grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4";

export async function generateMetadata({ params }: PageProps<"/industries/[slug]">): Promise<Metadata> {
  const x = await getIndustry((await params).slug);
  if (!x) return {};
  return {
    title: fitTitle(x.seo.title || `${x.heroTitle || `IT for ${x.name}`} in the UAE`),
    description: x.seo.description || x.summary,
    alternates: { canonical: `/industries/${x.slug}` },
  };
}

/**
 * Industry hub (owner 2026-12-03): no hero picture; the long buying guide first, a quote band in between, setups by
 * role, a short related-products grid with "View more" links into the categories, guides, FAQ, other industries.
 */
export default async function IndustryPage({ params }: PageProps<"/industries/[slug]">) {
  const slug = (await params).slug;
  const [x, { brand }, posts, all] = await Promise.all([getIndustry(slug), getSettings(), getPosts({ industry: slug }), getIndustries()]);
  if (!x) notFound();
  const quote = quoteLink({ industry: x.slug });
  const name = x.name.toLowerCase();
  const related = x.products.slice(0, 8);
  const labels = Object.fromEntries(related.filter((p) => p.label).map((p) => [p.slug, p.label]));
  const categories = (x.categories ?? []).filter((c) => c.count > 0);
  const guides = posts.posts.filter((p) => p.type !== "page").slice(0, 6);
  const others = all.industries.filter((i) => i.slug !== x.slug);

  return (
    <>
      <PageHero
        crumbs={[
          { href: "/industries", label: "Industries" },
          { href: `/industries/${x.slug}`, label: x.name },
        ]}
        tag="Industry"
        title={x.heroTitle || `IT for ${name} teams in the UAE`}
        lead={x.summary}
        actions={
          <>
            <Action href={quote} size="lg">
              {brand.ctaLabel}
            </Action>
            {related.length > 0 && (
              <Action href="#models" size="lg" variant="outline" arrow={false}>
                See the models
              </Action>
            )}
          </>
        }
      />

      {(x.introHtml || x.painPoints.length > 0) && (
        <section className="container-site grid gap-6 py-6 sm:py-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
          {x.introHtml && (
            <div
              className="prose prose-base max-w-none prose-headings:font-heading prose-headings:font-semibold prose-h2:mt-8 prose-h2:text-h2 prose-h3:text-h3 prose-a:font-semibold prose-a:text-brand-700 prose-table:text-sm [&>h2:first-child]:mt-0"
              dangerouslySetInnerHTML={{ __html: x.introHtml }}
            />
          )}
          <aside className="grid content-start gap-4 lg:sticky lg:top-30 lg:self-start">
            {x.painPoints.length > 0 && (
              <div className="rounded-card bg-panel p-5 sm:p-6">
                <h2 className="text-lg font-semibold">What slows {name} teams down</h2>
                <ul className="mt-4 grid gap-3">
                  {x.painPoints.map((p) => (
                    <li key={p} className="flex gap-3 text-sm">
                      <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-cta" />
                      <span className="text-muted-ink">{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="grid gap-3 rounded-card border border-line/70 bg-surface-soft p-5 sm:p-6">
              <p className="font-semibold text-ink">Get a shortlist for your team</p>
              <p className="text-sm text-muted-ink">Tell us the head count and the roles. We reply with matched models and B2B pricing, usually within a working day.</p>
              <Action href={quote} track="industry-aside">
                {brand.ctaLabel}
              </Action>
            </div>
          </aside>
        </section>
      )}

      <CtaStrip
        title={`Planning a ${name} roll-out?`}
        text="Send the number of users and what they run. You get one standard per role, a VAT invoice and delivery anywhere in the UAE."
        quoteHref={quote}
        label={brand.ctaLabel}
      />

      {x.roles.length > 0 && (
        <section className="frame mark-corner bg-band py-8 sm:py-10">
          <div className="container-site">
            <SectionHeading onDark rule tag="Setups by role" title={`What each role in ${name} needs`} />
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {x.roles.map((r) => (
                <div key={r.role} className="reveal">
                  <DarkCard icon={x.icon || "briefcase"} title={r.role} text={r.needs} />
                  {r.categories.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 px-1">
                      {r.categories.map((c) => (
                        <Link key={c.slug} href={`/products/${c.slug}`} className="rounded-full border border-white/20 px-3 py-1 text-xs text-white/80 hover:border-white hover:text-white">
                          {c.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {(related.length > 0 || categories.length > 0) && (
        <section id="models" className="container-site scroll-mt-32 py-8 sm:py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SectionHeading tag="Related products" title={`Popular with ${name} teams`} lead="UAE stock with local warranty. Prices on request for your quantity." />
            {categories[0] && (
              <Action href={`/products/${categories[0].slug}`} variant="outline" arrow={false} className="hidden sm:inline-flex">
                View more
              </Action>
            )}
          </div>
          {related.length > 0 && (
            <div className="mt-5">
              <ProductGrid products={related} labels={labels} cols={RELATED_COLS} />
            </div>
          )}
          {categories.length > 0 && (
            <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map((c) => (
                <Link key={c.slug} href={`/products/${c.slug}`} className="group flex items-center justify-between gap-3 rounded-card border border-line/70 bg-panel px-4 py-3 hover:border-brand-700/40">
                  <span className="grid">
                    <span className="text-sm font-semibold text-ink">{c.name}</span>
                    <span className="text-xs text-muted-ink">View all {c.count} models</span>
                  </span>
                  <ChevronRight className="size-4 text-muted-ink transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {guides.length > 0 && (
        <section className="container-site pb-6 sm:pb-10">
          <h2 className="text-h2">Buying guides for {name}</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
            {guides.map((g) => (
              <Link key={g.slug} href={g.path} className="group grid content-start gap-1 rounded-card border border-line/70 bg-panel p-4 hover:border-brand-700/40">
                <span className="text-sm font-semibold text-ink group-hover:text-brand-700">{g.title}</span>
                {g.excerpt && <span className="line-clamp-2 text-xs text-muted-ink">{g.excerpt}</span>}
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                  Read the guide <ChevronRight className="size-3.5" aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Faq items={x.faq} />

      {others.length > 0 && (
        <section className="container-site pb-6 sm:pb-8">
          <ChipLinks label="Other industries we equip" items={others.map((i) => ({ href: `/industries/${i.slug}`, label: i.name }))} />
        </section>
      )}

      <CtaStrip title={`Equipping a ${name} team?`} text="Tell us how many people and which roles. We reply with a shortlist and B2B pricing, usually within a working day." quoteHref={quote} label={brand.ctaLabel} />

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: x.heroTitle || x.name,
          description: x.seo.description || x.summary,
          url: `${SITE_URL}/industries/${x.slug}`,
          ...(related.length
            ? { mainEntity: { "@type": "ItemList", itemListElement: related.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${p.categorySlug}/${p.slug}`, name: p.name })) } }
            : {}),
        }}
      />
    </>
  );
}
