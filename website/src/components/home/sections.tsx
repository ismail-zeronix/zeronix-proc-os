import { Briefcase, Building, BuildingComplex, Calculator, Clapperboard, DraftingCompass, GraduationCap, HardHat, Hospital, Hotel, type LucideIcon, Scale, Store, Truck } from "lucide-react";
import Link from "next/link";
import { Action } from "@/components/brand/action";
import { PostGrid } from "@/components/content/post-card";
import type { SiteBrand, SiteHome, SiteIndustryCard, SiteNavLink, SitePostSummary, SiteProductSummary } from "@/lib/contract";
import { SiteIconView } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { type CategoryCardData, CategoryIcons } from "./category-icons";
import { ProductRail } from "./product-rail";
import { ShelfHeading } from "./shelf-heading";

/**
 * Home page sections in the noon.com pattern: the page is light grey and every section is a white panel. On phones a
 * panel runs edge to edge with a small grey gap between panels; from `sm` it is a rounded panel inside the page width.
 */
export function Panel({ children, id, className }: { children: React.ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} className={cn("container-site mt-1.5 scroll-mt-28 sm:mt-3", className)}>
      <div className="-mx-3 bg-panel px-3 py-3 sm:mx-0 sm:rounded-xl sm:px-5 sm:py-5">{children}</div>
    </section>
  );
}

/** "Shop by category" right under the hero: icon circles, no photos. */
export function CategoryTiles({ cards, ctaLabel }: { cards: CategoryCardData[]; ctaLabel: string }) {
  if (!cards.length) return null;
  return (
    <Panel>
      {/* desktop: a plain strip under the banners, as in the reference; phones keep the heading */}
      <div className="lg:hidden">
        <ShelfHeading title="Shop by category" href="/products" linkLabel="View all" />
      </div>
      <CategoryIcons cards={cards} ctaLabel={ctaLabel} />
    </Panel>
  );
}

export function Featured({ featured, products }: { featured: SiteHome["featured"]; products: SiteProductSummary[] }) {
  if (!products.length) return null;
  return (
    <Panel>
      <ShelfHeading title={featured.title} lead={featured.text} href="/products" linkLabel="View all" />
      <ProductRail products={products} label={featured.title} />
    </Panel>
  );
}

/** One category's products as a sideways rail, with "view all" to the category page. */
export function CategoryShelf({ category, products }: { category: SiteNavLink; products: SiteProductSummary[] }) {
  if (!products.length) return null;
  return (
    <Panel>
      <ShelfHeading title={category.name} lead={category.summary} href={`/products/${category.slug}`} linkLabel="View all" />
      <ProductRail products={products} label={category.name} />
    </Panel>
  );
}

/** Lucide line icon per industry slug (owner, 2026-11-29): white strokes, the last detail drawn in lime. */
const INDUSTRY_ICONS: Record<string, LucideIcon> = {
  "real-estate": BuildingComplex,
  "architecture-design": DraftingCompass,
  "engineering-construction": HardHat,
  legal: Scale,
  healthcare: Hospital,
  "finance-accounting": Calculator,
  education: GraduationCap,
  hospitality: Hotel,
  "logistics-trading": Truck,
  "media-production": Clapperboard,
  retail: Store,
  "corporate-offices": Building,
};

/**
 * Industries as Deep Purple icon tiles (owner 2026-11-29): white line icon with one lime detail and a white bold name.
 * Phones: a two-row strip that swipes sideways; tablets four across; desktop six across (two rows of twelve). It sits
 * where the IT services cards used to be.
 */
