import { BadgeCheck, FileText, Globe2, Lock, MessageCircle, Search, Ship, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs, CtaStrip, Faq, quoteLink } from "@/components/catalog/page-parts";
import { WholesaleList } from "@/components/wholesale/wholesale-list";
import { PostGrid } from "@/components/content/post-card";
import { LogoMark } from "@/components/brand/logo";
import { ChannelBand, SalesTeam } from "@/components/brand/sales-team";
import { PriceGate } from "@/components/wholesale/price-gate";
import { getNav, getPosts, getSettings, getWholesale } from "@/lib/api";
import { WHATSAPP_CHANNEL } from "@/lib/sales-team";

export const revalidate = 600;

/**
 * /wholesale: the trade price list for bulk and export buyers. The rows are the last 14 days of supplier stock from
 * Procurement (new condition, each product once); prices are never sent here. The price column is a blurred placeholder
 * and any row opens the details popup (PriceGate), which lands in Website › Leads for the wholesale desk.
 */

const LEAD =
  "Bulk prices on laptops, desktops, monitors, networking and accessories, from UAE stock refreshed every day. Pick what you need and our wholesale desk sends today's trade price on WhatsApp.";

type Search = { category?: string; brand?: string; q?: string; page?: string };

export async function generateMetadata({ searchParams }: PageProps<"/wholesale">): Promise<Metadata> {
  const s = (await searchParams) as Search;
  // the plain list and its category/page views are indexed; searches and brand filters are not (thin duplicates)
  const thin = Boolean(s.q || s.brand);
  return {
    title: { absolute: "Wholesale Laptops & IT Price List Dubai | Zeronix Tech" },
    description: "Wholesale laptops, desktops, monitors and networking in Dubai: a daily list of UAE stock with bulk trade prices for resellers, companies and export buyers.",
    alternates: { canonical: "/wholesale" },
    robots: thin ? { index: false, follow: true } : undefined,
  };
}

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
};

