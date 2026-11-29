import { BadgeCheck, Clock, FileText, Globe2, Lock, Mail, MessageCircle, PackageCheck, Phone, Search, Ship, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs, CtaStrip, Faq, quoteLink } from "@/components/catalog/page-parts";
import { Pagination } from "@/components/catalog/pagination";
import { PostGrid } from "@/components/content/post-card";
import { LogoMark } from "@/components/brand/logo";
import { ChannelBand, SalesTeam } from "@/components/brand/sales-team";
import { PriceGate } from "@/components/wholesale/price-gate";
import { getNav, getPosts, getSettings, getWholesale } from "@/lib/api";
import type { SiteWholesaleRow } from "@/lib/contract";
import { WHATSAPP_CHANNEL } from "@/lib/sales-team";
import { readableHours } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const revalidate = 600;

/**
 * /wholesale: the trade price list for bulk and export buyers. The rows are the last 14 days of supplier stock from
 * Procurement (new condition, each product once); prices are never sent here. The price column is a blurred placeholder
 * and any row opens the details popup (PriceGate), which lands in Website › Leads for the wholesale desk.
 */

const TITLE = "Wholesale Laptops & IT Price List in Dubai";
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

/** /wholesale?category=..&brand=..&q=..&page=.. with the empty ones left out. */
function href(s: Search, change: Partial<Search>) {
  const next = { ...s, ...change };
  const q = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => Boolean(e[1]) && !(e[0] === "page" && e[1] === "1")));
  return `/wholesale${q.size ? `?${q}` : ""}`;
}

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
};

const label = (r: SiteWholesaleRow) => [r.brand, r.model, r.partNumber].filter(Boolean).join(" ");

export default async function WholesalePage({ searchParams }: PageProps<"/wholesale">) {
  const s = (await searchParams) as Search;
  const page = Math.max(1, Number(s.page) || 1);
  const [list, { brand }, guides, nav] = await Promise.all([
    getWholesale({ category: s.category, brand: s.brand, q: s.q, page }),
    getSettings(),
    getPosts({ kind: "guides" }),
    getNav(),
  ]);
  const pages = Math.ceil(list.total / list.pageSize);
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

      {/* the list */}
      <section id="list" className="container-site mt-1.5 scroll-mt-28 sm:mt-3">
        <div className="-mx-3 grid gap-3 bg-panel px-3 py-3 sm:mx-0 sm:gap-4 sm:rounded-xl sm:px-5 sm:py-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-h2">{TITLE}</h2>
              <p className="mt-1 text-sm text-muted-ink">New, sealed stock offered in the last 14 days. Prices change daily, so we confirm each one when you ask.</p>
            </div>
            <form action="/wholesale" className="flex w-full gap-2 lg:w-auto">
              {s.category && <input type="hidden" name="category" value={s.category} />}
              <label className="relative flex-1 lg:w-72">
                <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-ink" />
                <input name="q" defaultValue={s.q} placeholder="Model, part number or spec" aria-label="Search the wholesale list" className="h-10 w-full rounded-lg border border-line bg-white pr-3 pl-9 text-sm outline-none focus:border-brand-700" />
              </label>
              <button className="h-10 rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand hover:bg-brand-800">Search</button>
            </form>
          </div>

          {/* category chips, then brands */}
          <nav aria-label="Categories" className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <Chip href={href(s, { category: undefined, brand: undefined, page: undefined })} active={!s.category}>
              All <span className="text-xs opacity-70">{all}</span>
            </Chip>
            {list.categories.map((c) => (
              <Chip key={c.slug} href={href(s, { category: c.slug, brand: undefined, page: undefined })} active={s.category === c.slug}>
                {c.name} <span className="text-xs opacity-70">{c.count}</span>
              </Chip>
            ))}
          </nav>
          {list.brands.length > 1 && (
            <nav aria-label="Brands" className="-mx-3 flex items-center gap-1.5 overflow-x-auto px-3 pb-1 text-sm sm:mx-0 sm:flex-wrap sm:px-0">
              <span className="shrink-0 text-xs font-medium text-muted-ink">Brand:</span>
              {list.brands.map((b) => (
                <Link
                  key={b.name}
                  href={href(s, { brand: s.brand?.toLowerCase() === b.name.toLowerCase() ? undefined : b.name, page: undefined })}
                  className={cn("shrink-0 rounded-md px-2 py-1 text-[0.8125rem] transition-colors", s.brand?.toLowerCase() === b.name.toLowerCase() ? "bg-surface font-semibold text-brand-900" : "text-ink hover:bg-surface-soft")}
                >
                  {b.name} <span className="text-xs text-muted-ink">{b.count}</span>
                </Link>
              ))}
            </nav>
          )}

          {list.rows.length ? (
            <WholesaleTable rows={list.rows} />
          ) : (
            <div className="grid justify-items-center gap-2 rounded-lg border border-dashed border-line px-4 py-10 text-center">
              <PackageCheck className="size-8 text-brand-700" />
              <p className="font-semibold">{s.q || s.brand ? "Nothing matches that search right now" : "Today's list is being updated"}</p>
              <p className="max-w-md text-sm text-muted-ink">Our stock moves fast. Tell us the models and quantities you need and we will source them for you.</p>
              <a href={quoteLink({ product: s.q || "Wholesale sourcing" })} data-gate={s.q || ""} className="mt-1 inline-flex h-10 items-center rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand">
                Ask for a price
              </a>
            </div>
          )}

          <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
            <p className="text-xs text-muted-ink">
              {list.total ? `${(page - 1) * list.pageSize + 1}–${Math.min(page * list.pageSize, list.total)} of ${list.total} products` : ""}
            </p>
            <Pagination page={page} pages={pages} href={(n) => href(s, { page: String(n) }) + "#list"} label="Wholesale list pages" />
          </div>
        </div>
      </section>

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
            ...["HP laptops", "Dell Latitude", "Lenovo ThinkPad", "MacBook", "Core i7", "Ubiquiti", "MikroTik", "27 inch monitor"].map((q) => ({ href: href({}, { q }), label: `${q} wholesale` })),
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

      {/* the wholesale desk: the sales team, then the company lines */}
      <Panel>
        <SalesTeam title="Talk to our wholesale desk" message="I'd like wholesale prices." />
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {wa && <Contact icon={MessageCircle} label="Sales WhatsApp" value={`+${wa}`} href={`https://wa.me/${wa}`} />}
          {brand.phone && <Contact icon={Phone} label="Call" value={brand.phone} href={`tel:${brand.phone.replace(/s/g, "")}`} />}
          {brand.email && <Contact icon={Mail} label="Email" value={brand.email} href={`mailto:${brand.email}`} />}
          {brand.hours && <Contact icon={Clock} label="Hours" value={readableHours(brand.hours)} />}
        </ul>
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

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors",
        active ? "border-brand-900 bg-brand-900 font-semibold text-on-brand" : "border-line bg-panel text-ink hover:border-brand-900",
      )}
    >
      {children}
    </Link>
  );
}

