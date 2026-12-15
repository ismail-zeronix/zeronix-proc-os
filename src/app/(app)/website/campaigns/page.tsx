import { House, Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { LIST_PAGE } from "@/components/list-page";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { requireApp } from "@/lib/auth/session";
import { listCampaigns } from "@/lib/website/campaigns";
import { CAMPAIGN_THEMES } from "@/lib/website/contract";
import { CampaignStateBadge, dubaiWhen } from "./state-badge";

export const metadata = { title: "Campaigns · Zeronix Website" };

/**
 * Dated offer pages at /offers/slug (Christmas & New Year, White Friday, UAE National Day…), built from sections with
 * a live preview. The address is kept and reused each year.
 */
export default async function CampaignsPage({ searchParams }: PageProps<"/website/campaigns">) {
  await requireApp("website");
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const all = await listCampaigns();
  const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <div className={LIST_PAGE}>
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold">Campaigns</h1>
        <span className="hidden text-xs text-muted-foreground sm:inline">Offer pages at /offers/slug, built from sections, with a live preview before they go live</span>
        <span className="ml-auto" />
        <Button size="sm" nativeButton={false} render={<Link href="/website/campaigns/new" />}>
          <Plus /> New campaign
        </Button>
      </div>
      <DataTable
        noun="campaign"
        total={all.length}
        empty="No campaigns yet. Make one for the next season: Christmas & New Year, White Friday or UAE National Day."
        pager={<Pager path="/website/campaigns" params={sp} page={page} total={all.length} showSingle />}
        columns={[{ label: "Name" }, { label: "Web address" }, { label: "Theme" }, { label: "Starts" }, { label: "Ends" }, { label: "State" }]}
        rows={rows.map((r) => ({
          id: r.id,
          href: `/website/campaigns/${r.id}`,
          cells: [
            <span key="n" className="flex items-center gap-1.5">
              <Link href={`/website/campaigns/${r.id}`} className="font-medium hover:underline">
                {r.name}
              </Link>
              {r.promoteHome && <House className="size-3.5 text-muted-foreground" aria-label="On the home page" />}
            </span>,
            <span key="a" className="text-muted-foreground">
              /offers/{r.slug}
            </span>,
            <span key="t" className="text-xs text-muted-foreground">
              {CAMPAIGN_THEMES[r.theme].label}
            </span>,
            <span key="s" className="text-xs tabular-nums">
              {dubaiWhen(r.startsAt)}
            </span>,
            <span key="e" className="text-xs tabular-nums">
              {dubaiWhen(r.endsAt)}
            </span>,
            <span key="st" className="flex items-center gap-1.5">
              <CampaignStateBadge state={r.state} />
              {r.unpublished && <span className="text-[11px] text-amber-600">Changes not published</span>}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