export default async function WholesalePage({ searchParams }: PageProps<"/wholesale">) {
  const s = (await searchParams) as Search;
  const page = Math.max(1, Number(s.page) || 1);
  const [list, { brand }, guides, nav] = await Promise.all([
    getWholesale({ category: s.category, brand: s.brand, q: s.q, page }),
    getSettings(),
    getPosts({ kind: "guides" }),
    getNav(),
  ]);
  const all = list.categories.reduce((n, c) => n + c.count, 0);
  const wa = brand.whatsapp.replace(/\D/g, "");
  // Website › Settings can replace the channel; "" there hides it
  const channel = brand.whatsappChannel ?? WHATSAPP_CHANNEL;

  return (
    <div className="page-grey bg-page pb-4 sm:pb-6">
      {/* hero */}
      <section className="frame relative mt-2 overflow-hidden bg-band text-white">
        {/* the solid ZeronixTech mark, large and faint, behind the words */}
        <LogoMark inverse className="pointer-events-none absolute -right-10 -bottom-12 h-auto w-56 opacity-[0.06] sm:-right-6 sm:w-80 lg:right-8 lg:-bottom-16 lg:w-104" />
        <div className="relative container-site grid gap-5 px-5 py-6 sm:gap-6 sm:px-8 sm:py-10 lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-10 lg:px-12 lg:py-14">
          <div className="grid content-start gap-3 sm:gap-4 lg:gap-5">
            <Breadcrumbs items={[{ href: "/wholesale", label: "Wholesale" }]} onDark />
            <h1 className="font-heading text-[1.625rem] leading-[1.15] font-semibold tracking-[-0.02em] text-white sm:text-4xl lg:text-[2.75rem]">
              Wholesale laptops &amp; IT, <span className="text-highlight">priced for bulk buyers</span>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-white/80 sm:text-lead">{LEAD}</p>
            <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:flex-wrap sm:gap-3">
              <a href={quoteLink({ product: "Wholesale price list" })} data-gate="" data-track="wholesale-hero" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-band-btn px-2.5 text-xs font-semibold text-band-btn-ink transition-colors hover:bg-band-btn-hover sm:h-11 sm:gap-2 sm:px-5 sm:text-sm">
                <Lock className="size-3.5 sm:size-4" /> Unlock trade prices
              </a>
              {wa && (
                <a href={`https://wa.me/${wa}?text=${encodeURIComponent("Hi, please send me your wholesale price list.")}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/30 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 sm:h-11 sm:gap-2 sm:px-5 sm:text-sm">
                  <MessageCircle className="size-3.5 sm:size-4" /> WhatsApp the desk
                </a>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat value={all ? String(all) : "Daily"} label={all ? "products this fortnight" : "stock updates"} />
            <Stat value={list.updatedAt ? ago(list.updatedAt) : "Daily"} label="last update" />
            <Stat value="B2B" label="VAT invoice" />
          </dl>
        </div>
      </section>

      {/* the list: server-rendered first, then tabs, brands, search and pages load in place */}
      <WholesaleList initial={list} params={{ category: s.category, brand: s.brand, q: s.q, page: s.page }} />

      {/* daily stock updates on the WhatsApp Channel */}
      <section className="container-site mt-1.5 sm:mt-3">
        <ChannelBand href={channel} />
      </section>

      {/* popular searches: categories on the main site and quick searches of this list */}
      <Panel>
        <h2 className="text-h3">Popular wholesale searches</h2>
        <ul className="mt-3 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
          {[
            ...nav.categories.slice(0, 8).map((c) => ({ href: `/products/${c.slug}`, label: `${c.name} in Dubai` })),
            ...["HP laptops", "Dell Latitude", "Lenovo ThinkPad", "MacBook", "Core i7", "Ubiquiti", "MikroTik", "27 inch monitor"].map((q) => ({ href: `/wholesale?q=${encodeURIComponent(q)}`, label: `${q} wholesale` })),
          ].map((k) => (
            <li key={k.href} className="min-w-0">
              <Link
                href={k.href}
                className="flex h-full min-h-9 items-center justify-center rounded-lg border border-line bg-surface-soft px-2.5 py-1.5 text-center text-xs leading-tight text-ink transition-colors hover:border-brand-900 hover:text-brand-900 sm:inline-flex sm:rounded-full sm:px-3 sm:text-[0.8125rem]"
              >
                {k.label}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {/* how it works */}
      <Panel>
        <h2 className="text-h2">How wholesale buying works</h2>
        <ol className="mt-3 grid gap-2.5 sm:mt-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Search, title: "Pick from the list", text: "Choose models from today's stock, or send us your own list of part numbers." },
            { icon: MessageCircle, title: "Get trade prices", text: "Our wholesale desk replies on WhatsApp with prices for your quantities." },
            { icon: FileText, title: "Confirm the order", text: "We hold the stock and send a proforma or quotation with a VAT invoice." },
            { icon: Truck, title: "Collect or deliver", text: "Collect in Dubai, get it delivered across the UAE, or hand it to your cargo agent." },
          ].map((x, i) => (
            <li key={x.title} className="flex gap-3 rounded-lg bg-surface-soft p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-900">
                <x.icon className="size-4" />
              </span>
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold">
                  {i + 1}. {x.title}
                </span>
                <span className="text-xs leading-relaxed text-muted-ink">{x.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </Panel>

      {/* overseas buyers */}
      <Panel>
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr] lg:gap-8">
          <div className="grid content-start gap-2">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[0.6875rem] font-semibold tracking-[0.08em] text-brand-900 uppercase">
              <Globe2 className="size-3.5" /> Export buyers
            </span>
            <h2 className="text-h2">Buying from outside the UAE?</h2>
            <p className="text-sm text-muted-ink">
              Dubai is the trading hub for IT going to Africa, the Middle East and Asia. We work with resellers and traders who buy here and ship home, and
              we keep the paperwork simple.
            </p>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {[
              { icon: Ship, title: "Hand-over to your cargo agent", text: "We pack and label your order and deliver it to your forwarder or cargo agent in Dubai." },
              { icon: FileText, title: "Clear documents", text: "Invoice and packing list with the models, part numbers and quantities your agent needs." },
              { icon: BadgeCheck, title: "Genuine, sealed stock", text: "Brand-new products in original boxes, from authorised distribution and trusted UAE suppliers." },
              { icon: MessageCircle, title: "One contact on WhatsApp", text: "Prices, stock checks and order updates from the same person, on WhatsApp." },
            ].map((x) => (
              <li key={x.title} className="flex gap-3 rounded-lg border border-line p-3">
                <x.icon className="mt-0.5 size-5 shrink-0 text-brand-700" />
                <span className="grid gap-0.5">
                  <span className="text-sm font-semibold">{x.title}</span>
                  <span className="text-xs leading-relaxed text-muted-ink">{x.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      {/* the wholesale desk: the sales team */}
      <Panel>
        <SalesTeam title="Talk to our wholesale desk" message="I'd like wholesale prices." />
      </Panel>

      {/* buying guides */}
      {guides.posts.length > 0 && (
        <Panel>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-h2">Buying guides</h2>
              <p className="mt-1 text-sm text-muted-ink">Know what to order before you ask for prices.</p>
            </div>
            <Link href="/guides" className="shrink-0 text-sm font-semibold text-brand-900 hover:underline">
              All guides
            </Link>
          </div>
          <PostGrid posts={guides.posts.slice(0, 3)} />
        </Panel>
      )}

      <Faq items={FAQ} title="Wholesale questions" />
      <CtaStrip title="Have a list of part numbers?" text="Send it as it is. We check stock across the UAE and reply with trade prices for your quantities." quoteHref={quoteLink({ product: "Wholesale list" })} label={brand.ctaLabel} />
      <PriceGate whatsapp={brand.whatsapp} channel={channel} />
    </div>
  );
}

const FAQ = [
  { q: "Why are the prices hidden?", a: "Wholesale prices change every day with stock and exchange rates, and they depend on quantity. We confirm a live price for your order instead of showing one that may already be out of date." },
  { q: "Is there a minimum order quantity?", a: "No fixed minimum for most products. Bigger quantities get better prices, so tell us how many you need when you ask." },
  { q: "Are the products new and genuine?", a: "Yes. This list shows only brand-new, sealed stock. Used or refurbished items are never mixed in." },
  { q: "Do you sell to buyers outside the UAE?", a: "Yes. Many of our buyers are traders and resellers from abroad. We deliver to your cargo agent or forwarder in Dubai with the documents they need." },
  { q: "How quickly do you reply?", a: "Usually the same working day, on WhatsApp. For the fastest answer, message our wholesale desk directly or use the live chat." },
];

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section className="container-site mt-1.5 sm:mt-3">
      <div className="-mx-3 bg-panel px-3 py-4 sm:mx-0 sm:rounded-xl sm:px-5 sm:py-6">{children}</div>
    </section>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse rounded-lg bg-band-soft px-3 py-2.5 sm:px-4 sm:py-3">
      <dt className="text-[0.6875rem] text-white/70 sm:text-xs">{label}</dt>
      <dd className="font-heading text-lg font-bold tracking-tight text-highlight sm:text-2xl">{value}</dd>
    </div>
  );
}
