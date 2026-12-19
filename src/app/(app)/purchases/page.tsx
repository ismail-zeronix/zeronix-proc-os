import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block, Page, PageHead } from "@/components/app/page";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { AgeingBar } from "@/components/home/ageing-bar";
import { AmountList, HomeColumns } from "@/components/home/home-lists";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { ageingOut, billsDueSoon, thisMonth } from "@/lib/home-data";
import { lastMonths } from "@/lib/home";
import { printersOf } from "@/lib/money";
import { companyCurrency } from "@/lib/org";
import { owedOut, paidOut, spendByCategory, topSuppliers } from "@/lib/overview-data";
import { purchaseOrderPage } from "@/lib/purchase-orders-data";
import { categoryLabel, isCostOfSales } from "@/lib/purchases";
import { addDays } from "@/lib/quotation";
import { AllLink, NeedsBlock, Wait, type HomeProps } from "../(home)/homes/shared";

export const metadata = { title: "Purchases overview" };

/** Purchases at a glance: what was bought and spent, what is owed to suppliers and what to pay next. */
export default async function PurchasesOverview() {
  const access = await requirePage("bills.see");
  const currency = await companyCurrency();
  const props = { access, currency };
  return (
    <Page>
      <PageHead title="Purchases overview" hint={access.vat ? "this month, before VAT" : "this month"} />
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <BuyFigures {...props} />
      </Suspense>
      <HomeColumns
        main={
          <>
            <Suspense fallback={<Wait h="h-72" />}>
              <Spending {...props} />
            </Suspense>
            <Suspense fallback={<Wait h="h-64" />}>
              <ToPay {...props} />
            </Suspense>
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} skip={["late", "quotes", "deliver", "toInvoice", "low", "vat", "tasks", "deals"]} />
            </Suspense>
            <Suspense fallback={<Wait h="h-56" />}>
              <TopSuppliers {...props} />
            </Suspense>
          </>
        }
      />
    </Page>
  );
}

async function BuyFigures({ access, currency }: HomeProps) {
  const { from, today } = thisMonth();
  const pos = can(access, "purchaseOrders.see");
  const [spend, owed, paid, ordered] = await Promise.all([spendByCategory(from, today), owedOut(), can(access, "payouts.see") ? paidOut(from, today) : null, pos ? purchaseOrderPage("open", { page: 1, size: 1, offset: 0, sort: "date", dir: "desc", q: "" }) : null]);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const p = printersOf(currency);
  const goods = spend.filter((s) => isCostOfSales(s.category)).reduce((t, s) => t + s.net, 0);
  const running = spend.filter((s) => !isCostOfSales(s.category)).reduce((t, s) => t + s.net, 0);
  return (
    <Figures>
      <Figure label="Bought this month" hint="goods and services to sell" href="/bills">
        {W(goods)}
      </Figure>
      <Figure label="Expenses this month" hint={spend.filter((s) => !isCostOfSales(s.category)).slice(0, 3).map((s) => categoryLabel(s.category).toLowerCase()).join(", ") || "none yet"} href="/expenses">
        {W(running)}
      </Figure>
      <Figure label="You owe suppliers" hint={owed.late ? <span className="text-danger-fg">{p.whole(owed.late)} late</span> : "nothing late"} href="/bills">
        {W(owed.total)}
      </Figure>
      {ordered && (
        <Figure label="On order" hint={ordered.counts.late ? <span className="text-danger-fg">{ordered.counts.late} late</span> : ordered.counts.open ? `${ordered.counts.open} purchase order${ordered.counts.open === 1 ? "" : "s"}` : "nothing is coming"} href="/purchase-orders">
          {W(ordered.coming.open)}
        </Figure>
      )}
      {paid !== null && (
        <Figure label="Paid this month" hint="to suppliers" href="/payments-out">
          {W(paid)}
        </Figure>
      )}
    </Figures>
  );
}

async function Spending({ access, currency }: HomeProps) {
  const today = dubaiToday();
  const { from } = thisMonth();
  const last = lastMonths(today, 2)[0];
  const [now, before] = await Promise.all([spendByCategory(from, today), spendByCategory(`${last}-01`, addDays(from, -1))]);
  const view = (key: string, label: string, list: typeof now) => ({ key, label, format: "aed" as const, unit: currency.code, empty: "Nothing bought or spent", data: list.map((s) => ({ label: categoryLabel(s.category), value: s.net })) });
  return <HBarPanel title="Spending by kind" hint={access.vat ? `${currency.code}, before VAT` : currency.code} views={[view("now", "This month", now), view("last", "Last month", before)]} />;
}

async function ToPay({ currency }: HomeProps) {
  const [list, age] = await Promise.all([billsDueSoon(6), ageingOut()]);
  const p = printersOf(currency);
  const today = dubaiToday();
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <Block title="Bills to pay" hint={age.total ? `${p.whole(age.total)} owed` : "nothing owed"} flush action={<AllLink href="/bills">All bills</AllLink>}>
      {age.total > 0 && (
        <div className="border-b px-3 py-2.5">
          <AgeingBar buckets={age.buckets.map((b) => ({ key: b.key, label: b.label, value: p.whole(b.value), raw: b.value }))} href="/bills" />
        </div>
      )}
      {list.length ? (
        <AmountList lines={list.map((b) => ({ id: b.id, name: b.supplier, hint: `${b.number} · due ${day(b.due)}`, flag: b.due < today ? "late" : undefined, amount: p.amount(b.owed), href: `/bills/${b.id}` }))} />
      ) : (
        <p className="px-3 py-3 text-sm text-muted-foreground">Every bill is paid.</p>
      )}
    </Block>
  );
}

async function TopSuppliers({ access, currency }: HomeProps) {
  const today = dubaiToday();
  const list = await topSuppliers(addDays(today, -90), today, 5);
  const p = printersOf(currency);
  const open = can(access, "suppliers.see");
  return (
    <Block title="Top suppliers" hint={`last 90 days, ${currency.code}`} flush={!!list.length}>
      {list.length ? (
        <AmountList lines={list.map((s) => ({ id: s.id, name: s.name, hint: `${s.bills} ${s.bills === 1 ? "bill" : "bills"}`, amount: p.amount(s.net), href: open ? `/suppliers/${s.id}` : undefined }))} />
      ) : (
        <p className="text-sm text-muted-foreground">No bills in the last 90 days.</p>
      )}
    </Block>
  );
}
