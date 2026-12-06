import { SlidersHorizontal, TrendingUp } from "lucide-react";
import Link from "next/link";
import { ShortQuote } from "@/components/quote/short-quote";
import type { SiteBlogFacet, SitePostsResponse, SiteTrending } from "@/lib/contract";
import { cn } from "@/lib/utils";

/**
 * The blog's side columns (owner 2026-12-06): filters on the left, trending searches and a short contact form on the
 * right. Every filter is a plain link to one landing page, never a combination, so search engines only ever see the
 * pages we chose to have.
 */

export type ActiveTerm = { kind: "all" | "category" | "topic" | "brand"; slug: string } | null;

type Facets = NonNullable<SitePostsResponse["facets"]>;

const BRANDS_SHOWN = 8;

function FacetLinks({ items, active, kind }: { items: SiteBlogFacet[]; active: ActiveTerm; kind: "category" | "topic" | "brand" }) {
  return (
    <ul className="grid gap-0.5">
      {items.map((f) => {
        const on = active?.kind === kind && active.slug === f.slug;
        return (
          <li key={f.slug}>
            <Link
              href={f.href}
              aria-current={on ? "page" : undefined}
              className={cn("flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors", on ? "bg-brand-900 font-semibold text-on-brand" : "text-ink hover:bg-surface-soft")}
            >
              <span className="truncate">{f.name}</span>
              <span className={cn("text-xs tabular-nums", on ? "text-on-brand/80" : "text-muted-ink")}>{f.count}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <p className="px-2.5 text-xs font-semibold tracking-[0.12em] text-muted-ink uppercase">{title}</p>
      {children}
    </div>
  );
}

/** The groups themselves, shared by the desktop column and the phone panel. */
function FilterGroups({ facets, active, total }: { facets: Facets; active: ActiveTerm; total: number }) {
  const shown = facets.brands.slice(0, BRANDS_SHOWN);
  const more = facets.brands.slice(BRANDS_SHOWN);
  const activeHidden = more.some((b) => active?.kind === "brand" && active.slug === b.slug);
  return (
    <div className="grid gap-5">
      <Group title="Categories">
        <ul className="grid gap-0.5">
          <li>
            <Link
              href="/blog"
              aria-current={active?.kind === "all" ? "page" : undefined}
              className={cn("flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors", active?.kind === "all" ? "bg-brand-900 font-semibold text-on-brand" : "text-ink hover:bg-surface-soft")}
            >
              All posts <span className={cn("text-xs tabular-nums", active?.kind === "all" ? "text-on-brand/80" : "text-muted-ink")}>{total}</span>
            </Link>
          </li>
        </ul>
        <FacetLinks items={facets.categories} active={active} kind="category" />
      </Group>
      {facets.topics.length > 0 && (
        <Group title="Topics">
          <FacetLinks items={facets.topics} active={active} kind="topic" />
        </Group>
      )}
      {shown.length > 0 && (
        <Group title="Brands">
          <FacetLinks items={shown} active={active} kind="brand" />
          {more.length > 0 && (
            <details open={activeHidden} className="group">
              <summary className="cursor-pointer list-none px-2.5 py-1 text-sm font-semibold text-brand-700 hover:underline">
                <span className="group-open:hidden">More brands ({more.length})</span>
                <span className="hidden group-open:inline">Fewer brands</span>
              </summary>
              <FacetLinks items={more} active={active} kind="brand" />
            </details>
          )}
        </Group>
      )}
    </div>
  );
}

/** Desktop: the left column, pinned while the posts scroll. */
export function FilterSidebar({ facets, active, total }: { facets: Facets; active: ActiveTerm; total: number }) {
  return (
    <aside aria-label="Blog filters" className="hidden lg:block">
      <nav className="sticky top-30 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-card bg-panel p-3">
        <FilterGroups facets={facets} active={active} total={total} />
      </nav>
    </aside>
  );
}

/** Phones and tablets: the categories as a swipe row, and every filter in a fold-out panel (no JavaScript needed). */
export function MobileFilters({ facets, active, total }: { facets: Facets; active: ActiveTerm; total: number }) {
  const chips = [{ slug: "", name: "All", href: "/blog", on: active?.kind === "all" }, ...facets.categories.map((c) => ({ ...c, on: active?.kind === "category" && active.slug === c.slug }))];
  return (
    <div className="grid gap-2 lg:hidden">
      <div className="scroll-row">
        {chips.map((c) => (
          <Link key={c.href} href={c.href} aria-current={c.on ? "page" : undefined} className={cn("inline-flex h-8 items-center rounded-full border px-3.5 text-sm whitespace-nowrap", c.on ? "border-brand-900 bg-brand-900 text-on-brand" : "border-line bg-panel")}>
            {c.name}
          </Link>
        ))}
      </div>
      <details className="rounded-card bg-panel">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold">
          <SlidersHorizontal className="size-4" aria-hidden /> Topics and brands
        </summary>
        <div className="border-t border-line px-2 py-3">
          <FilterGroups facets={facets} active={active} total={total} />
        </div>
      </details>
    </div>
  );
}

export function TrendingBox({ items }: { items: SiteTrending[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="trending-title" className="grid gap-3 rounded-card bg-panel p-4">
      <h2 id="trending-title" className="flex items-center gap-2 font-heading text-base font-semibold text-ink">
        <TrendingUp className="size-4 text-brand-700" aria-hidden /> Trending searches
      </h2>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className="inline-flex rounded-full border border-line px-3 py-1 text-xs text-ink transition-colors hover:border-brand-700 hover:text-brand-700">
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The right column: trending searches, then a short contact form (it asks about this page's subject). */
export function BlogAside({ trending, topic, className }: { trending: SiteTrending[]; topic: string; className?: string }) {
  return (
    <aside aria-label="Trending and contact" className={className}>
      <div className="grid gap-4 xl:sticky xl:top-30">
        <TrendingBox items={trending} />
        <ShortQuote
          variant="sidebar"
          title="Ask our team"
          text="Tell us what you need. We reply with models and B2B pricing, usually within a working day."
          cta="Send"
          topic={topic}
          placeholder="Models, quantities, or a question"
        />
      </div>
    </aside>
  );
}
