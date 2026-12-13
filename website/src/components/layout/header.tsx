import { ChevronDown, MapPin, MessageCircle, Phone, Search } from "lucide-react";
import Link from "next/link";
import { Logo, LogoMark } from "@/components/brand/logo";
import { AccountLink, CartLink } from "@/components/store/cart-buttons";
import { DeliverTo } from "./deliver-to";
import { getCategory } from "@/lib/api";
import type { SiteBrand, SiteHome, SiteNavLink, SiteNavResponse } from "@/lib/contract";
import { GAMES, GAMING_CATEGORIES, gamePath, isGamingNav } from "@/lib/gaming";
import { loadGamingPcs } from "@/lib/gaming-pcs";
import { formatPrice } from "@/lib/price";
import { MobileNav } from "./mobile-nav";
import { CategoryNav, type MenuEntry } from "./category-nav";

const digits = (v: string) => v.replace(/[^\d+]/g, "");

/** The thin light strip above the desktop header: where we are, a few short links, phone, WhatsApp, quote. */
function TopBar({ brand, links }: { brand: SiteBrand; links: SiteHome["topLinks"] }) {
  const place = brand.address.split(",").slice(0, 2).join(",").trim();
  return (
    <div className="hidden bg-top-strip text-xs text-white/70 lg:block">
      <div className="container-site flex h-7 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {place && (
            <span className="inline-flex items-center gap-1.5 truncate">
              <MapPin className="size-3.5 shrink-0 text-highlight" /> {place}
            </span>
          )}
          <ul className="hidden items-center gap-4 md:flex">
            {links.map((l) => (
              <li key={l.href} className="before:mr-4 before:text-white/25 before:content-['|']">
                <Link href={l.href} className="transition-colors hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {brand.phone && (
            <a href={`tel:${digits(brand.phone)}`} className="inline-flex items-center gap-1.5 transition-colors hover:text-white" data-track="topbar-phone">
              <Phone className="size-3.5 text-highlight" /> {brand.phone}
            </a>
          )}
          {brand.whatsapp && (
            <a href={`https://wa.me/${digits(brand.whatsapp).replace(/^\+/, "")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-white" data-track="topbar-whatsapp">
              <MessageCircle className="size-3.5 text-highlight" /> <span className="hidden sm:inline">WhatsApp</span>
            </a>
          )}
          <Link href="/quote" className="hidden h-5.5 items-center rounded-md bg-highlight px-2.5 text-[0.6875rem] font-semibold text-brand-950 transition-colors hover:bg-band-btn-hover sm:inline-flex">
            Get a quote
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Desktop product search (a plain form: works before any script loads): a bordered field with a category picker
 * (?in=laptops) and a violet search button. Phones get a search icon in the header and the field on /search.
 */
function SearchBox({ categories, className }: { categories?: SiteNavLink[]; className?: string }) {
  return (
    <form action="/search" role="search" className={className}>
      <div className="flex h-11 items-center rounded-lg border border-line bg-panel transition-shadow focus-within:border-brand-900 focus-within:ring-2 focus-within:ring-surface">
        {categories && categories.length > 1 && (
          <label className="relative flex h-full shrink-0 items-center border-r border-line">
            <span className="sr-only">Search in</span>
            <select name="in" defaultValue="" className="h-full max-w-40 appearance-none rounded-l-lg bg-transparent pr-8 pl-4 text-[0.8125rem] font-medium text-ink outline-none">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 size-3.5 text-muted-ink" />
          </label>
        )}
        <label className="relative flex h-full min-w-0 flex-1 items-center">
          <span className="sr-only">Search products</span>
          <input type="search" name="q" required placeholder="Search laptops, desktops, components and more…" className="h-full w-full min-w-0 bg-transparent px-4 text-sm text-ink outline-none placeholder:text-muted-ink" />
          <button type="submit" aria-label="Search" className="-mr-px grid h-[calc(100%+2px)] w-14 shrink-0 place-items-center rounded-r-lg bg-brand-900 text-on-brand transition-colors hover:bg-brand-800">
            <Search className="size-5" strokeWidth={2} />
          </button>
        </label>
      </div>
    </form>
  );
}


/** The category bar's data: one entry per product category (brands as sub-items, a few products), IT services and industries. */
async function menuEntries(nav: SiteNavResponse, home: SiteHome, ctaLabel: string): Promise<MenuEntry[]> {
  // gaming categories live under the one highlighted Gaming entry, not beside the business ones
  const business = nav.categories.filter((c) => !isGamingNav(c));
  const gamingLive = nav.categories.filter(isGamingNav);
  const [pages, builds] = await Promise.all([
    Promise.all(business.map((c) => getCategory(c.slug).catch(() => null))),
    gamingLive.some((c) => c.slug === "gaming-pcs") ? loadGamingPcs() : null,
  ]);
  const gaming: MenuEntry[] = gamingLive.length
    ? [
        {
          key: "gaming",
          label: "Gaming",
          href: "/gaming",
          icon: "",
          highlight: true,
          summary: "Gaming PCs built and tested in Dubai, gaming laptops, monitors and gear.",
          linksTitle: "Shop gaming",
          links: [
            { href: "/gaming", label: "Gaming PCs", hint: "Every build, cheapest first" },
            { href: "/gaming/gta-6-pc", label: "GTA VI Ready PCs", hint: "Predicted requirements" },
            ...GAMING_CATEGORIES.filter((g) => gamingLive.some((c) => c.slug === g.slug)).map((g) => ({ href: `/products/${g.slug}`, label: g.name, icon: gamingLive.find((c) => c.slug === g.slug)?.icon || undefined })),
            ...GAMES.filter((g) => !g.predicted)
              .slice(0, 4)
              .map((g) => ({ href: gamePath(g), label: `${g.title.split(":")[0]} PC`, hint: "PC requirements" })),
          ],
          products: (builds?.products ?? [])
            .slice(0, 3)
            .map((p) => ({ href: `/products/${p.categorySlug}/${p.slug}`, name: p.name.split(" – ")[0], price: formatPrice(p.price, p.currency), image: p.image?.src ?? null })),
          promo: { title: "Need a higher spec?", text: "Tell us your games and budget and we build it for you.", href: "/gaming", cta: "See gaming PCs" },
        },
      ]
    : [];
  const cats: MenuEntry[] = business.map((c, i) => {
    const page = pages[i];
    return {
      key: `cat-${c.slug}`,
      label: c.name,
      href: `/products/${c.slug}`,
      icon: c.icon || "package",
      summary: c.summary,
      linksTitle: "Shop by brand",
      links: [
        { href: `/products/${c.slug}`, label: `All ${c.name}`, hint: "See everything in this range" },
        ...(page?.brands ?? []).map((b) => ({ href: `/products/${c.slug}?brand=${b.slug}`, label: b.name, hint: `${b.count} model${b.count === 1 ? "" : "s"}` })),
      ],
      products: (page?.products ?? [])
        .filter((p) => p.image)
        .slice(0, 3)
        .map((p) => ({ href: `/products/${p.categorySlug}/${p.slug}`, name: p.name, price: formatPrice(p.price, p.currency), image: p.image?.src ?? null })),
      promo: { title: "Buying in volume?", text: "Corporate pricing, VAT invoices and delivery across the Emirates.", href: "/quote", cta: ctaLabel },
    };
  });
  const more: MenuEntry[] = [];
  if (home.services.length)
    more.push({ key: "services", label: "IT services", href: "/services", icon: "layers", summary: "Network, security, support and office setup by one team.", linksTitle: "Services", links: home.services.map((s) => ({ href: s.href, label: s.label, icon: s.icon })), promo: { title: "Setting up an office?", text: "Planned and installed by one team.", href: "/quote?topic=office", cta: ctaLabel } });
  if (nav.industries.length)
    more.push({ key: "industries", label: "Industries", href: "/industries", icon: "building", summary: "IT matched to the way each kind of business works.", linksTitle: "IT by industry", links: nav.industries.map((x) => ({ href: `/industries/${x.slug}`, label: x.name, icon: x.icon || undefined })), promo: { title: "Not sure what fits?", text: "Tell us what your team does; we shortlist UAE models.", href: "/quote", cta: ctaLabel } });
  return [...gaming, ...cats, ...more];
}

/**
 * Store header (owner 2026-11-29). Phones: one Deep Purple bar (menu, the white logo, account and cart icons); search
 * is in the app tab bar. Desktop: a Deep Purple bar (logo, wide search, account, cart) and the white
 * category bar with mega menus. On desktop only the category bar stays at the top (owner 2026-11-29); the top strip
 * and the purple bar scroll away, and the logo mark and cart slide into the pinned bar. Phones keep the purple bar.
 */
export async function Header({ brand, home, nav }: { brand: SiteBrand; home: SiteHome; nav: SiteNavResponse }) {
  const entries = await menuEntries(nav, home, brand.ctaLabel);
  return (
    <>
      <TopBar brand={brand} links={home.topLinks} />
      <header className="sticky top-0 z-30 bg-brand-950 text-white lg:static">
        <div className="container-site flex h-12 items-center gap-1 sm:h-14 lg:hidden">
          <MobileNav nav={nav} services={home.services} ctaLabel={brand.ctaLabel} />
          <Logo size="sm" onDark className="ml-0.5" />
          <div className="ml-auto flex items-center">
            <DeliverTo onDark compact />
            <AccountLink onDark />
            <CartLink onDark />
          </div>
        </div>

        <div className="container-site hidden h-[4.5rem] items-center gap-6 lg:flex xl:gap-8">
          <Logo onDark tagline="Business IT · UAE" />
          <SearchBox categories={nav.categories} className="flex-1" />
          <div className="ml-auto flex items-center gap-1">
            <DeliverTo onDark />
            <AccountLink onDark />
            <CartLink onDark />
          </div>
        </div>
      </header>
      <CategoryNav
        entries={entries}
        start={
          <Link href="/" aria-label="ZeronixTech home" className="rounded-lg transition-transform hover:scale-105">
            <LogoMark className="h-7 w-auto" />
          </Link>
        }
        end={<CartLink compact />}
      />
    </>
  );
}
