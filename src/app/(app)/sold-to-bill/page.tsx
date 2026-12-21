import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { LIST_PAGE } from "@/components/list-page";
import { PageToolbar } from "@/components/page-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { waitingLines, type WaitingLine } from "@/lib/inventory/waiting";
import { roundQty } from "@/lib/money";
import { companyMoney } from "@/lib/org";
import { longDay } from "@/lib/quotation";

export const metadata = { title: "Sold, to bill" };

/**
 * What was sold and has no supplier bill yet, oldest sale first: items bought for a sale, and stock items sold beyond
 * what was on hand. Until the bill comes the sale's profit is too high, so clear it every day. "Add bill" opens a bill
 * with that invoice's lines ticked.
 */
export default async function WaitingPage() {
  const access = await requirePage("bills.see");
  const { money } = await companyMoney();
  const [lines, first] = await Promise.all([waitingLines(viewerOf(access), { limit: 500 }), sellsFirst()]);
  const make = can(access, "bills.make");
  const groups = new Map<number, WaitingLine[]>();
  for (const l of lines) groups.set(l.invoiceId, [...(groups.get(l.invoiceId) ?? []), l]);
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Sold, to bill" meta={lines.length ? `${lines.length} line${lines.length === 1 ? "" : "s"} · ${money(total)} of sales` : undefined} />
      {!lines.length ? (
        <p className="rounded-xl border bg-card px-4 py-6 text-sm text-muted-foreground">
          All clear: every line sold has its supplier bill.{first ? "" : " This company sells from stock, so only items not kept in stock can wait here."}
        </p>
      ) : (
        <div className="grid gap-3">
          <p className="text-xs text-muted-foreground">Until its bill is entered a sale shows no cost for these lines, so its profit looks too high. Enter the bills before you leave.</p>
          {[...groups.values()].map((g) => (
            <section key={g[0].invoiceId} className="rounded-xl border bg-card">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2">
                <Link href={`/invoices/${g[0].invoiceId}`} className="text-sm font-medium hover:underline">
                  {g[0].invoiceNumber}
                </Link>
                <span className="min-w-0 truncate text-sm">{g[0].customer}</span>
                <span className="text-xs text-muted-foreground">{longDay(g[0].issueDate)}</span>
                {make && (
                  <Button size="xs" variant="outline" className="ms-auto" nativeButton={false} render={<Link href={`/bills/new?invoice=${g[0].invoiceId}`} />}>
                    <FilePlus2 /> Add bill
                  </Button>
                )}
              </header>
              <ul className="divide-y">
                {g.map((l) => (
                  <li key={`${l.kind}-${l.invoiceItemId}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{l.description}</span>
                    {l.sku && (
                      <Link href={`/items/${l.itemId}`} className="text-xs text-muted-foreground hover:underline">
                        {l.sku}
                      </Link>
                    )}
                    <span className="text-xs tabular-nums">
                      {roundQty(l.qty)} {l.unit}
                    </span>
                    <span className="w-28 text-end text-xs tabular-nums text-muted-foreground">{money(l.amount)}</span>
                    <Badge variant={l.kind === "buy" ? "info" : "warning"} className="h-5 px-1.5 text-[11px] font-normal">
                      {l.kind === "buy" ? "Bought for it" : "Sold short"}
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
