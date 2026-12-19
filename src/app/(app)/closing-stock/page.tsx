import Link from "next/link";
import { ClosingStockForm } from "@/components/ledger-ui";
import { PageToolbar } from "@/components/page-toolbar";
import { Empty } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePage } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { stockPosition } from "@/lib/ledger/data";

import { companyMoney, currentOrgId } from "@/lib/org";
import { longDay } from "@/lib/quotation";

export const metadata = { title: "Closing stock" };

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * Valuing the shelf at month or year end, for a company that keeps no stock by item. Goods are a cost when they are
 * bought; what is still on the shelf at the end of the period is taken out of that cost here.
 */
export default async function ClosingStockPage({ searchParams }: PageProps<"/closing-stock">) {
  await requirePage("books.edit");
  const { amount } = await companyMoney();
  const asked = (await searchParams).date;
  const date = isDay(asked) ? asked : dubaiToday();
  const { book, start, byItem, counts } = await stockPosition(await currentOrgId(), date);

  return (
    <div className="grid max-w-4xl gap-3">
      <PageToolbar title="Closing stock" meta="What the stock is worth at month end" />
      {byItem ? (
        <p className="rounded-xl border bg-card p-4 text-sm">
          You keep stock by item since {longDay(byItem)}, so Inventory in the books always equals the units on hand ({amount(book)}). When a count differs, make a{" "}
          <Link href="/adjustments" className="font-medium text-primary hover:underline">
            stock adjustment
          </Link>
          .
        </p>
      ) : start ? (
        <section className="grid gap-2 rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Goods you buy are booked as a cost at once. At the end of the month or year, enter what the goods still on the shelf are worth: that part is taken out of the cost, so the profit is right.
          </p>
          <ClosingStockForm date={date} book={book} today={dubaiToday()} />
        </section>
      ) : (
        <p className="rounded-lg border border-warning/40 bg-warning-subtle px-3 py-2 text-sm">
          The books have not started yet. Choose the day they start in{" "}
          <Link href="/journals/opening" className="underline">
            Start of the books
          </Link>{" "}
          first.
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table cards>
          <TableHeader>
            <TableRow className="text-xs">
              <TableHead>Entry</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Difference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {counts.map((c) => (
              <TableRow key={c.id} className={c.reversedBy || c.isReversal ? "text-muted-foreground" : ""}>
                <TableCell className="py-1.5">
                  <Link href={`/journals/${c.id}`} className="font-mono text-sm font-medium hover:underline">
                    {c.number}
                  </Link>
                  <div className="text-xs text-muted-foreground">{longDay(c.date)}</div>
                </TableCell>
                <TableCell className="py-1.5">
                  {c.memo}
                  {c.reversedBy && (
                    <Badge variant="outline" className="ml-2">
                      Reversed by {c.reversedBy}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">{amount(c.total)}</TableCell>
              </TableRow>
            ))}
            {!counts.length && (
              <TableRow>
                <TableCell colSpan={3}>
                  <Empty>No stock counts yet.</Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