function Contact({ icon: Icon, label, value, href }: { icon: typeof Phone; label: string; value: string; href?: string }) {
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-900">
        <Icon className="size-4" />
      </span>
      <span className="grid min-w-0">
        <span className="text-xs text-muted-ink">{label}</span>
        <span className="truncate text-sm font-semibold">{value}</span>
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex items-center gap-3 rounded-lg border border-line p-3 transition-colors hover:border-brand-900">
          {body}
        </a>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-line p-3">{body}</div>
      )}
    </li>
  );
}

/**
 * The list as a table on wide screens and stacked rows on phones. Every row and its "Get price" link carry data-gate,
 * so PriceGate opens the popup for that product; the price is a fixed blurred placeholder, never a real number.
 */
function WholesaleTable({ rows }: { rows: SiteWholesaleRow[] }) {
  return (
    <div className="-mx-3 overflow-hidden border-y border-line sm:mx-0 sm:rounded-lg sm:border">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="hidden bg-surface-soft text-xs text-muted-ink md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Product</th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold lg:table-cell">Specs</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Stock</th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold xl:table-cell">Updated</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Trade price</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const name = label(r);
            return (
              <tr key={r.id} data-gate={name} className="grid cursor-pointer grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-3 py-3 transition-colors hover:bg-surface-soft md:table-row md:p-0">
                <td className="min-w-0 md:px-4 md:py-3">
                  <span className="text-[0.6875rem] font-semibold tracking-wide text-brand-700 uppercase">
                    {r.brand} · {r.category}
                  </span>
                  <a href={quoteLink({ product: name })} data-gate={name} className="block font-semibold text-ink hover:text-brand-900">
                    {r.model}
                  </a>
                  {r.partNumber && <span className="block text-xs text-muted-ink">{r.partNumber}</span>}
                  {r.specs && <span className="mt-0.5 block text-xs text-muted-ink lg:hidden">{r.specs}</span>}
                </td>
                <td className="hidden max-w-sm px-4 py-3 text-xs text-muted-ink lg:table-cell">{r.specs}</td>
                <td className="col-start-1 row-start-2 md:px-4 md:py-3">
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", r.availability === "ready" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
                    <span className={cn("size-1.5 rounded-full", r.availability === "ready" ? "bg-emerald-500" : "bg-amber-500")} />
                    {r.availability === "ready" ? "Ready stock" : "On order"}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-xs whitespace-nowrap text-muted-ink xl:table-cell">{ago(r.updatedAt)}</td>
                <td className="col-start-2 row-span-2 row-start-1 self-center text-right md:px-4 md:py-3">
                  <span className="flex flex-col items-end gap-1">
                    <span aria-hidden className="pointer-events-none font-heading text-base font-bold text-ink blur-[5px] select-none">
                      AED 0,000
                    </span>
                    <span className="sr-only">Price on request</span>
                    <a href={quoteLink({ product: name })} data-gate={name} className="inline-flex items-center gap-1 rounded-md bg-brand-900 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-on-brand hover:bg-brand-800">
                      <Lock className="size-3" /> Get price
                    </a>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