export function Industries({ industries }: { industries: SiteIndustryCard[] }) {
  if (!industries.length) return null;
  return (
    <Panel id="industries">
      <ShelfHeading title="Shop by industry" lead="IT matched to the way each kind of business works." href="/industries" linkLabel="View all" />
      <ul className="-mx-3 grid auto-cols-[23%] grid-flow-col grid-rows-2 gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:grid-flow-row sm:grid-cols-4 sm:grid-rows-none sm:gap-3 sm:overflow-visible sm:px-0 lg:grid-cols-6 [&::-webkit-scrollbar]:hidden">
        {industries.slice(0, 12).map((x) => {
          const Glyph = INDUSTRY_ICONS[x.slug] ?? Briefcase;
          return (
            <li key={x.slug}>
              <Link
                href={`/industries/${x.slug}`}
                className="group flex aspect-square flex-col items-center justify-center gap-1 rounded-lg bg-brand-950 p-1.5 text-center text-white transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-band-soft hover:shadow-lift sm:aspect-[1.1/1] sm:gap-2.5 sm:rounded-2xl sm:p-3 lg:aspect-[1.35/1]"
              >
                <Glyph aria-hidden strokeWidth={1.5} className="size-5 text-white transition-transform duration-200 group-hover:scale-110 sm:size-9 lg:size-10 [&>*:last-child]:stroke-highlight" />
                <span className="line-clamp-2 text-[0.625rem] leading-tight font-semibold sm:text-[0.8125rem] sm:font-bold lg:text-sm">{x.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** A slim green banner for ready-to-work bundles. */
export function BundlesBand({ bundles }: { bundles: SiteHome["bundles"] }) {
  if (!bundles.title) return null;
  return (
    <section className="container-site mt-1.5 sm:mt-3">
      <div className="mark-corner flex flex-col gap-2.5 rounded-xl bg-band px-4 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold sm:text-xl">{bundles.title}</h2>
          {bundles.text && <p className="mt-0.5 text-sm text-white/85">{bundles.text}</p>}
        </div>
        {bundles.cta && (
          <Action href={bundles.href || "/quote"} variant="light" className="self-start sm:self-auto" track="home-bundles">
            {bundles.cta}
          </Action>
        )}
      </div>
    </section>
  );
}

/**
 * The way in for bulk, reseller and export buyers: a deep purple band to /wholesale with the live size of the list
 * (supplier stock of the last 14 days) when there is one.
 */
export function WholesaleBand({ count }: { count: number }) {
  return (
    <section className="container-site mt-1.5 sm:mt-3">
      <div className="mark-corner grid gap-2 rounded-xl bg-band px-3.5 py-3 text-white sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6 sm:px-7 sm:py-6">
        <div className="min-w-0">
          <p className="text-[0.625rem] font-semibold tracking-[0.08em] text-highlight uppercase sm:text-[0.6875rem]">Wholesale &amp; export</p>
          <h2 className="mt-0.5 text-[0.9375rem] font-semibold sm:mt-1 sm:text-2xl">Buying 10, 100 or a container load?</h2>
          <p className="mt-0.5 line-clamp-2 max-w-2xl text-xs text-white/85 sm:mt-1 sm:line-clamp-none sm:text-sm">
            {count > 0 ? `${count} products on today's wholesale list` : "See today's wholesale list"}: laptops, desktops, monitors and networking from UAE stock, with
            trade prices for resellers, companies and overseas buyers.
          </p>
        </div>
        <Action href="/wholesale" variant="light" className="h-8 justify-self-start px-3 text-xs sm:h-11 sm:justify-self-auto sm:px-5 sm:text-sm" track="home-wholesale">
          See the wholesale list
        </Action>
      </div>
    </section>
  );
}

/** B2B buying in three steps, so a first-time company buyer knows what happens after they ask. */
export function HowItWorks({ ctaLabel }: { ctaLabel: string }) {
  const steps = [
    { title: "Tell us what you need", text: "Send a quote list, part numbers or just the team size and the work they do." },
    { title: "Get B2B pricing", text: "A written quote with UAE stock, warranty details and a VAT invoice." },
    { title: "Delivered and set up", text: "Delivery across the UAE, with setup and ongoing support if you want it." },
  ];
  return (
    <Panel>
      <div className="grid gap-4 lg:grid-cols-[1fr_2.4fr] lg:items-center lg:gap-10">
        <div className="grid gap-2 sm:gap-3">
          <h2 className="text-h2 text-ink">How B2B buying works</h2>
          <p className="text-sm text-muted-ink">Three steps from a question to working devices on every desk.</p>
          <Action href="/quote" variant="dark" className="mt-1 justify-self-start" track="home-steps">
            {ctaLabel}
          </Action>
        </div>
        <ol className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-2.5 rounded-lg bg-surface-soft p-3 sm:grid sm:content-start sm:gap-2 sm:p-4">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-900 text-sm font-semibold text-on-brand">{i + 1}</span>
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold text-ink">{s.title}</span>
                <span className="text-[0.8125rem] text-muted-ink sm:text-sm">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}

/** The latest buying guides: the content that answers "which laptop for my team". */
export function LatestGuides({ posts }: { posts: SitePostSummary[] }) {
  if (!posts.length) return null;
  return (
    <Panel>
      <ShelfHeading title="Buying guides" lead="Plain-English advice on choosing IT for your kind of business." href="/guides" linkLabel="View all" />
      <PostGrid posts={posts.slice(0, 3)} />
    </Panel>
  );
}

/** The newest blog posts (owner 2026-12-02): three cards and a "View more" link to /blog. */
export function LatestPosts({ posts }: { posts: SitePostSummary[] }) {
  if (!posts.length) return null;
  return (
    <Panel>
      <ShelfHeading title="From the blog" lead="Practical notes on buying, running and exporting business IT from Dubai." href="/blog" linkLabel="View more" />
      <PostGrid posts={posts.slice(0, 3)} />
    </Panel>
  );
}

/**
 * Why buy here: the reasons as icon rows and the key numbers in green. A number about brands is the real count of
 * published brands, so it never disagrees with the brand list.
 */
export function WhyUs({ brand, home, brandCount = 0 }: { brand: SiteBrand; home: SiteHome; brandCount?: number }) {
  if (!home.reasons.length && !home.stats.length) return null;
  return (
    <Panel>
      <h2 className="text-h2 text-ink">Why {brand.name}</h2>
      {home.reasons.length > 0 && (
        <ul className="mt-3 grid gap-2.5 sm:mt-4 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          {home.reasons.map((r) => (
            <li key={r.title} className="flex gap-2.5 rounded-lg bg-surface-soft p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-900">
                <SiteIconView name={r.icon} className="size-4" strokeWidth={2} />
              </span>
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold text-ink">{r.title}</span>
                <span className="text-xs leading-relaxed text-muted-ink">{r.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {home.stats.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
          {home.stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted-ink">{s.label}</dt>
              <dd className="font-heading text-xl font-bold tracking-tight text-brand-900 sm:text-3xl">{brandCount > 0 && /\bbrands?\b/i.test(s.label) ? String(brandCount) : s.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

/** Brands as name tiles (no trademark artwork): a sideways row on phones, a wrapped row on desktop. */
export function Brands({ brands }: { brands: SiteNavLink[] }) {
  if (!brands.length) return null;
  return (
    <Panel>
      <ShelfHeading title="Shop by brand" href="/products" linkLabel="View all" />
      <ul className="scroll-row lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
        {brands.map((b) => (
          <li key={b.slug}>
            <Link href={`/brands/${b.slug}`} className="grid h-10 min-w-20 place-items-center rounded-lg border border-line px-3 font-heading text-sm font-semibold tracking-tight text-ink transition-colors hover:border-brand-900 hover:text-brand-900 sm:h-14 sm:min-w-32 sm:text-base">
              {b.name}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
