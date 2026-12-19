import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block, Page, PageHead } from "@/components/app/page";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { AmountList, HomeColumns } from "@/components/home/home-lists";
import { requirePage } from "@/lib/access/guard";
import { seesCosts } from "@/lib/auth/session";
import { thisMonth } from "@/lib/home-data";
import { stockOnHand } from "@/lib/inventory/data";
import { printersOf } from "@/lib/money";
import { companyCurrency } from "@/lib/org";
import { bestSellers } from "@/lib/overview-data";
import { NeedsBlock, Wait, type HomeProps } from "../(home)/homes/shared";

export const metadata = { title: "Inventory overview" };

const qty = (n: number) => Number(n.toFixed(3)).toLocaleString("en-US");

/** Stock at a glance: what it is worth, what runs low, and what sells. */
export default async function InventoryOverview() {
  const access = await requirePage("stock.see");
  if (!access.features.has("stock")) notFound();
  const currency = await companyCurrency();
  const props = { access, currency };
  return (
    <Page>
      <PageHead title="Inventory overview" hint={seesCosts(access) ? "today, at average cost" : "today"} />
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <StockFigures {...props} />
      </Suspense>
      <HomeColumns
        main={
          <>
            <Suspense fallback={<Wait h="h-72" />}>
              <WhereValue {...props} />
            </Suspense>
            <Suspense fallback={<Wait h="h-64" />}>
              <RunningLow {...props} />
            </Suspense>
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} skip={["late", "billsDue", "quotes", "toInvoice", "vat", "tasks", "deals"]} />
            </Suspense>
            <Suspense fallback={<Wait h="h-56" />}>
              <BestSellers />
            </Suspense>
          </>
        }
      />
    </Page>
  );
}

async function StockFigures({ access, currency }: HomeProps) {
  const list = await stockOnHand(access.orgId);
  const inStock = list.filter((r) => r.onHand > 0);
  const low = list.filter((r) => r.reorderLevel != null && r.available < r.reorderLevel);
  const out = list.filter((r) => r.onHand <= 0);
  const value = list.reduce((t, r) => t + r.stockValue, 0);
  const units = list.reduce((t, r) => t + Math.max(0, r.onHand), 0);
  return (
    <Figures>
      {seesCosts(access) && (
        <Figure label="Stock value" hint={`${inStock.length} items in stock`} href="/stock">
          <MoneyWhole value={value} currency={currency} />
        </Figure>
      )}
      <Figure label="Units on hand" hint={`across ${inStock.length} items`} href="/stock">
        {qty(units)}
      </Figure>
      <Figure label="To reorder" hint={low.length ? low.slice(0, 2).map((r) => r.name).join(", ") : "nothing under its reorder level"} href="/stock?view=low">
        <span className={low.length ? "text-warning-fg" : ""}>{low.length}</span>
      </Figure>
      <Figure label="Out of stock" hint={out.length ? out.slice(0, 2).map((r) => r.name).join(", ") : "every item has stock"} href="/stock">
        <span className={out.length ? "text-danger-fg" : ""}>{out.length}</span>
      </Figure>
    </Figures>
  );
}

async function WhereValue({ access, currency }: HomeProps) {
  const list = (await stockOnHand(access.orgId)).filter((r) => r.onHand > 0);
  const costs = seesCosts(access);
  const top = [...list].sort((a, b) => (costs ? b.stockValue - a.stockValue : b.onHand - a.onHand)).slice(0, 8);
  return (
    <HBarPanel
      title={costs ? "Where the stock value is" : "Most units on hand"}
      hint={costs ? `top items, ${currency.code} at cost` : "top items"}
      views={[costs ? { key: "value", label: "Value", format: "aed", unit: currency.code, empty: "No stock yet", data: top.map((r) => ({ label: r.name, value: r.stockValue, note: `${qty(r.onHand)} ${r.unit}` })) } : { key: "units", label: "Units", format: "count", unit: "units", empty: "No stock yet", data: top.map((r) => ({ label: r.name, value: r.onHand })) }]}
    />
  );
}

async function RunningLow({ access, currency }: HomeProps) {
  const list = (await stockOnHand(access.orgId)).filter((r) => r.reorderLevel != null && r.reorderLevel > 0);
  // the closest to its reorder level first
  const sorted = list.sort((a, b) => a.available / a.reorderLevel! - b.available / b.reorderLevel!).slice(0, 6);
  const p = printersOf(currency);
  return (
    <Block title="Running low" hint="closest to the reorder level first" flush={!!sorted.length}>
      {sorted.length ? (
        <AmountList lines={sorted.map((r) => ({ id: r.id, name: r.name, hint: `reorder at ${qty(r.reorderLevel!)}${seesCosts(access) ? ` · ${p.amount(r.avgCost)} each` : ""}`, flag: r.available < r.reorderLevel! ? "reorder" : undefined, amount: `${qty(r.available)} left`, href: `/items/${r.id}` }))} />
      ) : (
        <p className="text-sm text-muted-foreground">Give items a reorder level to see here what to buy again.</p>
      )}
    </Block>
  );
}

async function BestSellers() {
  const { from, today } = thisMonth();
  const list = await bestSellers(from, today, 5);
  return (
    <Block title="Best sellers this month" hint="units" flush={!!list.length}>
      {list.length ? <AmountList lines={list.map((r) => ({ id: r.id, name: r.name, amount: `${qty(r.qty)} ${r.unit}`, href: `/items/${r.id}` }))} /> : <p className="text-sm text-muted-foreground">Nothing sold this month yet.</p>}
    </Block>
  );
}
