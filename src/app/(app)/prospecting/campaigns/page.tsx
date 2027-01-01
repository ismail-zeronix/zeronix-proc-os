import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { PAGE_SIZE, Pager, pageParam } from "@/components/pager";
import { Empty } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listCampaigns } from "@/lib/prospecting/outreach";
import { MessageSquarePlus } from "lucide-react";
import { requireOutreachFull } from "@/lib/prospecting/access";

export const metadata = { title: "Campaigns · Zeronix Outreach" };

const STATUS: Record<string, string> = { active: "Running", paused: "Paused", finished: "Finished", draft: "Draft" };

export default async function CampaignsPage({ searchParams }: PageProps<"/prospecting/campaigns">) {
  await requireOutreachFull();
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const { rows, total } = await listCampaigns(page, PAGE_SIZE);
  const n = (c: Record<string, number>, ...keys: string[]) => keys.reduce((s, k) => s + (c[k] ?? 0), 0);
  return (
    <div className="grid gap-3">
      <PageToolbar title="Cold email campaigns" meta={`${total} campaign${total === 1 ? "" : "s"}`}>
        <Button size="sm" nativeButton={false} render={<Link href="/prospecting/campaigns/new" />}>
          <MessageSquarePlus /> New campaign
        </Button>
      </PageToolbar>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table cards>
          <TableHeader>
            <TableRow className="text-xs">
              <TableHead>Campaign</TableHead>
              <TableHead>Sequence</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">To approve</TableHead>
              <TableHead className="text-right">Emailing</TableHead>
              <TableHead className="text-right">Replied</TableHead>
              <TableHead className="text-right">Done</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="py-1.5 font-medium">
                  <Link href={`/prospecting/campaigns/${c.id}`} className="hover:underline">
                    {c.name}
                  </Link>
                  {c.ownerName && <div className="text-xs font-normal text-muted-foreground">{c.ownerName}</div>}
                </TableCell>
                <TableCell className="py-1.5 text-xs">{c.sequenceName}</TableCell>
                <TableCell className="py-1.5 text-xs">{STATUS[c.status] ?? c.status}</TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">{n(c.counts, "draft")}</TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">{n(c.counts, "active", "paused")}</TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">{n(c.counts, "replied")}</TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">{n(c.counts, "completed", "stopped", "bounced", "unsubscribed")}</TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Empty>No campaigns yet. Press New campaign to pick an audience and a sequence.</Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Pager path="/prospecting/campaigns" params={sp} page={page} total={total} />
    </div>
  );
}
