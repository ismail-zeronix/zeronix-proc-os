import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block } from "@/components/app/page";
import { AmountList, HomeColumns } from "@/components/home/home-lists";
import { can } from "@/lib/auth/session";
import { viewerOf, type Viewer } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { homeFigures } from "@/lib/home";
import { deliveredLately, ordersToDeliver } from "@/lib/home-data";
import { stockOnHand } from "@/lib/inventory/data";
import { longDay } from "@/lib/quotation";
import { AllLink, NeedsBlock, Wait, type HomeProps } from "./shared";

/** The store's home: what to deliver, what went out, and the stock to watch. */
export function StoreHome({ access, currency }: HomeProps) {
  const v = viewerOf(access);
  const orders = can(access, "orders.see");
  return (
    <>
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <StoreFigures access={access} currency={currency} />
      </Suspense>
      <HomeColumns
        main={
          orders ? (
            <>
              <Suspense fallback={<Wait h="h-64" />}>
                <ToDeliver v={v} deliver={can(access, "deliveries.make")} />
              </Suspense>
              <Suspense fallback={<Wait h="h-40" />}>
                <Delivered v={v} />
              </Suspense>
            </>
          ) : null
        }
        side={
          <>
            {can(access, "stock.see") && (
              <Suspense fallback={<Wait h="h-56" />}>
                <StockToWatch orgId={access.orgId} />
              </Suspense>
            )}
            <Suspense fallback={<Wait h="h-36" />}>
              <NeedsBlock access={access} skip={["deliver"]} />
            </Suspense>
          </>
        }
      />
    </>
  );
}

async function StoreFigures({ access, currency }: HomeProps) {
  const v = viewerOf(access);
  const [f, out] = await Promise.all([homeFigures(access), can(access, "orders.see") ? deliveredLately(v, 0) : null]);
  const list: React.ReactNode[] = [];
  if (f.deliver !== undefined) list.push(<Figure key="deliver" label="Orders to deliver" hint={f.deliver ? "confirmed, still here" : "everything is delivered"} href="/orders">{f.deliver}</Figure>);
  if (out) list.push(<Figure key="today" label="Delivered today" hint={out.today === 1 ? "1 delivery note" : `${out.today} delivery notes`} href="/orders?view=delivered">{out.today}</Figure>);
  if (f.stock) {
    list.push(<Figure key="low" label="Items running low" hint={f.stock.low ? <span className="text-danger-fg">below your own level</span> : "all above your levels"} href="/stock?view=low">{f.stock.low}</Figure>);
    list.push(<Figure key="items" label="Items in stock" hint="with something on the shelf" href="/stock">{f.stock.items}</Figure>);
    if (f.stock.value !== undefined) list.push(<Figure key="value" label="Stock value" hint="at average cost" href="/stock"><MoneyWhole value={f.stock.value} currency={currency} /></Figure>);
  }
  if (!list.length) return null;
  return <Figures>{list}</Figures>;
}

/** Whole days since `day`. */
const since = (day: string, today: string) => Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000));
const dayCount = (n: number) => (n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

async function ToDeliver({ v, deliver }: { v: Viewer; deliver: boolean }) {
  const rows = await ordersToDeliver(v);
  const today = dubaiToday();
  return (
    <Block title="To deliver" hint={rows.length ? "the oldest first" : "nothing waiting"} flush={!!rows.length} action={<AllLink href="/orders">All orders</AllLink>}>
      {rows.length ? (
        <AmountList
          lines={rows.map((o) => ({
            id: o.id,
            name: o.company,
            hint: `${o.number} · ${o.lines} ${o.lines === 1 ? "line" : "lines"} · ordered ${longDay(o.day)}`,
            amount: dayCount(since(o.day, today)),
            // more than three days in the store is worth a word
            flag: since(o.day, today) > 3 ? "waiting" : undefined,
            href: `/orders/${o.id}`,
            action: deliver ? { label: "Deliver", href: `/orders/${o.id}` } : undefined,
          }))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Every confirmed order has gone out.</p>
      )}
    </Block>
  );
}

async function Delivered({ v }: { v: Viewer }) {
  const { rows } = await deliveredLately(v);
  if (!rows.length) return null;
  const today = dubaiToday();
  return (
    <Block title="Delivered lately" flush>
      <AmountList lines={rows.map((o) => ({ id: o.id, name: o.company, hint: [o.dn, `from ${o.number}`].filter(Boolean).join(" · "), amount: o.day === today ? "today" : longDay(o.day), href: `/orders/${o.id}` }))} />
    </Block>
  );
}

/** Items with a level of their own, the shortest first. */
async function StockToWatch({ orgId }: { orgId: number }) {
  const rows = (await stockOnHand(orgId))
    .filter((r) => r.reorderLevel != null)
    .sort((a, b) => a.available - a.reorderLevel! - (b.available - b.reorderLevel!))
    .slice(0, 8);
  return (
    <Block title="Stock to watch" hint={rows.length ? "below your own level is red" : undefined} flush={!!rows.length} action={<AllLink href="/stock">All stock</AllLink>}>
      {rows.length ? (
        <AmountList lines={rows.map((r) => ({ id: r.id, name: r.name, hint: `keep at least ${r.reorderLevel}`, amount: `${r.available} ${r.unit}`, flag: r.available < r.reorderLevel! ? "low" : undefined, href: `/items/${r.id}` }))} />
      ) : (
        <p className="text-sm text-muted-foreground">No item has a lowest level yet. Set one on an item, and it shows here when it runs low.</p>
      )}
    </Block>
  );
}
