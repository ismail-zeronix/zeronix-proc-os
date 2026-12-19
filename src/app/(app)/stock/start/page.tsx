import Link from "next/link";
import { redirect } from "next/navigation";
import { Block, Page, PageHead } from "@/components/app/page";
import { requireFeature } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { stockItemOptions, stockStartInfo } from "@/lib/inventory/data";
import { addDays } from "@/lib/quotation";
import { StartStockForm } from "../stock-ui";

export const metadata = { title: "Start stock" };

/** Once per company: the day stock starts and what is on the shelf that morning. */
export default async function StartStockPage() {
  const access = await requireFeature("stock", "books.edit");
  const [start, items] = await Promise.all([stockStartInfo(access.orgId), stockItemOptions(access.orgId)]);
  if (start.stockStart) redirect("/settings/items");
  const today = dubaiToday();
  // the first day stock may start: the books' own start, and after the closed periods
  const minDate = [start.cutover, start.lockDate ? addDays(start.lockDate, 1) : null].filter((d): d is string => !!d).sort().pop() ?? today;
  return (
    <Page narrow>
      <PageHead title="Start stock" hint="Choose the day, and count what is on the shelf that morning." back={{ href: "/settings/items", label: "Settings" }} />
      <Block>
        <p className="mb-3 text-sm text-muted-foreground">
          From that day on supplier bills add to stock and invoices take from it, at average cost. Papers dated before it never move stock. No counting by item? Then{" "}
          <Link href="/closing-stock" className="font-medium text-primary hover:underline">
            value the shelf at month end
          </Link>{" "}
          instead.
        </p>
        {!start.cutover ? (
          <p className="text-sm">
            Stock is part of your books, so{" "}
            <Link href="/journals/opening" className="font-medium text-primary hover:underline">
              choose the day your books start
            </Link>{" "}
            first.
          </p>
        ) : !items.length ? (
          <p className="text-sm">
            No item keeps stock yet. Open the goods you count in{" "}
            <Link href="/items" className="font-medium text-primary hover:underline">
              Items
            </Link>{" "}
            and switch “Keep stock” on, then come back.
          </p>
        ) : (
          <StartStockForm today={today} minDate={minDate > today ? today : minDate} booksStart={start.cutover} inBooks={start.inBooks} items={items} />
        )}
      </Block>
    </Page>
  );
}
