import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, PageHero } from "@/components/catalog/page-parts";
import { getOffers } from "@/lib/api";
import { CAMPAIGN_THEMES, type SiteCampaignCard } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  const { campaigns } = await getOffers();
  return {
    title: fitTitle("Offers and Seasonal Deals on Business IT in the UAE"),
    description: "Current and upcoming offers from Zeronix Tech in Dubai: seasonal deals on laptops, desktops, monitors and accessories, with UAE warranty and a VAT invoice.",
    alternates: { canonical: "/offers" },
    // nothing to list yet: kept out of search until there is
    ...(campaigns.length ? {} : { robots: { index: false, follow: true } }),
  };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });
const STATE = { live: "On now", upcoming: "Coming soon", ended: "Ended", draft: "Draft" } as const;

function OfferCard({ c }: { c: SiteCampaignCard }) {
  const t = CAMPAIGN_THEMES[c.theme].colors;
  return (
    <Link href={`/offers/${c.slug}`} className="group grid h-full overflow-hidden rounded-card border border-line/70 bg-panel transition-shadow hover:shadow-lift">
      <span className="relative grid h-28 place-items-center px-4 text-center sm:h-32" style={{ background: `linear-gradient(135deg, ${t.heroFrom}, ${t.heroTo})`, color: t.heroInk }}>
        {c.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- the offer's own share picture from /media
          <img src={c.image.src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="font-heading text-lg leading-tight font-bold">{c.name}</span>
        )}
        <span className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold" style={{ background: c.state === "live" ? t.highlight : "rgba(0,0,0,.45)", color: c.state === "live" ? "#111" : "#fff" }}>
          {STATE[c.state]}
        </span>
      </span>
      <span className="grid content-start gap-1 p-3 sm:p-4">
        <span className="font-semibold text-ink group-hover:text-brand-700">{c.title}</span>
        {c.summary && <span className="line-clamp-2 text-xs text-muted-ink sm:text-sm">{c.summary}</span>}
        <span className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-ink">
          <span>{c.state === "upcoming" && c.startsAt ? `Starts ${day(c.startsAt)}` : c.endsAt ? `${c.state === "ended" ? "Ended" : "Until"} ${day(c.endsAt)}` : ""}</span>
          <ChevronRight className="size-4 text-brand-700" aria-hidden />
        </span>
      </span>
    </Link>
  );
}

/** /offers: running offers first, then coming ones, then last season's (their pages come back next year). */
export default async function OffersPage() {
  const { campaigns } = await getOffers();
  const groups = [
    { key: "live", title: "On now", items: campaigns.filter((c) => c.state === "live") },
    { key: "upcoming", title: "Coming soon", items: campaigns.filter((c) => c.state === "upcoming") },
    { key: "ended", title: "Recently ended", items: campaigns.filter((c) => c.state === "ended") },
  ].filter((g) => g.items.length);
  return (
    <>
      <PageHero crumbs={[{ href: "/offers", label: "Offers" }]} tag="Offers" title="Offers and seasonal deals" lead="Seasonal deals on business IT, with live UAE prices, local warranty and a VAT invoice." />
      <section className="container-site grid gap-6 py-6 sm:gap-10 sm:py-10">
        {groups.length ? (
          groups.map((g) => (
            <div key={g.key} className="grid gap-3">
              <h2 className="text-h2 text-ink">{g.title}</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.items.map((c) => (
                  <li key={c.slug}>
                    <OfferCard c={c} />
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="rounded-card bg-panel p-6 text-center text-sm text-muted-ink">
            No offers right now. Meanwhile, <Link href="/products" className="font-semibold text-brand-700 hover:underline">browse all products</Link> or <Link href="/quote" className="font-semibold text-brand-700 hover:underline">ask for B2B pricing</Link>.
          </p>
        )}
      </section>
      {campaigns.length > 0 && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Offers and seasonal deals",
            url: `${SITE_URL}/offers`,
            isPartOf: { "@id": `${SITE_URL}/#website` },
            mainEntity: { "@type": "ItemList", itemListElement: campaigns.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/offers/${c.slug}`, name: c.title })) },
          }}
        />
      )}
    </>
  );
}
