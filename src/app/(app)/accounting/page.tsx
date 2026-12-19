import Link from "next/link";
import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { BooksHealth } from "@/components/books-health";
import { Page, PageHead } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { HomeColumns } from "@/components/home/home-lists";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { homeFigures, homeNeeds } from "@/lib/home";
import { printersOf } from "@/lib/money";
import { companyCurrency } from "@/lib/org";
import { booksChecks } from "@/lib/ledger/checks";
import { moneyByAccount, owedOut } from "@/lib/overview-data";
import { NeedsBlock, TrendBlock, Wait, type HomeProps } from "../(home)/homes/shared";

export const metadata = { title: "Accounting overview" };

/** The books at a glance: money in the bank, profit, VAT, and whether everything agrees. */
export default async function AccountingOverview() {
  const access = await requirePage("reports.see");
  const currency = await companyCurrency();
  const props = { access, currency };
  return (
    <Page>
      <PageHead title="Accounting overview" hint="from the books" />
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <BookFigures {...props} />
      </Suspense>
      <HomeColumns
        main={
          <>
            <Suspense fallback={<Wait h="h-72" />}>
              <TrendBlock access={access} currency={currency} title="Income and costs by month" months={6} />
            </Suspense>
            <Suspense fallback={<Wait h="h-56" />}>
              <ByAccount {...props} />
            </Suspense>
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} skip={["late", "billsDue", "quotes", "deliver", "toInvoice", "low", "tasks", "deals"]} />
            </Suspense>
            <Suspense fallback={<Wait h="h-56" />}>
              <Health {...props} />
            </Suspense>
          </>
        }
      />
    </Page>
  );
}

async function BookFigures({ access, currency }: HomeProps) {
  const [f, out, needs] = await Promise.all([homeFigures(access), owedOut(), homeNeeds(access)]);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const vat = needs.find((n) => n.key === "vat");
  const owedIn = f.owed?.total ?? 0;
  const p = printersOf(currency);
  return (
    <Figures>
      {f.cash !== undefined && (
        <Figure label="In bank and cash" hint="all accounts, from the books" href={can(access, "bank.see") ? "/bank" : "/chart-of-accounts"}>
          {W(f.cash)}
        </Figure>
      )}
      {f.profit && (
        <Figure label="Profit this month" hint={f.profit.sales ? `${Math.round((f.profit.now / f.profit.sales) * 100)}% of income` : "no income yet"} href="/reports">
          {W(f.profit.now)}
        </Figure>
      )}
      {access.vat && (
        <Figure label="VAT return" hint={vat ? vat.hint : "nothing waiting to file"} href="/vat">
          <span className={vat ? "text-warning-fg" : ""}>{vat ? "To file" : "Up to date"}</span>
        </Figure>
      )}
      <Figure label="Owed to you, net" hint={`${p.whole(owedIn)} in · ${p.whole(out.total)} out`} href="/reports">
        {W(owedIn - out.total)}
      </Figure>
    </Figures>
  );
}

async function ByAccount({ currency }: HomeProps) {
  const list = await moneyByAccount();
  return <HBarPanel title="Money by account" hint={`${currency.code}, today`} views={[{ key: "now", label: "Today", format: "aed", unit: currency.code, empty: "No bank or cash accounts yet", data: list.map((a) => ({ label: a.name, value: a.balance })) }]} />;
}

async function Health({ access, currency }: HomeProps) {
  const { checks } = await booksChecks(access.orgId);
  return (
    <BooksHealth
      checks={checks}
      currency={currency}
      hint="checked now"
      action={
        can(access, "books.edit") && (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/month-end" />}>
            Month end
          </Button>
        )
      }
    />
  );
}
