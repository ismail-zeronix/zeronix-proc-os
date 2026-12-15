import { notFound } from "next/navigation";
import { requireApp } from "@/lib/auth/session";
import { CAMPAIGN_SECTION_LABELS } from "@/lib/website/campaign-core";
import { getCampaign } from "@/lib/website/campaigns";
import { promoResults, resultsPeriod } from "@/lib/website/promo-results";
import { PromoResultsView } from "../../../promo-results-view";

export const metadata = { title: "Campaign results · Zeronix Website" };

const SITE = (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");

/** Website › Campaigns › Results: how one offer page did (during the offer by default, or the last 30 / 90 days). */
export default async function CampaignResultsPage({ params, searchParams }: PageProps<"/website/campaigns/[id]/results">) {
  await requireApp("website");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const row = /^\d+$/.test(id) ? await getCampaign(Number(id)) : null;
  if (!row) notFound();
  // eslint-disable-next-line react-hooks/purity -- a server render: "now" is read once per request
  const period = resultsPeriod(String(sp.range ?? ""), row, Date.now());
  const results = await promoResults("campaign", row.slug, period.from, period.to);
  const sections = new Map([...row.draft.sections, ...(row.content?.sections ?? [])].map((s) => [s.id, s.heading.trim() || (s.type === "hero" ? s.title.trim() : "") || CAMPAIGN_SECTION_LABELS[s.type].label]));
  // in the order they sit on the page (the home strip first, removed sections last)
  const order = [...sections.keys()];
  const at = (id: string) => (id === "home-strip" ? -1 : order.indexOf(id) === -1 ? order.length : order.indexOf(id));
  results.sections.sort((a, b) => at(a.section) - at(b.section));
  const base = `/website/campaigns/${row.id}/results`;
  return (
    <PromoResultsView
      title={row.name}
      kindLabel="offer"
      back="/website/campaigns"
      editHref={`/website/campaigns/${row.id}`}
      publicHref={row.status === "published" ? `${SITE}/offers/${row.slug}` : null}
      results={results}
      from={period.from}
      to={period.to}
      rangeKey={period.key}
      ranges={[...(row.startsAt ? [{ key: "offer", label: "During the offer", href: base }] : []), { key: "30", label: "30 days", href: `${base}?range=30` }, { key: "90", label: "90 days", href: `${base}?range=90` }]}
      sectionLabel={(s) => (s === "home-strip" ? "Home page strip" : s === "" ? "Page" : (sections.get(s) ?? "Removed section"))}
    />
  );
}
