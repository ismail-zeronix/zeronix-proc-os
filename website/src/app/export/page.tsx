import { BadgeCheck, Boxes, FileText, Globe2, MessageCircle, PackageCheck, Ship, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { ChannelBand, SalesTeam } from "@/components/brand/sales-team";
import { Breadcrumbs, CtaStrip, Faq, quoteLink } from "@/components/catalog/page-parts";
import { getNav, getSettings } from "@/lib/api";
import { MARKETS, REGIONS, flagSrc } from "@/lib/export-markets";
import { SALES_TEAM, WHATSAPP_CHANNEL, digits } from "@/lib/sales-team";
import { cn } from "@/lib/utils";

export const revalidate = 600;

/**
 * /export (owner 2026-11-29): one page for buyers outside the UAE, reached from the country chips above the home page
 * footer. Every country has its own card (#slug) with flag, main business city and the usual route from Dubai; then
 * how an export order works, the sales team and the WhatsApp Channel. One page, not a page per country: country pages
 * without country-only facts read as doorway pages (website/content/reports/Dubai IT export markets and SEO.md).
 */

export const metadata: Metadata = {
  title: { absolute: "IT Export from Dubai to Africa & Middle East | Zeronix Tech" },
  description: "Laptops, desktops, servers and networking exported from Dubai to Kenya, Tanzania, Ethiopia, Nigeria, Iraq, Saudi Arabia and across Africa and the Middle East.",
  alternates: { canonical: "/export" },
};

const STEPS = [
  { icon: FileText, title: "Send your list", text: "Models, part numbers and quantities, on WhatsApp or by email. A rough list is fine; we suggest the right models." },
  { icon: MessageCircle, title: "Get a quotation", text: "Prices for your quantities from current UAE stock, with what is ready now and what needs ordering." },
  { icon: BadgeCheck, title: "Confirm the order", text: "Export orders are agreed with our export desk on WhatsApp or by email, not through the online checkout. Price, payment terms and hand-over are confirmed with you." },
  { icon: PackageCheck, title: "Packed for the trip", text: "Brand-new, sealed boxes, packed and labelled per your instructions, with photos on WhatsApp before we hand them over." },
  { icon: Ship, title: "Hand-over in Dubai", text: "We deliver to your cargo agent or freight forwarder in Dubai, or you collect from us." },
  { icon: Truck, title: "Documents that travel", text: "Invoice and packing list with models, part numbers and quantities, as your agent and customs need them." },
];

const FAQ = [
  { q: "Which countries do you export to?", a: `We sell to buyers in ${MARKETS.length} countries across Africa and the Middle East, from Kenya, Tanzania and Ethiopia to Nigeria, Ghana, Iraq and Saudi Arabia. The full list is on this page.` },
  { q: "Do you arrange shipping?", a: "Most buyers use their own cargo agent or freight forwarder in Dubai, and we deliver the goods to them. Tell us if you need help and we will talk you through the options." },
  { q: "Are the products new and genuine?", a: "Yes. We export brand-new, sealed products in original boxes. Used or refurbished stock is never mixed into an order." },
  { q: "What do I need to start?", a: "A list of what you need and your company details. Our export desk replies on WhatsApp, usually the same working day." },
  { q: "Is there a minimum order?", a: "No fixed minimum for most products. Bigger quantities get better prices, so tell us your quantities when you ask." },
];

export default async function ExportPage() {
  const [{ brand }, nav] = await Promise.all([getSettings(), getNav()]);
  const channel = brand.whatsappChannel ?? WHATSAPP_CHANNEL;
  const desk = SALES_TEAM.find((p) => /export|overseas/i.test(p.role)) ?? SALES_TEAM[0];
  const deskWa = digits(desk.phone);

  return (
    <div className="page-grey bg-page pb-4 sm:pb-6">
      {/* hero */}
      <section className="frame relative mt-2 overflow-hidden bg-band text-white">
        <LogoMark inverse className="pointer-events-none absolute -right-10 -bottom-12 h-auto w-56 opacity-[0.06] sm:-right-6 sm:w-80 lg:right-8 lg:-bottom-16 lg:w-104" />
        <div className="relative container-site grid gap-5 px-5 py-6 sm:gap-6 sm:px-8 sm:py-10 lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-10 lg:px-12 lg:py-14">
          <div className="grid content-start gap-3 sm:gap-4 lg:gap-5">
            <Breadcrumbs items={[{ href: "/export", label: "Export" }]} onDark />
            <h1 className="font-heading text-[1.625rem] leading-[1.15] font-semibold tracking-[-0.02em] text-white sm:text-4xl lg:text-[2.75rem]">
              IT export from Dubai to <span className="text-highlight">Africa and the Middle East</span>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-white/80 sm:text-lead">
              Laptops, desktops, workstations, servers and networking for resellers, traders and companies outside the UAE. We quote from Dubai stock, pack
              for the trip and hand over to your cargo agent.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:flex-wrap sm:gap-3">
              {deskWa && (
                <a
                  href={`https://wa.me/${deskWa}?text=${encodeURIComponent(`Hi ${desk.short}, I'd like an export quotation.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-band-btn px-2.5 text-xs font-semibold text-band-btn-ink transition-colors hover:bg-band-btn-hover sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  <MessageCircle className="size-3.5 sm:size-4" /> WhatsApp {desk.short}
                </a>
              )}
              <Link
                href={quoteLink({ product: "Export order" })}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/30 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
              >
                <FileText className="size-3.5 sm:size-4" /> Send your list
              </Link>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat value={String(MARKETS.length)} label="countries we ship to" />
            <Stat value="Dubai" label="stock and hand-over" />
            <Stat value="New" label="sealed boxes only" />
          </dl>
        </div>
      </section>

      {/* how it works */}
      <Panel>
        <h2 className="text-h2">How export orders work</h2>
        <p className="mt-1 text-sm text-muted-ink">The same six steps for every country, whether it is ten laptops or a container.</p>
        <ol className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((x, i) => (
            <li key={x.title} className="flex gap-3 rounded-lg bg-surface-soft p-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-band text-highlight">
                <x.icon className="size-4.5" />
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

      {/* what we export */}
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-h2">What we export</h2>
            <p className="mt-1 text-sm text-muted-ink">Business and consumer IT from the brands buyers ask for, plus the full networking range.</p>
          </div>
          <Link href="/wholesale" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-900 hover:underline">
            <Boxes className="size-4" /> See today&apos;s wholesale list
          </Link>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {nav.categories.slice(0, 14).map((c) => (
            <li key={c.slug}>
              <Link href={`/products/${c.slug}`} className="inline-flex h-8 items-center rounded-full border border-line bg-surface-soft px-3 text-[0.8125rem] text-ink transition-colors hover:border-brand-900 hover:bg-brand-900 hover:text-on-brand">
                {c.name}
              </Link>
            </li>
          ))}
          {["Ubiquiti", "MikroTik", "Grandstream", "Ruijie", "Cisco", "Huawei"].map((b) => (
            <li key={b}>
              <Link href={`/wholesale?q=${encodeURIComponent(b)}`} className="inline-flex h-8 items-center rounded-full border border-line bg-surface-soft px-3 text-[0.8125rem] text-ink transition-colors hover:border-brand-900 hover:bg-brand-900 hover:text-on-brand">
                {b} networking
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {/* the countries */}
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[0.6875rem] font-semibold tracking-[0.08em] text-brand-900 uppercase">
              <Globe2 className="size-3.5" /> {MARKETS.length} countries
            </span>
            <h2 className="mt-2 text-h2">Countries we ship to</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-ink">
              The main business city and the usual way goods travel from Dubai. Routes are a guide: your cargo agent confirms the best one for each order.
            </p>
          </div>
        </div>
        <nav aria-label="Regions" className="mt-3 flex flex-wrap gap-1.5">
          {REGIONS.map((r) => (
            <a key={r} href={`#${regionId(r)}`} className="inline-flex h-8 items-center rounded-full bg-band px-3 text-[0.8125rem] font-medium text-white transition-colors hover:bg-band-soft">
              {r}
            </a>
          ))}
        </nav>
        <div className="mt-5 grid gap-6">
          {REGIONS.map((r) => (
            <section key={r} id={regionId(r)} aria-labelledby={`${regionId(r)}-h`} className="scroll-mt-28">
              <h3 id={`${regionId(r)}-h`} className="flex items-center gap-2 border-b border-dotted border-muted-ink/40 pb-2 font-heading text-lg font-semibold">
                {r} <span className="text-xs font-medium text-muted-ink">{MARKETS.filter((x) => x.region === r).length}</span>
              </h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {MARKETS.filter((x) => x.region === r).map((x) => (
                  <li key={x.slug} id={x.slug} className="scroll-mt-28 rounded-xl target:ring-2 target:ring-brand-900">
                    <div className={cn("flex h-full gap-3 rounded-xl border p-3.5 transition-colors hover:border-brand-900", x.focus ? "border-brand-900/30 bg-surface-soft" : "border-line bg-panel")}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a 1 KB flag needs no optimiser */}
                      <img src={flagSrc(x)} alt={`Flag of ${x.name}`} width={40} height={27} loading="lazy" decoding="async" className="mt-0.5 h-[27px] w-10 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10" />
                      <span className="grid min-w-0 gap-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink">{x.name}</span>
                          {x.focus && <span className="rounded-md bg-band px-1.5 py-px text-[0.625rem] font-semibold text-highlight uppercase">Popular</span>}
                        </span>
                        <span className="text-xs text-muted-ink">
                          <b className="font-medium text-ink">Business hub:</b> {x.hub}
                        </span>
                        <span className="flex gap-1 text-xs text-muted-ink">
                          <Ship aria-hidden className="mt-0.5 size-3.5 shrink-0 text-brand-700" /> {x.route}
                        </span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Panel>

      {/* the people */}
      <Panel>
        <SalesTeam title="Talk to our export desk" lead="Message the person who handles your market directly. Eisa looks after Africa and overseas buyers; Nabeel handles bulk orders for the UAE and the Middle East." message="I'd like an export quotation." />
      </Panel>
      <section className="container-site mt-1.5 sm:mt-3">
        <ChannelBand href={channel} />
      </section>

      <Faq items={FAQ} title="Export questions" />
      <CtaStrip title="Have a list ready?" text="Send models and quantities as they are. We reply with prices from Dubai stock and what is ready to ship." quoteHref={quoteLink({ product: "Export order" })} label={brand.ctaLabel} />
    </div>
  );
}

const regionId = (r: string) => r.toLowerCase().replace(/\s+/g, "-");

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
