import { notFound } from "next/navigation";
import { requireApp } from "@/lib/auth/session";
import { getCollection } from "@/lib/website/collections";
import { promoResults, resultsPeriod } from "@/lib/website/promo-results";
import { PromoResultsView } from "../../../promo-results-view";

export const metadata = { title: "Collection results · Zeronix Website" };

const SITE = (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");

/** Website › Collections › Results: how one collection page did in the last 30 or 90 days. */
export default async function CollectionResultsPage({ params, searchParams }: PageProps<"/website/collections/[id]/results">) {
  await requireApp("website");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const row = /^\d+$/.test(id) ? await getCollection(Number(id)) : null;
  if (!row) notFound();
  // eslint-disable-next-line react-hooks/purity -- a server render: "now" is read once per request
  const period = resultsPeriod(sp.range === "90" ? "90" : "30", null, Date.now());
  const results = await promoResults("collection", row.slug, period.from, period.to);
  const base = `/website/collections/${row.id}/results`;
  return (
    <PromoResultsView
      title={row.name}
      kindLabel="collection"
      back="/website/collections"
      editHref={`/website/collections/${row.id}`}
      publicHref={row.status === "published" ? `${SITE}/collections/${row.slug}` : null}
      results={results}
      from={period.from}
      to={period.to}
      rangeKey={period.key}
      ranges={[
        { key: "30", label: "30 days", href: base },
        { key: "90", label: "90 days", href: `${base}?range=90` },
      ]}
      sectionLabel={() => "Product list"}
    />
  );
}
