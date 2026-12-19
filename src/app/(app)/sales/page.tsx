import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block, Page, PageHead } from "@/components/app/page";
import { TrendPanel } from "@/components/charts/trend-panel";
import { AgeingBar } from "@/components/home/ageing-bar";
import { AmountList, HomeColumns } from "@/components/home/home-lists";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { homeFigures, homeNeeds } from "@/lib/home";
import { ageingIn, quotesWaiting, thisMonth } from "@/lib/home-data";
import { printersOf } from "@/lib/money";
import { companyCurrency } from "@/lib/org";
import { collected, invoicesToCollect, salesByWeek, topCustomers } from "@/lib/overview-data";
import { Change } from "../(home)/homes/company";
import { AllLink, NeedsBlock, Wait, type HomeProps } from "../(home)/homes/shared";

export const metadata = { title: "Sales overview" };

/** Sales at a glance: what was sold, what is waiting, who owes, and what needs doing. */
export default async function SalesOverview() {
  const access = await requirePage("invoices.see");
  const currency = await companyCurrency();
  const props = { access, currency };
  return (
    <Page>
      <PageHead title="Sales overview" hint={`${access.seesAll ? "" : "your customers, "}this month${access.vat ? ", before VAT" : ""}`} />
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <SalesFigures {...props} />
      </Suspense>
      <HomeColumns
        main={
          <>
            <Suspense fallback={<Wait h="h-72" />}>
              <Weekly {...props} />
            </Suspense>
            <Suspense fallback={<Wait h="h-64" />}>
              <ToCollect {...props} />
            </Suspense>
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} skip={["billsDue", "low", "vat", "tasks", "deals"]} />
            </Suspense>
            <Suspense fallback={<Wait h="h-56" />}>
              <TopCustomers {...props} />
            </Suspense>
          </>
        }
      />
    </Page>
  );
}

async function SalesFigures({ access, currency }: HomeProps) {
  const v = viewerOf(access);
  const { from, today } = thisMonth();
  const [f, quotes, needs, cash] = await Promise.all([homeFigures(access), can(access, "quotes.see") ? quotesWaiting(v) : null, homeNeeds(access), access.seesAll && can(access, "receipts.see") ? collected(from, today) : null]);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const p = printersOf(currency);
  const toInvoice = needs.find((n) => n.key === "toInvoice");
  return (
    <Figures>
      {f.sold && (
        <Figure label="Sold this month" hint={<Change now={f.sold.now} before={f.sold.before} />} href="/invoices?view=all">
          {W(f.sold.now)}
        </Figure>
      )}
      {cash !== null && (
        <Figure label="Received this month" hint="payments from customers" href="/payments-in">
          {W(cash)}
        </Figure>
      )}
      {quotes && (
        <Figure label="Quotes waiting" hint={quotes.count ? `${quotes.count} sent, no answer yet${quotes.soon ? `, ${quotes.soon} run out soon` : ""}` : "none waiting"} href="/quotes?status=sent">
          {W(quotes.value)}
        </Figure>
      )}
      {f.owed && (
        <Figure label="Customers owe you" hint={f.owed.late ? <span className="text-danger-fg">{p.whole(f.owed.late)} late</span> : "nothing late"} href="/invoices">
          {W(f.owed.total)}
        </Figure>
      )}
      {access.features.has("orders") && (
        <Figure label="Orders to invoice" hint={toInvoice ? toInvoice.hint : "every delivery is invoiced"} href="/orders?view=delivered">
          {toInvoice?.count ?? 0}
        </Figure>
      )}
    </Figures>
  );
}

async function Weekly({ access, currency }: HomeProps) {
  const points = await salesByWeek(viewerOf(access), 10);
  return <TrendPanel title="Sales by week" hint={`${currency.code}${access.vat ? ", before VAT" : ""}, last 10 weeks`} format="aed" points={points} series={[{ key: "sales", label: "Sales", color: "var(--series-1)" }]} />;
}

async function ToCollect({ access, currency }: HomeProps) {
  const v = viewerOf(access);
  const [list, age] = await Promise.all([invoicesToCollect(v, 6), ageingIn(v)]);
  const p = printersOf(currency);
  const today = dubaiToday();
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <Block title="Money to collect" hint={age.total ? `${p.whole(age.total)} owed` : "nothing owed"} flush action={<AllLink href="/invoices">All invoices</AllLink>}>
      {age.total > 0 && (
        <div className="border-b px-3 py-2.5">
          <AgeingBar buckets={age.buckets.map((b) => ({ key: b.key, label: b.label, value: p.whole(b.value), raw: b.value }))} href="/invoices" />
        </div>
      )}
      {list.length ? (
        <AmountList lines={list.map((r) => ({ id: r.id, name: r.customer, hint: `${r.number} · due ${day(r.due)}`, flag: r.due < today ? "late" : undefined, amount: p.amount(r.owed), href: `/invoices/${r.id}` }))} />
      ) : (
        <p className="px-3 py-3 text-sm text-muted-foreground">Every invoice is paid.</p>
      )}
    </Block>
  );
}

async function TopCustomers({ access, currency }: HomeProps) {
  const { from, today } = thisMonth();
  const list = await topCustomers(viewerOf(access), from, today, 5);
  const p = printersOf(currency);
  const open = can(access, "customers.see");
  return (
    <Block title="Top customers this month" hint={currency.code} flush={!!list.length}>
      {list.length ? (
        <AmountList lines={list.map((r) => ({ id: r.id, name: r.name, hint: `${r.invoices} ${r.invoices === 1 ? "invoice" : "invoices"}`, amount: p.amount(r.sold), href: open ? `/customers/${r.id}` : undefined }))} />
      ) : (
        <p className="text-sm text-muted-foreground">No invoices this month yet.</p>
      )}
    </Block>
  );
}

