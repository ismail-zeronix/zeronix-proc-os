import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { WebMcp } from "@/components/agent/web-mcp";
import { Tracker } from "@/components/analytics/tracker";
import { Footer } from "@/components/layout/footer";
import { BottomBar } from "@/components/layout/bottom-bar";
import { Header } from "@/components/layout/header";
import { ConsentBanner } from "@/components/layout/consent-banner";
import { SmoothAnchors } from "@/components/layout/smooth-anchors";
import { CONSENT_DEFAULT_SCRIPT } from "@/lib/consent";
import { SwRegister } from "@/components/layout/sw-register";
import { SessionWatch } from "@/components/store/session-watch";
import { AddedToCart } from "@/components/store/added-to-cart";
import { getNav, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { flags } from "@/lib/flags";
import { JsonLd } from "@/components/catalog/page-parts";
import { siteJsonLd } from "@/lib/seo";
import "./globals.css";

// Brand fonts (owner, 2026-11-29), self-hosted because next/font/google fails in the server's Docker build; variable,
// SIL OFL. Manrope for English (body Medium 500, headings SemiBold 600). Noto Sans Arabic sits first in the stack but
// only covers the Arabic ranges (unicode-range), so the browser fetches it only when a page shows Arabic text; it has
// no fallback of its own, so Latin text falls straight through to Manrope.
const arabic = localFont({
  src: "./fonts/NotoSansArabic-arabic-wght.woff2",
  variable: "--font-arabic",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200E" }],
});
const body = localFont({ src: "./fonts/Manrope-latin-wght.woff2", variable: "--font-body", weight: "200 800", display: "swap" });
const display = localFont({ src: "./fonts/Manrope-latin-wght.woff2", variable: "--font-display", weight: "200 800", display: "swap" });

/** Google Merchant Center ownership check (the google-site-verification meta tag on every page). Public by design. */
const MERCHANT_CENTER_VERIFICATION = "Hfqs6l1HEK06Ijmzc4K1RJO9UBqee60nxLC0Xu2Oyik";

export async function generateMetadata(): Promise<Metadata> {
  const { brand } = await getSettings();
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${brand.name} · ${brand.tagline}`, template: `%s · ${brand.name}` },
    description: brand.subline,
    applicationName: brand.name,
    // added to the home screen it opens like an app (manifest.ts); iOS reads these instead of the manifest
    appleWebApp: { capable: true, title: "Zeronix", statusBarStyle: "default" },
    publisher: brand.name,
    category: "technology",
    formatDetection: { telephone: false, email: false, address: false },
    alternates: { types: { "application/rss+xml": [{ url: "/rss.xml", title: `${brand.name} guides and articles` }] } },
    openGraph: { type: "website", siteName: brand.name, locale: "en_AE" },
    twitter: { card: "summary_large_image" },
    robots: flags.indexing ? { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } : { index: false, follow: false },
    // Search Console and Bing Webmaster Tools ownership checks (website/SEO-PLAN.md, owner steps)
    verification: {
      // Google Merchant Center's tag (owner 2026-12-02), plus any Search Console token(s) in the env, comma-separated
      google: [MERCHANT_CENTER_VERIFICATION, ...(process.env.GOOGLE_SITE_VERIFICATION ?? "").split(",").map((t) => t.trim()).filter(Boolean)],
      other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
    },
  };
}

// Google Analytics 4 (the Google tag, gtag.js), loaded after the page is interactive. Live site only (SITE_INDEXING=true),
// so local and test visits never reach the real property. GA_MEASUREMENT_ID can replace the id without a code change.
const GA_ID = process.env.GA_MEASUREMENT_ID || "G-MZWP8C8GLW";
// Google Tag Manager container (one per page, at the top as Google asks). GA4 stays on its own tag above: the container
// does not hold the GA4 tag, so nothing is counted twice. If GA4 is ever added inside GTM, remove GoogleAnalytics below.
const GTM_ID = process.env.GTM_ID || "GTM-PJ5JPS9P";
// Microsoft Clarity (heatmaps and session recordings), the project linked to Bing Webmaster Tools (?ref=bwt). Live site
// only, like GA4; CLARITY_ID can replace the id without a code change.
const CLARITY_ID = process.env.CLARITY_ID || "zkzms4pciq";

export const viewport: Viewport = {
  themeColor: "#1b075c",
  // the app runs edge to edge on notched phones; the header and the tab bar pad themselves with the safe areas
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [{ brand, home }, nav] = await Promise.all([getSettings(), getNav()]);
  return (
    <html lang="en" className={`${arabic.variable} ${body.variable} ${display.variable}`}>
      <body className="flex min-h-dvh flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom))] font-sans lg:pb-0">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-cta focus:px-3 focus:py-2 focus:text-on-brand">
          Skip to content
        </a>
        <Header brand={brand} home={home} nav={nav} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer brand={brand} nav={nav} services={home.services} />
        <BottomBar />
        <SwRegister />
        <SessionWatch />
        <AddedToCart />
        <JsonLd data={siteJsonLd(brand)} />
        <Tracker />
        <SmoothAnchors />
        <WebMcp />
        {/* the portal's chat widget (the portal's widget/README.md), in the brand colours; chats are tagged with this site */}
        {process.env.PORTAL_PUBLIC_URL && (
          <Script
            strategy="lazyOnload"
            src={`${process.env.PORTAL_PUBLIC_URL.replace(/\/$/, "")}/widget/zeronix-chat.js`}
            data-color="#493cd8"
            data-dark="#1b075c"
            data-title={`${brand.name} sales`}
            data-greeting={`Hi 👋 Welcome to ${brand.name}. Tell us what your team does, or which models you are looking at, and we will send B2B pricing.`}
            data-quick={`${brand.ctaLabel}|Which laptop suits my team?|Talk to a sales person`}
            data-popup-delay="45"
            data-popup-scroll="70"
            data-mobile-dock="true"
          />
        )}
        {/* Google Consent Mode v2 (lib/consent.ts): everything "denied" until the visitor chooses in the banner; must run
            before Tag Manager and gtag, so it is the only script here that runs before the page is interactive */}
        {flags.indexing && (GTM_ID || GA_ID) && (
          <Script id="consent-default" strategy="beforeInteractive">
            {CONSENT_DEFAULT_SCRIPT}
          </Script>
        )}
        {/* Google Tag Manager and Google Analytics 4 are ~360 KB of script: they load once the page has finished loading
            (lazyOnload), never in the way of the first screen. Same ids and tags as before. */}
        {flags.indexing && GTM_ID && (
          <Script id="gtm" strategy="lazyOnload">
            {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
          </Script>
        )}
        {flags.indexing && GA_ID && (
          <>
            <Script id="ga" strategy="lazyOnload">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA_ID}');`}
            </Script>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="lazyOnload" />
          </>
        )}
        {/* the cookie banner; Microsoft Clarity (session recordings) loads from it only after analytics consent */}
        {flags.indexing && (GTM_ID || GA_ID || CLARITY_ID) && <ConsentBanner clarityId={CLARITY_ID ?? ""} />}
      </body>
    </html>
  );
}
