import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Action, Tag } from "@/components/brand/action";
import { ProductCard } from "@/components/brand/cards";
import { GRID_COLS } from "@/components/brand/skeleton";
import { Photo } from "@/components/brand/photo";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { SiteFaqItem, SiteProductSummary } from "@/lib/contract";
import { cardBadges, savingPercent } from "@/lib/badges";
import { formatPrice } from "@/lib/price";
import { SITE_URL } from "@/lib/defaults";
import { cn } from "@/lib/utils";

/** Pieces every catalog page shares (BRAND.md components, nothing one-off). */

/** Structured data for search engines. `<` is escaped so text from the catalog can never close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export type Crumb = { href: string; label: string };

export function Breadcrumbs({ items, onDark = false }: { items: Crumb[]; onDark?: boolean }) {
  const all = [{ href: "/", label: "Home" }, ...items];
  return (
    <>
      <nav aria-label="Breadcrumb">
        <ol className={cn("flex flex-wrap items-center gap-1 text-xs sm:text-sm", onDark ? "text-white/60" : "text-muted-ink")}>
          {all.map((c, i) => (
            <li key={c.href} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3.5 opacity-60" aria-hidden />}
              {i === all.length - 1 ? (
                <span aria-current="page" className={onDark ? "text-white" : "text-ink"}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="hover:underline">
                  {c.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: all.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${SITE_URL}${c.href}` })),
        }}
      />
    </>
  );
}

/**
 * Header of an inner page: a surface frame with breadcrumbs, tag, title and lead, and a photo on the right when there is
 * one (or a labelled slot when `photoSubject` is given). `mosaic`: four product pictures on white tiles instead, for a
 * category that has no photo of its own.
 */
export function PageHero({
  crumbs,
  tag,
  title,
  lead,
  photo,
  photoSubject,
  mosaic,
  actions,
}: {
  crumbs: Crumb[];
  tag?: string;
  title: string;
  lead?: string;
  photo?: string;
  photoSubject?: string;
  mosaic?: string[];
  actions?: React.ReactNode;
}) {
  const tiles = !photo && mosaic && mosaic.length >= 4 ? mosaic.slice(0, 4) : null;
  const withPhoto = Boolean(photo || photoSubject || tiles);
  return (
    <section className="frame mt-2 bg-surface">
      <div className={cn("container-site grid gap-4 py-4 sm:gap-6 sm:py-8", withPhoto && "items-center lg:grid-cols-[1.4fr_1fr]")}>
        <div className="grid content-start gap-2 sm:gap-4">
          <Breadcrumbs items={crumbs} />
          {tag && <Tag className="hidden sm:inline-flex">{tag}</Tag>}
          <h1 className="text-h1 text-ink">{title}</h1>
          {lead && <p className="line-clamp-2 max-w-xl text-lead text-muted-ink sm:line-clamp-none">{lead}</p>}
          {actions && <div className="mt-1 flex flex-wrap gap-2 sm:mt-0 sm:gap-3">{actions}</div>}
        </div>
        {tiles ? (
          <div className="hidden grid-cols-4 gap-2 lg:grid">
            {tiles.map((src, i) => (
              <Photo key={src} src={src} subject={title} ratio="1:1" sizes="120px" className="rounded-inner bg-panel [&_img]:object-contain [&_img]:p-2" />
            ))}
          </div>
        ) : (
          withPhoto && (
            <div className="hidden lg:block">
              <Photo src={photo} subject={photoSubject ?? title} ratio="21:9" sizes="40vw" className="rounded-card" />
            </div>
          )
        )}
      </div>
    </section>
  );
}

export function ProductTile({ p, label }: { p: SiteProductSummary; label?: string }) {
  return (
    <div className="relative h-full">
      <ProductCard href={`/products/${p.categorySlug}/${p.slug}`} brand={p.brand || p.category} name={p.name} specs={p.keySpecs} photo={p.image?.src} price={formatPrice(p.price, p.currency)} was={formatPrice(p.compareAtPrice, p.currency)} buy={p.price} mpn={p.mpn} stock={p.availability} badges={cardBadges(p, label)} rating={p.rating} save={savingPercent(p.price, p.compareAtPrice)} />
    </div>
  );
}

export function ProductGrid({ products, labels, cols = GRID_COLS }: { products: SiteProductSummary[]; labels?: Record<string, string>; cols?: string }) {
  return (
    <div className={cols}>
      {products.map((p) => (
        <ProductTile key={p.slug} p={p} label={labels?.[p.slug]} />
      ))}
    </div>
  );
}

/** Questions as an accordion, plus FAQPage data for Google. */
export function Faq({ items, title = "Questions we get asked" }: { items: SiteFaqItem[]; title?: string }) {
  if (!items.length) return null;
  return (
    <section className="container-site grid gap-3 py-5 sm:gap-4 sm:py-10 lg:grid-cols-[1fr_2fr] lg:gap-8">
      {/* the left column (owner 2026-11-29): the heading, a large faded "FAQ" and where to ask anything else */}
      <div className="relative grid content-start gap-3 lg:sticky lg:top-24 lg:self-start">
        <h2 className="text-h2">{title}</h2>
        <span aria-hidden className="pointer-events-none hidden font-heading text-[7.5rem] leading-[0.85] font-bold tracking-[-0.06em] text-brand-900/[0.07] select-none lg:block xl:text-[9rem]">
          FAQ
        </span>
        <div className="hidden gap-2 rounded-card bg-surface-soft p-4 lg:grid">
          <p className="text-sm font-semibold text-ink">Still have a question?</p>
          <p className="text-xs text-muted-ink">Our team answers on chat, WhatsApp or the phone, usually within minutes in working hours.</p>
          <Link href="/contact" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-brand-900 hover:underline">
            Contact the team <ChevronRight className="size-4" />
          </Link>
        </div>
      </div>
      <Accordion className="rounded-card border border-line/70 bg-panel px-4 sm:px-5">
        {items.map((f, i) => (
          <AccordionItem key={f.q} value={`q${i}`}>
            <AccordionTrigger className="py-3 text-[0.8125rem] font-semibold sm:py-3.5 sm:text-[0.9375rem]">{f.q}</AccordionTrigger>
            <AccordionContent className="pb-3 text-[0.8125rem] text-muted-ink sm:pb-4 sm:text-sm">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
    </section>
  );
}

/** The B2B action strip at the end of catalog pages: navy frame, the action already filled in for this page. */
export function CtaStrip({ title, text, quoteHref, label }: { title: string; text: string; quoteHref: string; label: string }) {
  return (
    <section className="frame mark-corner mb-4 bg-band text-white">
      <div className="container-site flex flex-col gap-3 py-5 sm:gap-5 sm:py-10 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-h2 text-white">{title}</h2>
          <p className="mt-1 text-[0.8125rem] text-white/85 sm:mt-2 sm:text-base">{text}</p>
        </div>
        <Action href={quoteHref} size="lg" variant="light" track="cta-strip">
          {label}
        </Action>
      </div>
    </section>
  );
}

/** The quote form's link, filled in with what the visitor was looking at (WEBSITE-PLAN.md section 7). */
export function quoteLink(p: { industry?: string; product?: string; category?: string }) {
  const q = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])));
  return `/quote${q.size ? `?${q}` : ""}`;
}
