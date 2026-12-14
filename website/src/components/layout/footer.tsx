import { ChevronDown, Clock, Mail, MapPin, Megaphone, MessageCircle, Phone } from "lucide-react";
import { WHATSAPP_CHANNEL } from "@/lib/sales-team";
import { LEGAL_NAME, MAIN_SITE, POLICY_LINKS, SUPPORT_EMAIL, TRADE_LICENCE, VAT_TRN } from "@/lib/company";
import { CookieSettingsLink } from "./consent-banner";
import Link from "next/link";
import type { SiteBrand, SiteIconLink, SiteNavResponse } from "@/lib/contract";
import { Logo } from "@/components/brand/logo";
import { profileLinks, readableHours } from "@/lib/seo";
import { SocialLinks } from "./social-links";
import { PaymentBadges } from "@/components/store/payment-badges";

const SISTER_BRANDS = [
  { name: "EazyTime", href: "https://eazytime.app/", kind: "time and attendance software" },
  { name: "biometricdevice.ae", href: "https://biometricdevice.ae/", kind: "biometric attendance and access control" },
];

const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah", "Fujairah", "Umm Al Quwain"];

type FooterLink = { href: string; label: string };

/** Links shown before "See more" in a footer group (owner 2026-11-29: the Products list was too long). */
const FIRST = 8;

/**
 * A footer link list: the first FIRST links, then "See more" opening the rest. A plain <details>, so the links work
 * without JavaScript and stay in the page for search engines.
 */
function LinkList({ links, ul, a }: { links: FooterLink[]; ul: string; a: string }) {
  const item = (l: FooterLink) => (
    <li key={l.href}>
      <Link href={l.href} className={a}>
        {l.label}
      </Link>
    </li>
  );
  return (
    <>
      <ul className={ul}>{links.slice(0, FIRST).map(item)}</ul>
      {links.length > FIRST && (
        <details className="group/more">
          <summary className="mt-2 inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-brand-900 [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">See more ({links.length - FIRST})</span>
            <span className="hidden group-open/more:inline">Show less</span>
            <ChevronDown className="size-3.5 transition-transform duration-200 group-open/more:rotate-180" />
          </summary>
          <ul className={ul + " mt-2"}>{links.slice(FIRST).map(item)}</ul>
        </details>
      )}
    </>
  );
}

function Column({ title, links }: { title: string; links: FooterLink[] }) {
  if (!links.length) return null;
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">{title}</h3>
      <LinkList links={links} ul="mt-3 grid gap-2" a="text-sm text-muted-ink transition-colors hover:text-brand-900" />
    </div>
  );
}

/**
 * Phones (owner 2026-11-29): each link group folds shut behind its title; "Read more" opens it. A plain <details>, so it
 * works before any script loads and the links stay in the page for search engines.
 */
