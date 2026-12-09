import { Clock, Mail, MapPin, Megaphone, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import { Tag } from "@/components/brand/action";
import { SalesTeam } from "@/components/brand/sales-team";
import { SOFTWARE_EMAILS, WHATSAPP_CHANNEL } from "@/lib/sales-team";
import { Breadcrumbs, JsonLd } from "@/components/catalog/page-parts";
import { QuoteForm } from "@/components/quote/quote-form";
import { getNav, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { postalAddress, readableHours } from "@/lib/seo";
import { LEGAL_NAME, SUPPORT_EMAIL, TRADE_LICENCE, VAT_TRN } from "@/lib/company";
import Link from "next/link";

export const revalidate = 600;

export const metadata: Metadata = {
  title: "Contact us: IT supplier in Bur Dubai",
  description: "Call, WhatsApp or email the Zeronix Tech sales team, or send us your requirement. Business IT for UAE companies with B2B pricing and VAT invoices.",
  alternates: { canonical: "/contact" },
};

/** Contact details from Website › Settings (brand), and the same request form as /quote (it lands in Website › Leads). */
export default async function ContactPage() {
  const [{ brand }, nav] = await Promise.all([getSettings(), getNav()]);
  const wa = brand.whatsapp.replace(/[^\d]/g, "");
  const channel = brand.whatsappChannel ?? WHATSAPP_CHANNEL;
  const lines = [
    brand.phone && { icon: Phone, label: "Call", value: brand.phone, href: `tel:${brand.phone.replace(/\s/g, "")}` },
    wa && { icon: MessageCircle, label: "WhatsApp", value: brand.whatsapp, href: `https://wa.me/${wa}` },
    brand.email && { icon: Mail, label: "Email", value: brand.email, href: `mailto:${brand.email}` },
    brand.address && { icon: MapPin, label: "Office", value: brand.address, href: brand.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(brand.address)}` },
    brand.hours && { icon: Clock, label: "Opening hours", value: readableHours(brand.hours), href: brand.mapUrl || "/contact" },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href: string }[];

  return (
    <section className="container-site grid gap-6 py-10 lg:grid-cols-[1fr_22rem] lg:py-8">
      <div className="grid content-start gap-6">
        <Breadcrumbs items={[{ href: "/contact", label: "Contact" }]} />
        <Tag>Contact</Tag>
        <h1 className="text-h1">Talk to our business sales team</h1>
        <p className="max-w-2xl text-lead text-muted-ink">Tell us what your team does and what you need. We reply with advice and B2B pricing, usually within a working day.</p>
        <QuoteForm brand={brand} industries={nav.industries.map((i) => ({ slug: i.slug, name: i.name }))} prefill={{ industry: "", product: null, category: "" }} />
      </div>
      <aside className="grid content-start gap-3">
        {lines.map((l) => (
          <a key={l.label} href={l.href} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex items-start gap-3 rounded-card bg-panel p-5 transition-colors hover:bg-surface-soft">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-900 text-on-brand">
              <l.icon className="size-4" />
            </span>
            <span className="grid gap-0.5">
              <span className="text-sm text-muted-ink">{l.label}</span>
              <span className="font-semibold text-ink">{l.value}</span>
            </span>
          </a>
        ))}
        <a href={channel} target="_blank" rel="noreferrer" data-track="whatsapp-channel" className="flex items-start gap-3 rounded-card bg-band p-5 text-white transition-colors hover:bg-band-soft">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-highlight">
            <Megaphone className="size-4" />
          </span>
          <span className="grid gap-0.5">
            <span className="font-semibold">Join our WhatsApp Channel for daily stock updates</span>
            <span className="text-sm text-white/75">New arrivals and wholesale offers</span>
          </span>
        </a>
        {/* customer support for online orders (Google Merchant Center, owner 2026-12-02) */}
        <div className="grid gap-1 rounded-card bg-panel p-5 text-sm">
          <span className="text-muted-ink">Orders, delivery, returns and refunds</span>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-ink hover:text-brand-900">
            {SUPPORT_EMAIL}
          </a>
          <span className="mt-1 text-xs text-muted-ink">
            See our{" "}
            <Link href="/shipping" className="font-semibold text-brand-800 hover:underline">
              shipping
            </Link>{" "}
            and{" "}
            <Link href="/returns" className="font-semibold text-brand-800 hover:underline">
              returns
            </Link>{" "}
            policies.
          </span>
        </div>
        <div className="grid gap-1 rounded-card bg-panel p-5 text-sm">
          <span className="text-muted-ink">Software queries (EazyTime, attendance, access control)</span>
          {SOFTWARE_EMAILS.map((e) => (
            <a key={e} href={`mailto:${e}`} className="font-semibold text-ink hover:text-brand-900">
              {e}
            </a>
          ))}
        </div>
        <p className="px-1 text-sm text-muted-ink">
          Delivery across the Emirates, with a UAE VAT invoice. {brand.name} is a trading name of {LEGAL_NAME}, trade licence {TRADE_LICENCE.number} ({TRADE_LICENCE.authority}), TRN {VAT_TRN}.
        </p>
      </aside>
      <SalesTeam title="Or message a specialist directly" className="mt-2 lg:col-span-2" />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ContactPage",
          url: `${SITE_URL}/contact`,
          mainEntity: { "@id": `${SITE_URL}/#organization`, "@type": "Organization", name: brand.name, legalName: LEGAL_NAME, url: SITE_URL, email: brand.email || undefined, telephone: brand.phone || undefined, address: postalAddress(brand.address) },
        }}
      />
    </section>
  );
}
