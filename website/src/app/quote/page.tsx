import { BadgeCheck, Clock, FileText, Globe2, MapPin, PackageCheck, ShieldCheck, Ship } from "lucide-react";
import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/catalog/page-parts";
import { QuoteForm } from "@/components/quote/quote-form";
import { Tag } from "@/components/brand/action";
import { getIndustry, getNav, getProduct, getSettings } from "@/lib/api";

export const metadata: Metadata = {
  title: "Get B2B pricing",
  description: "Send your IT requirements and get a written B2B quote, usually within a working day. Delivery to the UAE mainland or Jebel Ali, and hand-over to your agent or cargo company for overseas buyers.",
  alternates: { canonical: "/quote" },
};

const PROMISES = [
  { icon: Clock, text: "Reply within a working day" },
  { icon: FileText, text: "Written quote with VAT invoice" },
  { icon: MapPin, text: "Mainland or Jebel Ali delivery" },
  { icon: Globe2, text: "Overseas buyers welcome" },
];

const STEPS = [
  "We read your requirements and check UAE stock and the exact part numbers.",
  "You get a written quote with volume pricing, availability and delivery time.",
  "We deliver to your office, your Jebel Ali address, or your agent or cargo company.",
];

const WHY = [
  { icon: BadgeCheck, text: "Genuine, brand-new products from leading brands" },
  { icon: ShieldCheck, text: "Official UAE warranty, with our support behind it" },
  { icon: PackageCheck, text: "UAE stock, delivered across the Emirates" },
];

/**
 * The B2B pricing page (owner 2026-11-29): requirements written freely, delivery choice (mainland, Jebel Ali, overseas
 * via the buyer's agent or cargo), and the reasons to send it here. Filled in from the link that opened it:
 * /quote?industry=real-estate&product=hp-elitebook-840-g11&category=laptops
 */
export default async function QuotePage({ searchParams }: PageProps<"/quote">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 120) : "");
  const [nav, { brand }, product, industry] = await Promise.all([getNav(), getSettings(), one(sp.product) ? getProduct(one(sp.product)).catch(() => null) : null, one(sp.industry) ? getIndustry(one(sp.industry)).catch(() => null) : null]);
  const category = nav.categories.find((c) => c.slug === one(sp.category));

  return (
    <div className="bg-page">
      <section className="container-site grid gap-5 py-5 sm:py-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
        <div className="grid min-w-0 content-start gap-4 sm:gap-5">
          <Breadcrumbs items={[{ href: "/quote", label: brand.ctaLabel }]} />
          <div className="grid gap-3">
            <Tag className="justify-self-start">B2B pricing</Tag>
            <h1 className="text-h1">{industry ? `B2B pricing for your ${industry.name.toLowerCase()} team` : product ? `B2B pricing for the ${product.name}` : "Tell us what you need. We send the best price."}</h1>
            <p className="max-w-2xl text-lead text-muted-ink">Write your requirements in your own words: models, specs, quantities or just what your team does. Our sales team replies with a written quote, availability and delivery time.</p>
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PROMISES.map((p) => (
              <li key={p.text} className="flex items-center gap-2 rounded-lg bg-panel px-3 py-2.5 text-xs font-semibold text-ink sm:text-[0.8125rem]">
                <p.icon className="size-4 shrink-0 text-brand-900" strokeWidth={2} />
                {p.text}
              </li>
            ))}
          </ul>
          <QuoteForm
            brand={brand}
            industries={nav.industries.map((i) => ({ slug: i.slug, name: i.name }))}
            prefill={{ industry: industry?.slug ?? "", product: product ? { slug: product.slug, name: product.name } : null, category: category?.name ?? "" }}
          />
        </div>

        <aside className="grid content-start gap-4 lg:sticky lg:top-16 lg:self-start">
          <div className="mark-corner rounded-card bg-band p-5 text-white sm:p-6">
            <h2 className="font-heading text-lg font-semibold sm:text-xl">What happens next</h2>
            <ol className="mt-4 grid gap-4 text-sm text-white/80">
              {STEPS.map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-highlight font-semibold text-brand-950">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>

          {/* overseas buyers (owner 2026-11-29): hand-over to the buyer's own agent or cargo, payment released after inspection */}
          <div className="rounded-card border border-line/80 bg-panel p-5 sm:p-6">
            <span className="grid size-10 place-items-center rounded-lg bg-surface text-brand-900">
              <Ship className="size-5" strokeWidth={1.75} />
            </span>
            <h2 className="mt-3 font-semibold text-ink">Buying from outside the UAE?</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">Arrange your own agent or cargo company in the UAE. We deliver the goods to them, they inspect the shipment, and the payment is released once they are satisfied. You stay in control from start to finish.</p>
          </div>

          <div className="rounded-card border border-line/80 bg-panel p-5 sm:p-6">
            <span className="grid size-10 place-items-center rounded-lg bg-surface text-brand-900">
              <MapPin className="size-5" strokeWidth={1.75} />
            </span>
            <h2 className="mt-3 font-semibold text-ink">Mainland or Jebel Ali</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">We supply to the UAE mainland or to Jebel Ali Free Zone, whichever suits your business and paperwork.</p>
          </div>

          <ul className="grid gap-2.5 rounded-card border border-line/80 bg-panel p-5 text-sm sm:p-6">
            {WHY.map((w) => (
              <li key={w.text} className="flex items-start gap-2.5 text-ink">
                <w.icon className="mt-0.5 size-4 shrink-0 text-brand-900" strokeWidth={2} />
                {w.text}
              </li>
            ))}
            <li className="mt-1 border-t border-line pt-3 text-xs text-muted-ink">Your details stay with us: we use them only to answer this request.</li>
          </ul>
        </aside>
      </section>
    </div>
  );
}
