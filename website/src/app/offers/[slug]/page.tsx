import { CalendarClock, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignSection } from "@/components/campaign/sections";
import { PreviewBridge } from "@/components/campaign/preview-bridge";
import { Breadcrumbs, JsonLd } from "@/components/catalog/page-parts";
import { getOffer, getOfferPreview } from "@/lib/api";
import { themeVars } from "@/lib/campaign-layout";
import type { SiteCampaignCard, SiteCampaignPage } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

type Props = PageProps<"/offers/[slug]">;

/** The live campaign, or the draft a signed preview link asks for (Website › Campaigns builder). */
async function load({ params, searchParams }: Props): Promise<SiteCampaignPage | null> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.preview === "string" ? sp.preview : "";
  return token ? getOfferPreview(slug, token) : getOffer(slug);
}

const clip = (s: string) => (s.length <= 160 ? s : `${s.slice(0, 157).replace(/\s+\S*$/, "")}…`);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" });
const when = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dubai" })}`;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const c = await load(props);
  if (!c) return {};
  return {
    title: fitTitle(c.seo.title || c.title),
    description: clip(c.seo.description || c.summary),
    alternates: { canonical: `/offers/${c.slug}` },
    ...(c.image ? { openGraph: { images: [c.image.src] } } : {}),
    ...(c.indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

/** The dates in words: when it runs, or that it is coming or over. */
function datesLine(c: SiteCampaignCard): string {
  if (c.state === "upcoming" && c.startsAt) return `Starts ${when(c.startsAt)} (UAE time)${c.endsAt ? `, runs until ${day(c.endsAt)}` : ""}.`;
  if (c.state === "ended" && c.endsAt) return `This offer ended on ${day(c.endsAt)}. Prices are back to normal.`;
  if (c.endsAt) return `${c.startsAt ? `From ${day(c.startsAt)} until` : "Until"} ${when(c.endsAt)} (UAE time), or while stock lasts.`;
  return "While stock lasts.";
}

/** Heading, short answer and dates: the page's H1 and the paragraph search engines and AI assistants quote. */
function Intro({ c }: { c: SiteCampaignPage }) {
  return (
    <section className="container-site mt-3 sm:mt-5">
      <div className="grid gap-2 rounded-2xl bg-[var(--cp-panel)] p-4 sm:gap-3 sm:p-6">
        <Breadcrumbs
          items={[
            { href: "/offers", label: "Offers" },
            { href: `/offers/${c.slug}`, label: c.name },
          ]}
        />
        <h1 className="font-heading text-2xl leading-tight font-bold text-[var(--cp-ink)] sm:text-4xl">{c.title}</h1>
        {c.summary && <p className="max-w-3xl text-sm leading-6 sm:text-base sm:leading-7">{c.summary}</p>}
        <p className="flex items-start gap-2 text-sm text-[var(--cp-muted)]">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-[var(--cp-primary)]" aria-hidden />
          <span>{datesLine(c)} Prices include VAT and are the products&apos; live prices.</span>
        </p>
      </div>
    </section>
  );
}

/**
 * /offers/{slug}: a campaign page (Website › Campaigns) in its theme, built from sections. Prices are the products' own:
 * a page shows "was" prices only for a sale set on the product, and badges only while the offer runs. An ended offer
 * keeps its address (reused next season) and says it is over.
 */
export default async function OfferPage(props: Props) {
  const c = await load(props);
  if (!c) notFound();
  const preview = Boolean(c.preview);
  const heroFirst = c.sections[0]?.type === "hero";
  const [head, rest] = heroFirst ? [c.sections.slice(0, 1), c.sections.slice(1)] : [[], c.sections];
  const products = [...new Map(c.sections.flatMap((s) => (s.type === "products" ? s.products : [])).map((p) => [p.slug, p])).values()];
  const faq = c.sections.flatMap((s) => (s.type === "faq" ? s.items : []));
  const url = `${SITE_URL}/offers/${c.slug}`;

  return (
    <div style={themeVars(c.colors)} className="bg-[var(--cp-bg)] pb-8 text-[var(--cp-ink)] sm:pb-12" {...(preview ? { "data-cp-preview": "" } : {})}>
      {preview && (
        <>
          <div className="sticky top-0 z-50 bg-amber-400 px-3 py-1.5 text-center text-xs font-semibold text-black">Preview · not live. Click a section to edit it. Search engines never see this.</div>
          <PreviewBridge />
        </>
      )}
      {c.state === "ended" && (
        <div className="container-site pt-3">
          <p className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--cp-soft)] px-4 py-3 text-sm">
            <Info className="size-4 text-[var(--cp-primary)]" aria-hidden /> This offer ended on {c.endsAt ? day(c.endsAt) : "its last day"}. The products below are at their normal prices.
            {c.others.length > 0 && (
              <>
                {" "}
                Running now:{" "}
                {c.others.map((o, i) => (
                  <span key={o.slug}>
                    {i > 0 && ", "}
                    <Link href={`/offers/${o.slug}`} className="font-semibold underline">
                      {o.name}
                    </Link>
                  </span>
                ))}
              </>
            )}
          </p>
        </div>
      )}
      {head.map((s) => (
        <CampaignSection key={s.id} s={s} page={c} preview={preview} />
      ))}
      <Intro c={c} />
      {rest.map((s) => (
        <CampaignSection key={s.id} s={s} page={c} preview={preview} />
      ))}
      {c.others.length > 0 && c.state !== "ended" && (
        <nav aria-label="More offers" className="container-site mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-[var(--cp-muted)]">More offers:</span>
          {c.others.map((o) => (
            <Link key={o.slug} href={`/offers/${o.slug}`} className="rounded-full border border-current/20 bg-[var(--cp-panel)] px-3 py-1 font-medium hover:border-[var(--cp-primary)]">
              {o.name}
            </Link>
          ))}
          <Link href="/offers" className="px-1 font-medium underline">
            All offers
          </Link>
        </nav>
      )}

      {/* a promotion is not an event (Google): a page with its list of products, linked to the site and the products */}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          "@id": `${url}#page`,
          name: c.title,
          description: c.summary,
          url,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          publisher: { "@id": `${SITE_URL}/#organization` },
          dateModified: c.updatedAt,
          ...(c.image ? { primaryImageOfPage: `${SITE_URL}${c.image.src}` } : {}),
          ...(products.length ? { mainEntity: { "@type": "ItemList", numberOfItems: products.length, itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${p.categorySlug}/${p.slug}`, name: p.name })) } } : {}),
        }}
      />
      {faq.length > 0 && <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }} />}
    </div>
  );
}
