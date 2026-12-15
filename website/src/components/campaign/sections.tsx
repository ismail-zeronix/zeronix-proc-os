import { ArrowRight } from "lucide-react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { ProductGrid } from "@/components/catalog/page-parts";
import { CategoryGlyph } from "@/components/home/category-icons";
import { ProductRail } from "@/components/home/product-rail";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { outerClass, panelClass, gridClass } from "@/lib/campaign-layout";
import { bannerSize, CAMPAIGN_PICTURE_SIZES, type CampaignPictureSize, type SiteCampaignButton, type SiteCampaignPage, type SiteCampaignSection, type SiteImageRef } from "@/lib/contract";
import { SiteIconView } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Countdown } from "./countdown";
import { Snow, Sparkles } from "./effects";

/**
 * A campaign page's sections (Website › Campaigns), each drawn with the site's own parts: product cards and rows,
 * category tiles, FAQ, icons. Colours come from the theme variables on the page wrapper (lib/campaign-layout.ts);
 * space, width and columns from the section's layout steps. In the builder's preview a banner without its picture yet
 * shows a box with the size to design at.
 */

type Section<T extends SiteCampaignSection["type"]> = Extract<SiteCampaignSection, { type: T }>;
interface Ctx {
  page: SiteCampaignPage;
  preview: boolean;
  /** The first products section is #deals (the top banner's button goes there). */
  firstProducts: string | null;
}

/** A picture with a different file (and shape) on phones: only the one that fits the screen is downloaded. */
function ArtPicture({ desktop, mobile, d, m, sizes, priority, className }: { desktop: SiteImageRef; mobile: SiteImageRef | null; d: CampaignPictureSize; m: CampaignPictureSize; sizes: string; priority?: boolean; className?: string }) {
  const D = CAMPAIGN_PICTURE_SIZES[d];
  const M = CAMPAIGN_PICTURE_SIZES[m];
  const common = { alt: desktop.alt, sizes, quality: 80, priority };
  const { props: dp } = getImageProps({ ...common, src: desktop.src, width: D.w, height: D.h });
  const { props: mp } = getImageProps({ ...common, src: (mobile ?? desktop).src, width: mobile ? M.w : D.w, height: mobile ? M.h : D.h });
  return (
    <picture>
      {mobile && <source media="(min-width: 640px)" srcSet={dp.srcSet} />}
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt is in the props */}
      <img {...(mobile ? mp : dp)} className={cn("size-full object-cover", className)} />
    </picture>
  );
}

/** A banner's empty slot in the preview: the size to design at. */
function SizeSlot({ size, mobile, className }: { size: CampaignPictureSize; mobile?: CampaignPictureSize; className?: string }) {
  const s = CAMPAIGN_PICTURE_SIZES[size];
  const m = mobile ? CAMPAIGN_PICTURE_SIZES[mobile] : null;
  return (
    <div className={cn("grid size-full place-items-center rounded-xl border-2 border-dashed border-current/30 bg-[var(--cp-soft)] p-3 text-center text-[var(--cp-muted)]", className)}>
      <span className="grid gap-0.5 text-xs sm:text-sm">
        <b className="font-semibold text-[var(--cp-ink)]">{s.label}</b>
        <span className="tabular-nums">
          {s.w} × {s.h} px
        </span>
        {m && (
          <span className="tabular-nums">
            phone {m.w} × {m.h} px
          </span>
        )}
        <span className="text-[0.6875rem] opacity-75">Upload in the builder · shown in the preview only</span>
      </span>
    </div>
  );
}

function CtaButton({ b, variant = "primary", className }: { b: SiteCampaignButton; variant?: "primary" | "light"; className?: string }) {
  return (
    <Link
      href={b.href}
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5 sm:text-base",
        variant === "primary" ? "bg-[var(--cp-primary)] text-[var(--cp-on-primary)]" : "bg-[var(--cp-panel)] text-[var(--cp-ink)]",
        className,
      )}
    >
      {b.label} <ArrowRight className="size-4" />
    </Link>
  );
}

function Heading({ s }: { s: SiteCampaignSection }) {
  if (!s.heading && !s.subheading) return null;
  return (
    <div className={cn("mb-3 grid gap-1 sm:mb-5", s.layout.align === "center" && "justify-items-center")}>
      {s.heading && <h2 className="font-heading text-xl leading-tight font-semibold sm:text-[1.75rem]">{s.heading}</h2>}
      {s.subheading && <p className="text-sm text-[var(--cp-muted)] sm:text-base">{s.subheading}</p>}
    </div>
  );
}

