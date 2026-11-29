import { ArrowRight, Check, Truck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { CtaStrip, Faq, JsonLd, quoteLink } from "@/components/catalog/page-parts";
import { GameFinder } from "@/components/gaming/game-finder";
import { BuildCard, G, GHeading, GamingCategoryStrip } from "@/components/gaming/parts";
import { ProductRail } from "@/components/home/product-rail";
import { LogoOutline } from "@/components/brand/logo";
import { getCategories, getCategory, getProducts, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { bestResolution, GAMES, GAMING_CATEGORIES, GTA6, gamePath } from "@/lib/gaming";
import { finderBuilds, loadBuilds } from "@/lib/gaming-data";
import { formatPrice } from "@/lib/price";
import { cn } from "@/lib/utils";

export const revalidate = 600;

export const metadata: Metadata = {
  title: { absolute: "Gaming PCs in the UAE: Custom Builds, GTA VI Ready | Zeronix Tech" },
  description: "Zeronix Custom Gaming PCs from 1080p esports to 4K max, with estimated FPS in GTA VI, Warzone, EA FC, CS2, Valorant and more. Gaming laptops, monitors and gear, delivered across the UAE.",
  alternates: { canonical: "/gaming" },
};

/** The five setups from the owner's showcase artwork (public/images/gaming-pc, cropped from the PNG in content/images/originals). */
const SETUPS = [
  { key: "entry", name: "Entry Gaming PC", hint: "Esports and first builds", src: "/images/gaming-pc/setup-entry.webp" },
  { key: "rgb", name: "RGB Gaming PC", hint: "Glass case, full RGB", src: "/images/gaming-pc/setup-rgb.webp" },
  { key: "streaming", name: "Streaming PC", hint: "Play and stream at once", src: "/images/gaming-pc/setup-streaming.webp" },
  { key: "compact", name: "Compact Gaming PC", hint: "Small case, full power", src: "/images/gaming-pc/setup-compact.webp" },
  { key: "creator", name: "Creator Gaming PC", hint: "Gaming plus editing and 3D", src: "/images/gaming-pc/setup-creator.webp" },
];

const FAQ = [
  { q: "Which Zeronix PC do I need for GTA VI on PC?", a: "Rockstar has not published PC requirements yet. Based on the console version and today's biggest open-world games, we recommend the Riptide for 1440p and the Havoc as the lowest build for a smooth 1080p. We update the page when official requirements are out." },
  { q: "Can I change the parts in a build?", a: "Yes. Every Zeronix PC is built to order: ask for a different graphics card, more memory or storage, or a different case, and we send the new price." },
  { q: "Are the FPS numbers guaranteed?", a: "No, they are estimates from public benchmarks of the same processor and graphics card at High settings. Real results depend on the settings you pick, drivers and game updates." },
  { q: "Do you deliver gaming PCs across the UAE?", a: "Yes, to all seven emirates. Builds are assembled and tested before they leave us." },
];

export default async function GamingPage() {
  const [{ brand }, builds, { categories }] = await Promise.all([getSettings(), loadBuilds(), getCategories()]);
  const counts = Object.fromEntries(categories.map((c) => [c.slug, c.count]));
  const others = GAMING_CATEGORIES.filter((c) => c.slug !== "gaming-pcs" && (counts[c.slug] ?? 0) > 0);
  const [rails, pages] = await Promise.all([
    Promise.all(others.map((c) => getProducts({ category: c.slug, limit: 12 }).then((r) => r.products))),
    Promise.all(GAMING_CATEGORIES.filter((c) => (counts[c.slug] ?? 0) > 0).map((c) => getCategory(c.slug).catch(() => null))),
  ]);
  const brands = [...new Map(pages.flatMap((p) => p?.brands ?? []).filter((b) => b.slug !== "zeronix").map((b) => [b.slug, b])).values()];
  const finder = finderBuilds(builds);
  const gtaPicks = builds.filter((b) => ["havoc", "riptide", "warpath"].includes(b.tier.key));

  return (
    <>
      <div className={G.page}>
        {/* hero (owner 2026-11-29): the PC setups are the hero. A Deep Purple stage with the logo outline drawn large in
            the background (no grid), a short title row, then the five setups from the owner's showcase artwork. Every
            PC is built to order, so a setup opens the gaming PC quote. */}
        <section className="relative isolate overflow-hidden bg-brand-950 text-white">
          <div aria-hidden className="absolute -top-48 left-1/3 -z-10 size-[40rem] rounded-full bg-brand-900/35 blur-3xl" />
          <LogoOutline className="absolute top-[-12%] right-[-6%] -z-10 h-[125%] w-auto opacity-[0.16]" strokeWidth={1.75} />
          <LogoOutline className="absolute bottom-[-30%] left-[-8%] -z-10 hidden h-[70%] w-auto opacity-[0.09] lg:block" />
          <div className="container-site grid gap-5 py-6 sm:gap-7 sm:py-10 lg:py-12">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <div className="grid max-w-2xl gap-2.5 sm:gap-3">
                <p className={cn("flex items-center gap-2 text-highlight", G.label)}>
                  <span className="gx-cut-sm bg-highlight px-1.5 py-0.5 font-mono text-brand-950">GG</span>
                  Zeronix Gaming
                </p>
                <h1 className="text-2xl leading-[1.08] font-black tracking-tight uppercase sm:text-3xl xl:text-4xl">
                  Gaming PCs, <span className="text-highlight">built to order</span> in the UAE
                </h1>
                <p className="text-sm text-white/70 sm:text-base">Pick a setup and tell us your games and budget. Every part can be changed, and every PC is tested before delivery.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/gaming/gta-6-pc" className="gx-cut group inline-flex h-11 items-center gap-2 bg-highlight px-5 text-sm font-bold text-brand-950 transition-colors duration-200 hover:bg-band-btn-hover" data-track="gaming-hero-gta">
                  GTA VI Ready PCs <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </Link>
                <a href="#builds" className="gx-cut inline-flex h-11 items-center bg-white/10 px-5 text-sm font-bold text-white transition-colors hover:bg-white/20">
                  See the 5 builds
                </a>
              </div>
            </div>

            <ul className="-mx-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-3 px-3 [scrollbar-width:none] sm:-mx-5 sm:scroll-px-5 sm:px-5 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
              {SETUPS.map((s, i) => (
                <li key={s.key} className="w-[46%] shrink-0 snap-start sm:w-[30%] lg:w-auto">
                  <Link
                    href={quoteLink({ category: "gaming-pcs" })}
                    aria-label={`${s.name}: ask us to build one`}
                    data-track={`gaming-setup-${s.key}`}
                    className="group block overflow-hidden rounded-2xl bg-band-soft ring-1 ring-white/10 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_-18px_rgb(200_255_0/0.45)] hover:ring-highlight/80"
                  >
                    <span className="relative block aspect-[360/479] overflow-hidden">
                      <Image src={s.src} alt={s.name} fill preload={i < 2} sizes="(min-width: 1024px) 250px, (min-width: 640px) 30vw, 46vw" quality={75} className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
                    </span>
                    <span className="grid gap-0.5 px-3 py-2.5 sm:px-3.5 sm:py-3">
                      <span className="text-[0.6875rem] text-white/60 sm:text-xs">{s.hint}</span>
                      <span className="flex items-center justify-between gap-2 text-[0.8125rem] font-bold sm:text-sm">
                        Build mine <ArrowRight className="size-4 text-highlight transition-transform group-hover:translate-x-1" />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-white/70">
              <li className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-highlight" /> Built to order</li>
              <li className="inline-flex items-center gap-1.5"><Wrench className="size-3.5 text-highlight" /> Change any part</li>
              <li className="inline-flex items-center gap-1.5"><Truck className="size-3.5 text-highlight" /> Delivered across the UAE</li>
            </ul>
          </div>
        </section>

        {/* ticker of the games we rate on purple-black: two copies slide left, pauses on hover */}
        <section aria-label="Games we rate" className="overflow-hidden border-t border-white/10 bg-[#12043f]">
          <div className="gx-marquee flex w-max">
            {[0, 1].map((copy) => (
              <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center">
                {GAMES.map((g) => (
                  <li key={g.slug} className="flex items-center">
                    <Link href={gamePath(g)} tabIndex={copy === 1 ? -1 : undefined} className="px-4 py-2.5 text-xs font-extrabold tracking-[0.12em] whitespace-nowrap text-white/85 uppercase transition-colors hover:text-highlight sm:px-6 sm:text-[0.8125rem]">
                      {g.title}
                    </Link>
                    <span aria-hidden className="gx-cut-sm size-2 bg-highlight" />
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>

        {/* GTA VI: the search everyone is making */}
        <section className="container-site py-6 sm:py-10">
          <div data-on="true" className={cn("gx-frame relative grid gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center lg:gap-8", G.panel)}>
            <div className="grid gap-2">
              <p className={cn("flex items-center gap-2", G.label)} style={{ color: GTA6.accent }}>
                <span aria-hidden className="gx-cut-sm h-2.5 w-4" style={{ background: GTA6.accent }} />
                {GTA6.pcStatus} · predicted
              </p>
              <h2 className={cn("text-h2 font-extrabold tracking-tight", G.ink)}>GTA VI is out on console. Be ready when it lands on PC.</h2>
              <p className={cn("text-[0.8125rem] sm:text-sm", G.muted)}>Rockstar has not announced PC requirements yet. These are our picks from what today&apos;s biggest open worlds need, and we update them the day official specs arrive.</p>
              <Link href="/gaming/gta-6-pc" className={cn("group mt-1 inline-flex items-center gap-1 text-xs font-bold tracking-wide uppercase sm:text-[0.8125rem]", G.accentText)}>
                GTA VI PC requirements and builds <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
            <ul className="grid gap-2 sm:grid-cols-3">
              {gtaPicks.map(({ tier, product }) => {
                const res = bestResolution(GTA6, tier.key);
                const rec = tier.key === GTA6.recommended;
                return (
                  <li key={tier.key}>
                    <Link
                      href={`/products/${product.categorySlug}/${product.slug}`}
                      className={cn("gx-cut group grid gap-1 p-3 transition-colors duration-200", rec ? "bg-[#12043f] text-white" : "bg-surface-soft hover:bg-[#ebe8f7]")}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className={cn("text-sm font-extrabold tracking-wide uppercase", rec ? "text-white" : G.ink)}>{tier.name}</span>
                        {rec && <span className={cn("text-[0.5625rem] text-[#c8ff00]", G.label)}>Our pick</span>}
                      </span>
                      <span className={cn("font-mono text-2xl font-extrabold tabular-nums", rec ? "text-[#c8ff00]" : G.ink)}>
                        {GTA6.fps[tier.key][res === "4K" ? 2 : res === "1440p" ? 1 : 0]}
                        <span className={cn("ml-1 text-[0.625rem] font-bold", rec ? "text-white/60" : G.muted)}>FPS · {res ?? "1080p"}</span>
                      </span>
                      <span className={cn("text-xs font-bold", rec ? "text-white/80" : G.accentText)}>{formatPrice(product.price, product.currency)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="container-site pb-6 sm:pb-10">
          <GHeading kicker="Shop gaming" title="Gaming categories" />
          <GamingCategoryStrip counts={counts} />
        </section>

        {builds.length > 0 && (
          <section id="builds" className="container-site scroll-mt-20 pb-6 sm:pb-10">
            <GHeading kicker="Zeronix Custom PCs" title="Pick your build" lead="Every part listed, with bars against our top build. Built to order: swap any part and we send the new price." href="/products/gaming-pcs" linkLabel="All gaming PCs" />
            <ul className="-mx-3 grid auto-cols-[78%] grid-flow-col gap-2.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-2 sm:gap-3 sm:px-0 lg:grid-cols-3 xl:grid-cols-5 [&::-webkit-scrollbar]:hidden">
              {builds.map((b) => (
                <li key={b.tier.key} className="snap-start">
                  <BuildCard tier={b.tier} product={b.product} featured={b.tier.key === GTA6.recommended} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="games" className="container-site scroll-mt-20 pb-8 sm:pb-12">
          <GHeading kicker="Game ready" title="Find a PC for your game" lead="The games most played in the UAE. Pick one to see what it asks of each part and how every build runs it." />
          <GameFinder builds={finder} />
        </section>

        {others.map((c, i) =>
          rails[i].length > 0 ? (
            <section key={c.slug} className="container-site pb-8 sm:pb-12">
              <GHeading title={c.name} href={`/products/${c.slug}`} linkLabel="View all" />
              <ProductRail products={rails[i]} label={c.name} />
            </section>
          ) : null,
        )}

        {brands.length > 0 && (
          <section className="container-site pb-8 sm:pb-12">
            <GHeading title="Gaming brands" />
            <ul className="flex flex-wrap gap-2">
              {brands.map((b) => (
                <li key={b.slug}>
                  <Link href={`/brands/${b.slug}`} className="gx-cut inline-flex h-10 items-center bg-surface-soft px-4 text-xs font-extrabold tracking-[0.1em] text-ink uppercase transition-colors duration-200 hover:bg-[#12043f] hover:text-white">
                    {b.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="pt-2">
        <Faq items={FAQ} title="Gaming PC questions" />
        <CtaStrip title="Want a build of your own?" text="Tell us the games, the resolution and the budget. We spec it, build it and deliver it." quoteHref={`${quoteLink({ category: "gaming-pcs" })}`} label={brand.ctaLabel} />
      </div>

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Zeronix Custom Gaming PCs",
          itemListElement: builds.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${b.product.categorySlug}/${b.product.slug}`, name: b.product.name })),
        }}
      />
    </>
  );
}
