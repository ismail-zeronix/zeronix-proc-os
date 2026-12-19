import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block } from "@/components/app/page";
import { AgeingBar } from "@/components/home/ageing-bar";
import { AmountList, HomeColumns } from "@/components/home/home-lists";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { homeFigures, homeNeeds } from "@/lib/home";
import { ageingIn, ageingOut, billsDueSoon, type Ageing } from "@/lib/home-data";
import { dubaiToday } from "@/lib/dates";
import { printersOf } from "@/lib/money";
import { Change } from "./company";
import { AllLink, NeedsBlock, OwesMostBlock, TrendBlock, Wait, type HomeProps } from "./shared";

/** The accountant's home: money in and out, how late it is, the VAT return and the bills to pay next. */
export function MoneyHome({ access, currency }: HomeProps) {
  const inn = can(access, "invoices.see");
  const out = can(access, "bills.see");
  return (
    <>
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <MoneyFigures access={access} currency={currency} />
      </Suspense>
      <HomeColumns
        sideFirstOnPhone
        main={
          <>
            {(inn || out) && (
              <div className={`grid gap-3 ${inn && out ? "xl:grid-cols-2" : ""}`}>
                {inn && (
                  <Suspense fallback={<Wait h="h-28" />}>
                    <AgeingBlock title="Customers owe, by how late" href="/reports?r=aged-ar" load={() => ageingIn(viewerOf(access))} currency={currency} />
                  </Suspense>
                )}
                {out && (
                  <Suspense fallback={<Wait h="h-28" />}>
                    <AgeingBlock title="You owe suppliers, by how late" href="/reports?r=aged-ap" load={ageingOut} currency={currency} />
                  </Suspense>
                )}
              </div>
            )}
            <Suspense fallback={<Wait h="h-72" />}>
              <TrendBlock access={access} currency={currency} title="Sales and costs by month" />
            </Suspense>
            {out && (
              <Suspense fallback={<Wait h="h-40" />}>
                <BillsDue pay={can(access, "payouts.make")} currency={currency} />
              </Suspense>
            )}
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} />
            </Suspense>
            {can(access, "prices.see") && inn && (
              <Suspense fallback={null}>
                <OwesMostBlock access={access} currency={currency} />
              </Suspense>
            )}
          </>
        }
      />
    </>
  );
}

async function MoneyFigures({ access, currency }: HomeProps) {
  // the VAT line of "What needs you": the oldest period that is over and not filed
  const [f, vat] = await Promise.all([homeFigures(access), can(access, "vat.make") ? homeNeeds(access).then((n) => n.find((x) => x.key === "vat") ?? null) : undefined]);
  const p = printersOf(currency);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const list: React.ReactNode[] = [];
  if (f.cash !== undefined) list.push(<Figure key="cash" label="In bank and cash" hint="from the books" href={can(access, "bank.see") ? "/bank" : "/reports"}>{W(f.cash)}</Figure>);
  if (f.owed) list.push(<Figure key="owed" label="Customers owe you" hint={f.owed.late ? <span className="text-danger-fg">{p.whole(f.owed.late)} late</span> : "nothing late"} href="/invoices">{W(f.owed.total)}</Figure>);
  if (f.owes) list.push(<Figure key="owes" label="You owe suppliers" hint={f.owes.soon ? `${p.whole(f.owes.soon)} this week` : "nothing due this week"} href="/bills">{W(f.owes.total)}</Figure>);
  if (vat !== undefined) {
    // "Oct–Dec 2026, due 28 January"
    const [period, due] = vat ? vat.hint.split(", due ") : [];
    list.push(
      <Figure key="vat" label="VAT return" hint={vat ? <span className="text-warning-fg">due {due}</span> : "nothing waiting"} href="/vat">
        {vat ? period : "Up to date"}
      </Figure>,
    );
  }
  if (f.sold) list.push(<Figure key="sold" label="Sold this month" hint={<Change now={f.sold.now} before={f.sold.before} />} href="/invoices?view=all">{W(f.sold.now)}</Figure>);
  if (f.profit) list.push(<Figure key="profit" label="Profit this month" hint={f.profit.sales ? `${Math.round((f.profit.now / f.profit.sales) * 100)}% of income` : "no income yet"} href="/reports">{W(f.profit.now)}</Figure>);
  if (!list.length) return null;
  return <Figures>{list.slice(0, 6)}</Figures>;
}

async function AgeingBlock({ title, href, load, currency }: { title: string; href: string; load: () => Promise<Ageing>; currency: HomeProps["currency"] }) {
  const a = await load();
  const p = printersOf(currency);
  return (
    <Block title={title} hint={a.total ? p.short(a.total) : "nothing owed"} flush>
      <AgeingBar href={href} buckets={a.buckets.map((b) => ({ key: b.key, label: b.label, raw: b.value, value: p.short(b.value) }))} />
    </Block>
  );
}

const dayWords = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

async function BillsDue({ pay, currency }: { pay: boolean; currency: HomeProps["currency"] }) {
  const rows = await billsDueSoon();
  if (!rows.length) return null;
  const p = printersOf(currency);
  const today = dubaiToday();
  return (
    <Block title="Bills to pay next" hint={currency.code} flush action={<AllLink href="/bills">All bills</AllLink>}>
      <AmountList
        lines={rows.map((b) => ({
          id: b.id,
          name: b.supplier || b.number,
          hint: `${b.number} · due ${dayWords(b.due)}`,
          flag: b.due < today ? "late" : undefined,
          amount: p.amount(b.owed),
          href: `/bills/${b.id}`,
          action: pay ? { label: "Pay", href: `/bills/${b.id}` } : undefined,
        }))}
      />
    </Block>
  );
}
