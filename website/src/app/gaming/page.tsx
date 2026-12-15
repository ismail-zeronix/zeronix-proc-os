import { ArrowRight, BadgeCheck, Check, MessageCircle, ReceiptText, ShieldCheck, Truck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/brand/cards";
import { LogoOutline } from "@/components/brand/logo";
import { Faq, JsonLd } from "@/components/catalog/page-parts";
import { G, GameTile, GamingCategoryStrip, GHeading } from "@/components/gaming/parts";
import { getCategories, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { GAMES } from "@/lib/gaming";
import { loadGamingPcs } from "@/lib/gaming-pcs";
import { cardBadges, savingPercent } from "@/lib/badges";
import { formatPrice } from "@/lib/price";
import { fitTitle } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const revalidate = 600;

export const metadata: Metadata = {
  title: fitTitle("Gaming PCs in the UAE: Custom Builds from Dubai"),
  description: "Custom gaming PCs for 1080p, 1440p and 4K, built and tested in Dubai with a 1-year warranty. Delivered across the UAE. Need a higher spec? Ask us on WhatsApp.",
  alternates: { canonical: "/gaming" },
};

const WHY = [
  { icon: Wrench, title: "Built and tested in Dubai", text: "Every PC is assembled, updated and stress-tested before it leaves us." },
  { icon: ShieldCheck, title: "1-year Zeronix warranty", text: "One place to call for the whole PC, plus the makers' warranty on the parts." },
  { icon: Truck, title: "Delivered across the UAE", text: "All seven emirates, or collect from our office in Bur Dubai." },
  { icon: ReceiptText, title: "VAT tax invoice", text: "A proper invoice with every order, in your company name if you need it." },
];

const FAQ = [
  { q: "Can I change the parts in a gaming PC?", a: "Yes. Every PC is built to order: ask for a different graphics card, more memory or storage, or another case on WhatsApp and we send the new price." },
  { q: "Do you build PCs with a higher spec than the ones listed?", a: "Yes. Tell us your games, screen and budget on WhatsApp and we quote a build for you, up to RTX 5090 workstations." },
  { q: "How long does delivery take?", a: "Most builds are ready in 1 to 3 working days and delivered across the UAE. We call you before delivery." },
  { q: "How can I pay?", a: "Cash on delivery, card online, or bank transfer. Online orders are for delivery in the UAE; from abroad you send an order request and we quote shipping." },
];

/**
 * /gaming (simplified 2026-12-13, owner: "avoid unwanted contents"): a short hero, the gaming PC sub-categories with
 * their "from" price, every gaming PC cheapest first, a WhatsApp way to ask for a higher spec, why buy from us, the
 * other gaming categories, the game pages and the questions. The PCs are catalog products the owner adds.
 */
export default async function GamingPage() {
  const [{ brand }, { subs, products }, { categories }] = await Promise.all([getSettings(), loadGamingPcs(), getCategories()]);
  const counts = Object.fromEntries(categories.map((c) => [c.slug, c.count]));
  counts["gaming-pcs"] = products.length;
  const wa = brand.whatsapp.replace(/\D/g, "");
  const waHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent("Hi, I'm looking for a gaming PC. My games, screen and budget: ")}` : "/contact";
  const from = products.find((p) => p.price);

  return (
    <>
      <div className={G.page}>
        <section className="relative isolate overflow-hidden bg-brand-950 text-white">
          <LogoOutline className="absolute top-[-12%] right-[-6%] -z-10 h-[125%] w-auto opacity-[0.14]" strokeWidth={1.75} />
          <div className="container-site grid gap-4 py-7 sm:gap-5 sm:py-10 lg:py-12">
            <p className={cn("flex items-center gap-2 text-highlight", G.label)}>
              <span className="gx-cut-sm bg-highlight px-1.5 py-0.5 font-mono text-brand-950">GG</span>
              Zeronix Gaming
            </p>
            <h1 className="max-w-3xl text-2xl leading-[1.08] font-black tracking-tight uppercase sm:text-3xl xl:text-4xl">
              Gaming PCs, <span className="text-highlight">built and tested</span> in Dubai
            </h1>
            <p className="max-w-2xl text-sm text-white/75 sm:text-base">
              Ready-to-order builds for 1080p, 1440p and 4K{from ? `, from ${formatPrice(from.price, from.currency)}` : ""}. Want something faster? We build any spec.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href="#pcs" className="gx-cut group inline-flex h-11 items-center gap-2 bg-highlight px-5 text-sm font-bold text-brand-950 transition-colors duration-200 hover:bg-band-btn-hover" data-track="gaming-hero-pcs">
                See the gaming PCs <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </a>
              <a href={waHref} target="_blank" rel="noreferrer" className="gx-cut inline-flex h-11 items-center gap-2 bg-white/10 px-5 text-sm font-bold text-white transition-colors hover:bg-white/20" data-track="gaming-hero-whatsapp">
                <MessageCircle className="size-4" /> Higher spec? WhatsApp us
              </a>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-white/75">
              <li className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-highlight" /> 1-year Zeronix warranty</li>
              <li className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-highlight" /> Pay on delivery</li>
              <li className="inline-flex items-center gap-1.5"><Truck className="size-3.5 text-highlight" /> Delivered across the UAE</li>
            </ul>
          </div>
        </section>

        {subs.length > 0 && (
          <section className="container-site pt-6 sm:pt-10">
            <GHeading kicker="Shop by level" title="Gaming PCs by resolution" />
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
              {subs.map((s) => (
                <li key={s.slug}>
                  <Link href={`/products/${s.slug}`} className={cn("gx-frame group grid h-full gap-1 p-3 sm:p-4", G.panel, G.panelHover)} data-track={`gaming-sub-${s.slug}`}>
                    <span className={cn("text-sm font-extrabold tracking-wide uppercase sm:text-base", G.ink)}>{s.name}</span>
                    <span className={cn("text-xs", G.muted)}>
                      {s.count} PC{s.count === 1 ? "" : "s"}
                    </span>
                    <span className={cn("flex items-center justify-between gap-2 text-xs font-bold sm:text-sm", G.accentText)}>
                      {s.from ? `From ${formatPrice(s.from, "AED")}` : "Price on request"}
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="pcs" className="container-site scroll-mt-20 py-6 sm:py-10">
          <GHeading kicker="Zeronix Custom PCs" title="All gaming PCs" lead="Cheapest first. Every build can be changed: ask for a different graphics card, memory or case and we send the new price." href="/products/gaming-pcs" linkLabel="Filter and compare" />
          {products.length ? (
            <ul className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {products.map((p) => (
                <li key={p.slug}>
                  <ProductCard href={`/products/${p.categorySlug}/${p.slug}`} brand={p.brand || p.category} name={p.name} specs={p.keySpecs} photo={p.image?.src} price={formatPrice(p.price, p.currency)} was={formatPrice(p.compareAtPrice, p.currency)} buy={p.price} mpn={p.mpn} stock={p.availability} badges={cardBadges(p)} rating={p.rating} save={savingPercent(p.price, p.compareAtPrice)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn("rounded-card p-6 text-center text-sm", G.panel, G.muted)}>New builds are being added. Tell us your games and budget on WhatsApp and we quote one for you today.</p>
          )}
        </section>

        <section className="container-site pb-6 sm:pb-10">
          <div className="gx-cut flex flex-wrap items-center justify-between gap-4 bg-[#12043f] p-5 text-white sm:p-7">
            <div className="grid max-w-2xl gap-1">
              <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Need a higher spec than these?</h2>
              <p className="text-sm text-white/75">RTX 5090, more memory, a white build, water cooling or a streaming setup: send us your games and budget, and we reply with a build and a price.</p>
            </div>
            <a href={waHref} target="_blank" rel="noreferrer" className="gx-cut inline-flex h-11 items-center gap-2 bg-[#c8ff00] px-5 text-sm font-bold text-[#12043f] transition-colors hover:bg-white" data-track="gaming-band-whatsapp">
              <MessageCircle className="size-4" /> Ask on WhatsApp
            </a>
          </div>
        </section>

        <section className="container-site pb-6 sm:pb-10">
          <GHeading title="Why buy your gaming PC from us" />
          <ul className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
            {WHY.map((w) => (
              <li key={w.title} className={cn("flex gap-3 p-4", G.panel)}>
                <w.icon className="mt-0.5 size-5 shrink-0 text-brand-700" />
                <span className="grid gap-0.5">
                  <span className={cn("text-sm font-bold", G.ink)}>{w.title}</span>
                  <span className={cn("text-xs", G.muted)}>{w.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className={cn("mt-3 inline-flex items-center gap-1.5 text-xs", G.muted)}>
            <BadgeCheck className="size-4 text-brand-700" /> Zeronix Technology LLC, Dubai: trade licence and TRN on every invoice.
          </p>
        </section>

        <section className="container-site pb-6 sm:pb-10">
          <GHeading kicker="Shop gaming" title="Gaming categories" />
          <GamingCategoryStrip counts={counts} />
        </section>

        <section className="container-site pb-8 sm:pb-12">
          <GHeading title="PC requirements by game" lead="What each popular game asks of your processor, graphics card and memory." />
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {GAMES.map((g) => (
              <li key={g.slug}>
                <GameTile game={g} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="pt-2">
        <Faq items={FAQ} title="Gaming PC questions" />
      </div>

      {products.length > 0 && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: "Zeronix Custom Gaming PCs",
            itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${p.categorySlug}/${p.slug}`, name: p.name })),
          }}
        />
      )}
    </>
  );
}