function FoldColumn({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  if (!links.length) return null;
  return (
    <details className="group/f">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-900">
          <span className="group-open/f:hidden">Read more</span>
          <span className="hidden group-open/f:inline">Show less</span>
          <ChevronDown className="size-4 transition-transform duration-200 group-open/f:rotate-180" />
        </span>
      </summary>
      <div className="pb-4">
        <LinkList links={links} ul="grid grid-cols-2 gap-x-4 gap-y-2.5" a="text-[0.8125rem] text-muted-ink transition-colors hover:text-brand-900" />
      </div>
    </details>
  );
}

const contact = "inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-medium text-ink transition-colors hover:border-brand-900 hover:text-brand-900";

/**
 * Footer on every screen (phones again since 2026-11-29): brand and contact row, link columns (folding groups on
 * phones), the emirates we deliver to, then the address, hours and legal line (the same name, address and phone as schema.org and the Google Business Profile), and a faded wordmark.
 * No "Laptops in Dubai / in Sharjah…" link lists: links that all lead to the same pages read as doorway text to Google
 * (website/SEO-STRATEGY.md).
 */
export function Footer({ brand, nav, services }: { brand: SiteBrand; nav: SiteNavResponse; services: SiteIconLink[] }) {
  const wa = brand.whatsapp.replace(/\D/g, "");
  const channel = brand.whatsappChannel ?? WHATSAPP_CHANNEL;
  const groups = [
    { title: "Products", links: nav.categories.map((c) => ({ href: `/products/${c.slug}`, label: c.name })) },
    { title: "Services", links: services.map((x) => ({ href: x.href, label: x.label })) },
    { title: "Industries", links: nav.industries.slice(0, 7).map((i) => ({ href: `/industries/${i.slug}`, label: i.name })) },
    {
      title: "Company",
      links: [
        { href: "/about", label: "About us" },
        { href: "/wholesale", label: "Wholesale price list" },
        { href: "/export", label: "Export to Africa & Middle East" },
        { href: "/guides", label: "Buying guides" },
        { href: "/blog", label: "Blog" },
        { href: "/quote", label: brand.ctaLabel },
        { href: "/contact", label: "Contact" },
        { href: "/delivery-warranty", label: "Delivery and warranty" },
      ],
    },
  ];
  return (
    <footer className="relative border-t border-line bg-panel text-ink">
      <div className="relative container-site">
        <div className="flex flex-col gap-4 border-b border-line py-6 sm:gap-5 sm:py-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid max-w-md gap-3">
            <Logo />
            <p className="text-sm leading-relaxed text-muted-ink">
              {brand.tagline} {brand.subline}
            </p>
            <SocialLinks profiles={profileLinks(brand)} brandName={brand.name} />
          </div>
          <ul className="flex flex-wrap gap-2">
            {brand.phone && (
              <li>
                <a href={`tel:${brand.phone.replace(/\s/g, "")}`} className={contact}>
                  <Phone className="size-4" /> {brand.phone}
                </a>
              </li>
            )}
            {wa && (
              <li>
                <a href={`https://wa.me/${wa}`} className={contact} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" /> WhatsApp
                </a>
              </li>
            )}
            {channel && (
              <li>
                <a href={channel} className={contact} target="_blank" rel="noreferrer" data-track="whatsapp-channel">
                  <Megaphone className="size-4" /> Daily stock updates
                </a>
              </li>
            )}
            {brand.email && (
              <li>
                <a href={`mailto:${brand.email}`} className={contact}>
                  <Mail className="size-4" /> {brand.email}
                </a>
              </li>
            )}
          </ul>
        </div>

        {/* desktop: four columns; phones and tablets: folding groups */}
        <div className="hidden grid-cols-4 gap-x-6 gap-y-8 py-10 lg:grid">
          {groups.map((g) => (
            <Column key={g.title} title={g.title} links={g.links} />
          ))}
        </div>
        <div className="divide-y divide-line lg:hidden">
          {groups.map((g) => (
            <FoldColumn key={g.title} title={g.title} links={g.links} />
          ))}
        </div>

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line py-5 text-xs text-muted-ink">
          Delivery and on-site service in
          {EMIRATES.map((e, i) => (
            <span key={e} className="text-ink">
              {e}
              {i < EMIRATES.length - 1 ? "," : ""}
            </span>
          ))}
        </p>

        {/* ways to pay (owner 2026-12-15): card marks + Nomod line when online payment is on, then COD / bank */}
        <div className="flex flex-col gap-2 border-t border-line py-5 sm:flex-row sm:items-center sm:gap-4">
          <p className="text-xs font-semibold text-ink">Ways to pay</p>
          <PaymentBadges className="sm:flex sm:flex-wrap sm:items-center sm:gap-x-4" />
        </div>

        {/* sister brands of Zeronix Technology LLC: followed links (backlinks), also shown with a brief on /about */}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line py-5 text-xs text-muted-ink">
          Our other brands:
          {SISTER_BRANDS.map((s, i) => (
            <span key={s.href}>
              <a href={s.href} target="_blank" rel="noopener" title={s.kind} className="font-semibold text-ink hover:text-brand-900">
                {s.name}
              </a>
              {i < SISTER_BRANDS.length - 1 ? " ·" : ""}
            </span>
          ))}
          <Link href="/about#sister-brands" className="text-brand-900 hover:underline">
            More
          </Link>
        </p>

        <div className="flex flex-col gap-3 border-t border-line py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-ink">
            {brand.mapUrl ? (
              <a href={brand.mapUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-brand-900">
                <MapPin className="size-3.5 text-brand-700" />
                {brand.address || "United Arab Emirates"}
              </a>
            ) : (
              <p className="flex items-center gap-2">
                <MapPin className="size-3.5 text-brand-700" />
                {brand.address || "United Arab Emirates"}
              </p>
            )}
            {brand.hours && (
              <p className="flex items-center gap-2">
                <Clock className="size-3.5 text-brand-700" />
                {readableHours(brand.hours)}
              </p>
            )}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="flex items-center gap-2 hover:text-brand-900">
              <Mail className="size-3.5 text-brand-700" />
              Orders and returns: {SUPPORT_EMAIL}
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-ink">
            <span>
              © {new Date().getFullYear()} {brand.name}
            </span>
            {/* the shop's policies on every page (Google Merchant Center, owner 2026-12-02) */}
            {POLICY_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="hover:text-brand-900">
                {l.label}
              </Link>
            ))}
            <CookieSettingsLink className="hover:text-brand-900" />
            <span>VAT invoices · Corporate pricing</span>
          </div>
        </div>
        {/* the legal company behind the site (owner 2026-11-29); licence, TRN and main site for Merchant Center (2026-12-05) */}
        <p className="border-t border-line py-3 text-center text-[0.6875rem] text-muted-ink">
          Powered by <span className="font-semibold text-ink">{LEGAL_NAME}</span> · Trade licence {TRADE_LICENCE.number} ({TRADE_LICENCE.authority}) · TRN {VAT_TRN} · Main site{" "}
          <a href={MAIN_SITE.url} className="font-semibold text-ink hover:text-brand-900">
            {MAIN_SITE.label}
          </a>
        </p>
      </div>
    </footer>
  );
}
