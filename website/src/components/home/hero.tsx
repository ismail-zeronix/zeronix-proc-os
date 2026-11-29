import { MessageCircle } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import type { SiteBrand, SiteHome, SiteProductSummary } from "@/lib/contract";
import { SiteIconView } from "@/lib/icons";
import { formatPrice } from "@/lib/price";
import { cn } from "@/lib/utils";

/**
 * Home hero: the owner's five finished banners. Desktop: three tall banners and two stacked wide ones. Phones and
 * tablets: two swipe rows (tall, then wide).
 */

/** The newest pictured products, priced first: the home page keeps them out of the banners and the featured row. */
export function heroPicks(products: SiteProductSummary[]) {
  return products
    .filter((p) => p.image)
    .sort((a, b) => Number(Boolean(formatPrice(b.price))) - Number(Boolean(formatPrice(a.price))))
    .slice(0, 3);
}

/**
 * The hero banners (owner 2026-11-29): finished artwork with the words and button drawn in, so each banner is one
 * picture and one link. The alt text repeats the words on the picture. Files: public/images/hero-banners/zeronix-0*
 * (WebP, from the owner's PNGs in content/images/originals/hero-banners).
 */
interface BannerSpec {
  key: string;
  href: string;
  src: string;
  /** The picture's own size: the layout keeps this shape so the drawn-in words are never cropped. */
  w: number;
  h: number;
  alt: string;
}
const TALL: BannerSpec[] = [
  { key: "laptops", href: "/products/laptops", src: "/images/hero-banners/zeronix-01-business-laptops.webp", w: 497, h: 732, alt: "Business laptops. Ready for work. Reliable, high-performance laptops for modern business. Explore laptops" },
  { key: "gaming", href: "/gaming", src: "/images/hero-banners/zeronix-02-gaming-pcs.webp", w: 700, h: 1050, alt: "Gaming PC. Custom high-performance PCs for gaming, streaming and creative work. Explore gaming PCs" },
  { key: "workstations", href: "/products/workstations", src: "/images/hero-banners/zeronix-03-workstations.webp", w: 466, h: 732, alt: "Power for big ideas. High-performance workstations and servers for demanding workloads. Workstations" },
];
const SIDE: BannerSpec[] = [
  { key: "networking", href: "/services/networking-wifi", src: "/images/hero-banners/zeronix-04-networking.webp", w: 552, h: 343, alt: "Stay connected. Stay ahead. Secure, reliable and scalable network infrastructure. Networking" },
  { key: "security", href: "/services/cctv-surveillance", src: "/images/hero-banners/zeronix-05-security-access.webp", w: 552, h: 372, alt: "Smarter security starts here. CCTV, access control and integrated security systems. CCTV and access" },
];

/** One banner: the whole picture is the link; a slight lift on hover. */
function Banner({ b, sizes, priority = false, className }: { b: BannerSpec; sizes: string; priority?: boolean; className?: string }) {
  return (
    <Link href={b.href} data-track={`home-banner-${b.key}`} className={cn("group relative block overflow-hidden rounded-2xl bg-panel transition-shadow duration-300 hover:shadow-lift", className)}>
      <Image
        src={b.src}
        alt={b.alt}
        fill
        sizes={sizes}
        quality={75}
        priority={priority}
        className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
      />
    </Link>
  );
}

export function Hero({ brand }: { brand: SiteBrand }) {
  // phones and tablets: two swipe rows of even height, the tall banners and then the wide ones; each banner is as
  // wide as its own shape at that height, so nothing is cropped (the next one peeks in at the edge)
  const row = "-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-3 px-3 [scrollbar-width:none] sm:-mx-5 sm:scroll-px-5 sm:px-5 lg:hidden [&::-webkit-scrollbar]:hidden";

  return (
    <section className="container-site pt-2 sm:pt-3 lg:pt-4">
      {/* phones (owner 2026-11-29): hidden from view, kept for screen readers and search (it holds the page's h1) */}
      <div className="sr-only lg:not-sr-only lg:mb-3 lg:flex lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-2 lg:rounded-xl lg:bg-panel lg:px-5 lg:py-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-base font-semibold text-ink sm:text-lg">Business IT supplier in Dubai, UAE</h1>
          <p className="text-sm text-muted-ink">{brand.subline}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/quote" data-track="home-hero-quote" className="inline-flex h-10 items-center rounded-full bg-cta px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-cta-strong">
            {brand.ctaLabel || "Get B2B pricing"}
          </Link>
          {brand.whatsapp && (
            <a
              href={`https://wa.me/${brand.whatsapp.replace(/\D/g, "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-semibold hover:border-brand-700/40"
            >
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
        </div>
      </div>

      <div className={row}>
        {TALL.map((b, i) => (
          <div key={b.key} className="h-[20.5rem] shrink-0 snap-start sm:h-[24rem]" style={{ aspectRatio: `${b.w} / ${b.h}` }}>
            <Banner b={b} sizes="(min-width: 640px) 260px, 225px" priority={i === 0} className="h-full" />
          </div>
        ))}
      </div>
      <div className={cn(row, "mt-2")}>
        {SIDE.map((b) => (
          <div key={b.key} className="h-[13rem] shrink-0 snap-start sm:h-[15rem]" style={{ aspectRatio: `${b.w} / ${b.h}` }}>
            <Banner b={b} sizes="(min-width: 640px) 390px, 335px" className="h-full" />
          </div>
        ))}
      </div>

      {/* desktop: three tall banners and two stacked wide ones; column widths follow the pictures' shapes */}
      <div className="hidden grid-cols-[679fr_667fr_637fr_750fr] gap-3 lg:grid">
        {TALL.map((b) => (
          <div key={b.key} style={{ aspectRatio: `${b.w} / ${b.h}` }}>
            <Banner b={b} sizes="(min-width: 1280px) 300px, 24vw" className="h-full" />
          </div>
        ))}
        <div className="grid gap-3" style={{ gridTemplateRows: SIDE.map((b) => `${b.h}fr`).join(" ") }}>
          {SIDE.map((b) => (
            <Banner key={b.key} b={b} sizes="(min-width: 1280px) 350px, 26vw" />
          ))}
        </div>
      </div>
    </section>
  );
}

/** The benefits: small white chips that scroll sideways on phones, one white strip on desktop. */
export function Benefits({ home }: { home: SiteHome }) {
  if (!home.benefits.length) return null;
  return (
    <section className="container-site mt-2 lg:mt-3">
      <ul className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:-mx-5 sm:px-5 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line lg:overflow-visible lg:rounded-xl lg:bg-panel lg:px-0 [&::-webkit-scrollbar]:hidden">
        {home.benefits.map((b) => (
          <li key={b.title} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-panel px-2.5 py-1.5 lg:gap-3 lg:rounded-none lg:bg-transparent lg:px-5 lg:py-4">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-brand-900 lg:size-9">
              <SiteIconView name={b.icon} className="size-3.5 lg:size-4.5" strokeWidth={2} />
            </span>
            <span className="grid leading-tight">
              <span className="text-[0.6875rem] font-medium whitespace-nowrap text-ink lg:text-sm lg:font-semibold">{b.title}</span>
              {b.text && <span className="hidden text-xs text-muted-ink lg:block">{b.text}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