/** Where the countdown counts to now: the start while upcoming, the end while live, nothing once ended. */
const countTarget = (p: SiteCampaignPage) => (p.state === "upcoming" ? p.startsAt : p.state === "live" ? p.endsAt : null);

function Hero({ s, ctx }: { s: Section<"hero">; ctx: Ctx }) {
  const { page, preview } = ctx;
  const effect = s.snow ? page.effect === "snow" ? <Snow /> : page.effect === "sparkle" ? <Sparkles /> : null : null;
  const to = s.countdown ? countTarget(page) : null;
  const clock = to && (
    <div className="grid gap-1.5">
      <span className="text-xs font-semibold tracking-wide uppercase opacity-85">{page.state === "upcoming" ? "Starts in" : "Ends in"}</span>
      <Countdown to={to} size="md" />
    </div>
  );
  if (s.image) {
    return (
      <div className="overflow-hidden rounded-2xl bg-[var(--cp-hero-from)] text-[var(--cp-hero-ink)]">
        <div className={cn("relative", s.imageMobile ? "aspect-[4/5] sm:aspect-[3/1]" : "aspect-[3/1]")}>
          {s.button ? (
            <Link href={s.button.href} aria-label={s.image.alt || s.button.label} className="block size-full" data-track={`cp:${page.slug}:${s.id}`}>
              <ArtPicture desktop={s.image} mobile={s.imageMobile} d="hero" m="heroMobile" sizes="(min-width: 1320px) 1280px, 100vw" priority />
            </Link>
          ) : (
            <ArtPicture desktop={s.image} mobile={s.imageMobile} d="hero" m="heroMobile" sizes="(min-width: 1320px) 1280px, 100vw" priority />
          )}
          {effect}
        </div>
        {(clock || s.button) && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6" style={{ background: "linear-gradient(90deg, var(--cp-hero-from), var(--cp-hero-to))" }}>
            {clock}
            {s.button && <CtaButton b={s.button} variant="light" />}
          </div>
        )}
      </div>
    );
  }
  const center = s.layout.align === "center";
  return (
    <div className="relative isolate overflow-hidden rounded-2xl text-[var(--cp-hero-ink)]" style={{ background: "linear-gradient(135deg, var(--cp-hero-from), var(--cp-hero-to))" }}>
      {/* soft lights in the corners, and a snowy band at the foot for the snow theme */}
      <span aria-hidden className="absolute -top-24 -left-24 size-72 rounded-full bg-[var(--cp-highlight)] opacity-25 blur-3xl" />
      <span aria-hidden className="absolute -right-16 -bottom-28 size-80 rounded-full bg-white opacity-10 blur-3xl" />
      {page.effect === "snow" && <span aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(255,255,255,.35),transparent)]" />}
      {effect}
      {preview && (
        <span className="absolute top-2 right-2 z-[3] rounded-md bg-black/45 px-2 py-1 text-[0.6875rem] text-white/90 tabular-nums">
          Banner {CAMPAIGN_PICTURE_SIZES.hero.w}×{CAMPAIGN_PICTURE_SIZES.hero.h} · phone {CAMPAIGN_PICTURE_SIZES.heroMobile.w}×{CAMPAIGN_PICTURE_SIZES.heroMobile.h}
        </span>
      )}
      <div className={cn("relative z-[2] grid gap-3 px-5 py-10 sm:gap-4 sm:px-10 sm:py-16 lg:px-14 lg:py-20", center ? "justify-items-center text-center" : "justify-items-start")}>
        {s.tag && <span className="rounded-full border border-[var(--cp-highlight)] px-3 py-1 text-xs font-semibold tracking-wide text-[var(--cp-highlight)] uppercase">{s.tag}</span>}
        {s.title && <p className="max-w-3xl font-heading text-3xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-6xl">{s.title}</p>}
        {s.text && <p className="max-w-2xl text-sm opacity-90 sm:text-lg">{s.text}</p>}
        <div className={cn("mt-1 flex flex-wrap items-end gap-4 sm:gap-6", center && "justify-center")}>
          {s.button && <CtaButton b={s.button} variant="light" />}
          {clock}
        </div>
      </div>
    </div>
  );
}

function Products({ s, ctx }: { s: Section<"products">; ctx: Ctx }) {
  if (!s.products.length) return ctx.preview ? <p className="text-sm text-[var(--cp-muted)]">No published product matches this section yet.</p> : null;
  // the badge is part of the offer: only while it runs
  const badge = ctx.page.state === "live" && s.badge ? s.badge : undefined;
  return (
    <>
      {s.display === "carousel" ? (
        <ProductRail products={s.products} label={s.heading || "Products"} badge={badge} />
      ) : (
        <ProductGrid products={s.products} cols={gridClass(s.layout)} labels={badge ? Object.fromEntries(s.products.map((p) => [p.slug, badge])) : undefined} />
      )}
      {s.more && (
        <div className={cn("mt-4", s.layout.align === "center" && "flex justify-center")}>
          <CtaButton b={s.more} />
        </div>
      )}
    </>
  );
}

