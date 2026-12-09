import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { LIST_PAGE } from "@/components/list-page";
import { PageToolbar } from "@/components/page-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireStock } from "@/lib/auth/session";
import { ADJUSTMENT_KIND, listAdjustments } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { longDay, money } from "@/lib/quotation";

export const metadata = { title: "Stock adjustments · Zeronix Accounts" };

/** Stock adjustments: the opening count, stock counts, write-offs and stock used on projects (SA-…). */
export default async function AdjustmentsPage() {
  const access = await requireStock();
  const rows = await listAdjustments(await currentOrgId());
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Stock adjustments" meta="Counts, write-offs and stock used on projects">
        {access.accountant && (
          <Button size="sm" className="ml-auto" nativeButton={false} render={<Link href="/accounts/stock/adjustments/new" />}>
            <Plus /> New adjustment
          </Button>
        )}
      </PageToolbar>
      <DataTable
        noun="adjustment"
        total={rows.length}
        acrossPages={false}
        selectable={false}
        empty="No adjustments yet. The opening count is made when stock starts (Accounts › Settings › Stock)."
        columns={[{ label: "Number" }, { label: "Date", className: "hidden sm:table-cell" }, { label: "Kind" }, { label: "Reason", className: "hidden md:table-cell" }, { label: "Items", className: "hidden sm:table-cell text-right" }, { label: "Value", className: "text-right" }]}
        rows={rows.map((r) => ({
          id: r.id,
          href: `/accounts/stock/adjustments/${r.id}`,
          card: (
            <Link href={`/accounts/stock/adjustments/${r.id}`} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className={`font-medium ${r.status === "void" ? "line-through" : ""}`}>{r.number}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {ADJUSTMENT_KIND[r.kind]} · {longDay(r.date)}
                  {r.reason ? ` · ${r.reason}` : ""}
                </div>
              </div>
              <span className="text-sm tabular-nums">{money(r.totalValue)}</span>
            </Link>
          ),
          cells: [
            <span key="n" className={`font-medium ${r.status === "void" ? "line-through" : ""}`}>
              <Link href={`/accounts/stock/adjustments/${r.id}`} className="hover:underline">
                {r.number}
              </Link>
              {r.status === "void" && (
                <Badge variant="outline" className="ml-1.5">
                  Void
                </Badge>
              )}
            </span>,
            <span key="d">{longDay(r.date)}</span>,
            <span key="k">{ADJUSTMENT_KIND[r.kind]}</span>,
            <span key="r" className="block max-w-72 truncate text-muted-foreground">
              {r.reason || "-"}
            </span>,
            <span key="i" className="tabular-nums">
              {r.lines}
            </span>,
            <span key="v" className="tabular-nums">
              {money(r.totalValue)}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
