import { Boxes } from "lucide-react";
import Link from "next/link";
import { SettingsCard } from "@/components/settings-card";
import { dubaiToday } from "@/lib/dates";
import { stockItemOptions, stockStartInfo } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { addDays, longDay, money } from "@/lib/quotation";
import { requireSettings } from "@/lib/settings/access";
import { StartStockForm, UndoStartButton } from "../../stock/stock-ui";
import { StockPolicy } from "./stock-policy";

export const metadata = { title: "Stock settings · Zeronix Accounts" };

export default async function StockSettingsPage() {
  await requireSettings("stock");
  const orgId = await currentOrgId();
  const [start, items] = await Promise.all([stockStartInfo(orgId), stockItemOptions(orgId)]);
  const today = dubaiToday();
  // the first day stock may start: the books' cut-over, and after the lock date
  const minDate = [start.cutover, start.lockDate ? addDays(start.lockDate, 1) : null].filter((d): d is string => !!d).sort().pop() ?? today;
  return (
    <>
      <StockPolicy key={start.negativeStock} value={start.negativeStock} />
      <SettingsCard icon={Boxes} title="Stock start">
        {start.stockStart ? (
          <>
            <p className="text-sm">
              Stock moves with bills and invoices dated from {longDay(start.stockStart)}.{" "}
              {start.opening ? (
                <>
                  Opening count{" "}
                  <Link href={`/accounts/stock/adjustments/${start.opening.id}`} className="underline">
                    {start.opening.number}
                  </Link>
                  : {money(start.opening.totalValue)}.
                </>
              ) : (
                "It started with nothing on the shelf."
              )}{" "}
              <span className="text-muted-foreground">Documents dated before the start never move stock.</span>
            </p>
            <div>
              <UndoStartButton />
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Not started. Pick the day stock starts and count what is on the shelf that morning. From then on supplier bills add to stock and invoices take from it, at average cost. Documents dated before the start never move stock.</p>
            {!start.cutover ? (
              <p className="text-sm">
                Switch the books on first, with the cut-over date in{" "}
                <Link href="/accounts/settings/opening" className="underline">
                  Opening balances
                </Link>
                . Stock is valued in the ledger.
              </p>
            ) : !items.length ? (
              <p className="text-sm">
                No item tracks stock yet. Tick &ldquo;Track stock&rdquo; on the goods you keep in{" "}
                <Link href="/accounts/items" className="underline">
                  Items
                </Link>
                , then come back to count them.
              </p>
            ) : (
              <StartStockForm today={today} minDate={minDate > today ? today : minDate} balance1310={start.balance1310} items={items} />
            )}
          </>
        )}
      </SettingsCard>
    </>
  );
}