function Banners({ s, ctx }: { s: Section<"banners">; ctx: Ctx }) {
  const size = bannerSize(s.layout.cols.d);
  const S = CAMPAIGN_PICTURE_SIZES[size];
  const items = s.items.filter((b) => b.image || ctx.preview);
  if (!items.length) return null;
  return (
    <div className={gridClass(s.layout)}>
      {items.map((b, i) => {
        // the phone picture has its own shape (3:2); the desktop one keeps the size the row asks for
        const box = (
          <div className={cn("relative overflow-hidden rounded-xl", b.imageMobile ? "aspect-[3/2] sm:aspect-[var(--cp-ratio)]" : "aspect-[var(--cp-ratio)]")} style={{ "--cp-ratio": `${S.w} / ${S.h}` } as React.CSSProperties}>
            {b.image ? <ArtPicture desktop={b.image} mobile={b.imageMobile} d={size} m="bannerMobile" sizes={`(min-width: 1024px) ${Math.round(1280 / Math.max(1, s.layout.cols.d))}px, 100vw`} className="transition-transform duration-500 group-hover:scale-[1.02]" /> : <SizeSlot size={size} mobile="bannerMobile" />}
          </div>
        );
        return b.href && b.image ? (
          <Link key={i} href={b.href} className="group block" data-track={`cp:${ctx.page.slug}:${s.id}:${i + 1}`}>
            {box}
          </Link>
        ) : (
          <div key={i}>{box}</div>
        );
      })}
    </div>
  );
}

function Tiles({ s }: { s: Section<"tiles"> }) {
  if (!s.items.length) return null;
  return (
    <ul className={gridClass(s.layout)}>
      {s.items.map((t) => (
        <li key={t.href}>
          <Link href={t.href} className="group grid h-full justify-items-center gap-2 rounded-xl border border-black/5 bg-[var(--cp-panel)] p-3 text-center text-[var(--cp-ink)] shadow-sm transition-shadow hover:shadow-md">
            <span className="grid aspect-square w-full max-w-28 place-items-center overflow-hidden rounded-lg bg-[var(--cp-soft)]">
              {t.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small tile picture from the site's own /media
                <img src={t.image} alt="" loading="lazy" className="size-full object-contain p-2 transition-transform group-hover:scale-105" />
              ) : s.kind === "categories" ? (
                <CategoryGlyph icon={t.icon} className="size-10 text-[var(--cp-primary)]" />
              ) : (
                <span className="font-heading text-lg font-bold text-[var(--cp-primary)]">{t.title}</span>
              )}
            </span>
            <span className="text-sm font-semibold">{t.title}</span>
            {t.count > 0 && <span className="text-xs text-[var(--cp-muted)]">{t.count} products</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TextBlock({ s, ctx }: { s: Section<"text">; ctx: Ctx }) {
  const body = (
    <div className="grid content-start gap-4">
      <div className="prose prose-sm max-w-none sm:prose-base [--tw-prose-body:currentColor] [--tw-prose-bold:currentColor] [--tw-prose-bullets:currentColor] [--tw-prose-headings:currentColor] [--tw-prose-links:currentColor]" dangerouslySetInnerHTML={{ __html: s.html }} />
      {s.button && <CtaButton b={s.button} className="w-fit" />}
    </div>
  );
  const S = CAMPAIGN_PICTURE_SIZES.text;
  if (!s.image && !ctx.preview) return body;
  return (
    <div className="grid items-center gap-5 md:grid-cols-2 md:gap-10">
      <div className={cn("relative overflow-hidden rounded-xl", s.imageSide === "left" ? "md:order-first" : "md:order-last")} style={{ aspectRatio: `${S.w} / ${S.h}` }}>
        {s.image ? <ArtPicture desktop={s.image} mobile={null} d="text" m="text" sizes="(min-width: 768px) 50vw, 100vw" /> : <SizeSlot size="text" />}
      </div>
      {body}
    </div>
  );
}

function Trust({ s }: { s: Section<"trust"> }) {
  return (
    <ul className={gridClass(s.layout)}>
      {s.items.map((t) => (
        <li key={t.title} className="flex items-start gap-3 rounded-xl p-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--cp-primary)] text-[var(--cp-on-primary)]">
            <SiteIconView name={t.icon} className="size-5" strokeWidth={2} />
          </span>
          <span className="grid gap-0.5 text-left">
            <span className="text-sm font-semibold sm:text-[0.9375rem]">{t.title}</span>
            {t.text && <span className="text-xs text-[var(--cp-muted)] sm:text-sm">{t.text}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function FaqBlock({ s }: { s: Section<"faq"> }) {
  if (!s.items.length) return null;
  return (
    <Accordion className="rounded-xl border border-black/5 bg-[var(--cp-panel)] px-4 text-left text-[var(--cp-ink)] sm:px-5">
      {s.items.map((f, i) => (
        <AccordionItem key={f.q} value={`q${i}`}>
          <AccordionTrigger className="py-3 text-[0.8125rem] font-semibold sm:py-3.5 sm:text-[0.9375rem]">{f.q}</AccordionTrigger>
          <AccordionContent className="pb-3 text-[0.8125rem] text-[var(--cp-muted)] sm:pb-4 sm:text-sm">{f.a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function CountdownBlock({ s, ctx }: { s: Section<"countdown">; ctx: Ctx }) {
  const to = countTarget(ctx.page);
  if (!to) return null;
  return (
    <div className={cn("grid gap-3", s.layout.align === "center" && "justify-items-center")}>
      <p className="font-heading text-lg font-semibold sm:text-2xl">{ctx.page.state === "upcoming" ? "The offer starts in" : s.label || "The offer ends in"}</p>
      <Countdown to={to} size="lg" />
    </div>
  );
}

function Cta({ s }: { s: Section<"cta"> }) {
  return (
    <div className={cn("flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between", s.layout.align === "center" && "items-center text-center lg:flex-col")}>
      <div className="max-w-2xl">
        {s.heading && <h2 className="font-heading text-xl font-semibold sm:text-[1.75rem]">{s.heading}</h2>}
        {s.text && <p className="mt-1 text-sm opacity-90 sm:text-base">{s.text}</p>}
      </div>
      {s.button && <CtaButton b={s.button} variant="light" className="shrink-0" />}
    </div>
  );
}

function Body({ s, ctx }: { s: SiteCampaignSection; ctx: Ctx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} ctx={ctx} />;
    case "products":
      return <Products s={s} ctx={ctx} />;
    case "banners":
      return <Banners s={s} ctx={ctx} />;
    case "chips":
      return s.items.length ? (
        <ul className={cn("flex flex-wrap gap-2", s.layout.align === "center" && "justify-center")}>
          {s.items.map((c) => (
            <li key={c.href + c.label}>
              <Link href={c.href} className="inline-flex h-9 items-center rounded-full border border-current/20 bg-[var(--cp-panel)] px-4 text-sm font-medium text-[var(--cp-ink)] transition-colors hover:border-[var(--cp-primary)] hover:text-[var(--cp-primary)]">
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null;
    case "tiles":
      return <Tiles s={s} />;
    case "text":
      return <TextBlock s={s} ctx={ctx} />;
    case "trust":
      return <Trust s={s} />;
    case "faq":
      return <FaqBlock s={s} />;
    case "countdown":
      return <CountdownBlock s={s} ctx={ctx} />;
    case "cta":
      return <Cta s={s} />;
  }
}

/** One section: its space and width, its panel, its heading, then its own content. */
export function CampaignSection({ s, page, preview }: { s: SiteCampaignSection; page: SiteCampaignPage; preview: boolean }) {
  const firstProducts = page.sections.find((x) => x.type === "products")?.id ?? null;
  const ctx: Ctx = { page, preview, firstProducts };
  // nothing to show (an ended countdown, a section with no items): leave the space out too
  if ((s.type === "countdown" && !countTarget(page)) || ((s.type === "faq" || s.type === "chips" || s.type === "tiles") && !s.items.length && !preview)) return null;
  if (s.type === "banners" && !preview && !s.items.some((b) => b.image)) return null;
  if (s.type === "products" && !s.products.length && !preview) return null;
  return (
    <section id={s.id === firstProducts ? "deals" : `s-${s.id}`} data-cp-section={s.id} data-promo={preview ? undefined : `cp:${page.slug}:${s.id}`} className={cn(outerClass(s.layout), "scroll-mt-28")}>
      <div className={panelClass(s.layout)}>
        {s.type !== "hero" && s.type !== "cta" && <Heading s={s} />}
        {s.type === "hero" && <Heading s={s} />}
        <Body s={s} ctx={ctx} />
      </div>
    </section>
  );
}
