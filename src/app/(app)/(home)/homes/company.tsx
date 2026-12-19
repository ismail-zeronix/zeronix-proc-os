import { Suspense } from "react";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block } from "@/components/app/page";
import type { Tone } from "@/components/app/status-pill";
import { HomeColumns } from "@/components/home/home-lists";
import { LatestTabs, type LatestList } from "@/components/home/latest-tabs";
import { StageBar } from "@/components/home/stage-bar";
import { TeamTable } from "@/components/home/team-table";
import { WhoIsIn } from "@/components/home/who-is-in";
import { can, type Access } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { homeFigures, latestInvoices } from "@/lib/home";
import { latestPayments, latestQuotes, openDeals, pipeline, teamThisMonth, whoIsIn } from "@/lib/home-data";
import { printersOf } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import { GettingStarted } from "../getting-started";
import { AllLink, NeedsBlock, OwesMostBlock, TrendBlock, Wait, type HomeProps } from "./shared";

/** "+12% on last month so far", in words and a sign, never colour alone. */
export function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <span>nothing at this point last month</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span>same as last month so far</span>;
  return <span className={pct > 0 ? "text-success-fg" : "text-danger-fg"}>{`${pct > 0 ? "▲ +" : "▼ "}${pct}% on last month so far`}</span>;
}

/** The owner's and the admins' home: the whole company in brief. */
export function CompanyHome({ access, currency }: HomeProps) {
  const team = can(access, "invoices.see") && access.seesAll;
  return (
    <>
      {can(access, "settings.edit") && (
        <Suspense fallback={null}>
          <GettingStarted />
        </Suspense>
      )}
      <Suspense fallback={<Wait h="h-[4.625rem]" />}>
        <CompanyFigures access={access} currency={currency} />
      </Suspense>
      <HomeColumns
        sideFirstOnPhone
        main={
          <>
            <Suspense fallback={<Wait h="h-72" />}>
              <TrendBlock access={access} currency={currency} title="Sales and costs by month" />
            </Suspense>
            {team && (
              <Suspense fallback={null}>
                <Team access={access} currency={currency} />
              </Suspense>
            )}
            {can(access, "leads.see") && (
              <Suspense fallback={<Wait h="h-24" />}>
                <Pipeline access={access} currency={currency} />
              </Suspense>
            )}
            <Suspense fallback={<Wait h="h-64" />}>
              <Latest access={access} currency={currency} />
            </Suspense>
          </>
        }
        side={
          <>
            <Suspense fallback={<Wait h="h-44" />}>
              <NeedsBlock access={access} />
            </Suspense>
            {can(access, "prices.see") && can(access, "invoices.see") && (
              <Suspense fallback={null}>
                <OwesMostBlock access={access} currency={currency} />
              </Suspense>
            )}
            {access.features.has("attendance") && access.seesAll && (
              <Suspense fallback={null}>
                <Today />
              </Suspense>
            )}
          </>
        }
      />
    </>
  );
}

async function CompanyFigures({ access, currency }: HomeProps) {
  const [f, deals] = await Promise.all([homeFigures(access), can(access, "leads.see") ? openDeals(viewerOf(access)) : null]);
  const p = printersOf(currency);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const list: React.ReactNode[] = [];
  if (f.sold) list.push(<Figure key="sold" label="Sold this month" hint={<Change now={f.sold.now} before={f.sold.before} />} href="/invoices?view=all">{W(f.sold.now)}</Figure>);
  if (f.profit) list.push(<Figure key="profit" label="Profit this month" hint={f.profit.sales ? `${Math.round((f.profit.now / f.profit.sales) * 100)}% of income` : "no income yet"} href="/reports">{W(f.profit.now)}</Figure>);
  if (f.owed) list.push(<Figure key="owed" label="Customers owe you" hint={f.owed.late ? <span className="text-danger-fg">{p.whole(f.owed.late)} late</span> : "nothing late"} href="/invoices">{W(f.owed.total)}</Figure>);
  if (f.owes) list.push(<Figure key="owes" label="You owe suppliers" hint={f.owes.soon ? `${p.whole(f.owes.soon)} this week` : "nothing due this week"} href="/bills">{W(f.owes.total)}</Figure>);
  if (f.cash !== undefined) list.push(<Figure key="cash" label="In bank and cash" hint="from the books" href={can(access, "bank.see") ? "/bank" : "/reports"}>{W(f.cash)}</Figure>);
  if (deals)
    list.push(
      <Figure key="deals" label="Open deals" hint={deals.late ? <span className="text-danger-fg">{deals.late} wait for a follow-up</span> : "all followed up"} href="/crm/deals?who=all">
        {deals.count} <span className="text-sm font-normal text-muted-foreground">· {p.short(deals.value)}</span>
      </Figure>,
    );
  if (!list.length) return null;
  return <Figures>{list.slice(0, 6)}</Figures>;
}

async function Team({ access, currency }: HomeProps) {
  const rows = await teamThisMonth();
  // one person is not a team: the key figures already say what they sold
  if (rows.length < 2) return null;
  const p = printersOf(currency);
  return (
    <Block title="Team this month" hint={`sold${access.vat ? " before VAT" : ""}, quotes waiting, follow-ups late`} flush>
      <TeamTable rows={rows.map((r) => ({ id: r.id, name: r.name, sold: p.whole(r.sold), pct: r.target ? (r.sold / r.target) * 100 : null, quotes: r.quotes, late: r.late }))} />
    </Block>
  );
}

/** Open deals stage by stage. Shared with the sales home (`mine`). */
export async function Pipeline({ access, currency, mine = false }: HomeProps & { mine?: boolean }) {
  const all = access.seesAll && !mine;
  const stages = await pipeline(viewerOf(access), all);
  const p = printersOf(currency);
  const open = stages.reduce((t, s) => t + s.count, 0);
  return (
    <Block title={mine ? "My pipeline" : "Pipeline"} hint={`${open} open ${open === 1 ? "deal" : "deals"}`} flush action={<AllLink href={all ? "/crm/deals?who=all" : "/crm/deals"}>All deals</AllLink>}>
      <StageBar stages={stages.map((s) => ({ key: s.key, label: s.label, count: s.count, raw: s.value, value: p.short(s.value), href: s.href }))} />
    </Block>
  );
}

const INVOICE_TONE: Record<string, Tone> = { unpaid: "info", part: "warning", overdue: "danger", paid: "success", cancelled: "neutral" };
const QUOTE_STATE: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  expired: { label: "Ran out", tone: "warning" },
};
const METHOD: Record<string, string> = { cash: "Cash", bank: "Bank", cheque: "Cheque", card: "Card" };

/** The newest invoices, quotes and payments in, as far as this person may see them. */
async function Latest({ access, currency }: { access: Access; currency: HomeProps["currency"] }) {
  const v = viewerOf(access);
  const p = printersOf(currency);
  const prices = can(access, "prices.see");
  const amount = (n: number) => (prices ? p.amount(n) : undefined);
  const [invoices, quotes, payments] = await Promise.all([
    can(access, "invoices.see") ? latestInvoices(v, 6) : null,
    can(access, "quotes.see") ? latestQuotes(v) : null,
    can(access, "receipts.see") && access.seesAll ? latestPayments() : null,
  ]);
  const lists: LatestList[] = [];
  if (invoices)
    lists.push({
      key: "invoices",
      label: "Invoices",
      all: "/invoices?view=all",
      rows: invoices.map((i) => ({ id: i.id, number: i.number, name: i.customerName, date: longDay(i.issueDate), state: { label: i.state.label, tone: INVOICE_TONE[i.state.key] ?? "neutral" }, amount: amount(i.total), href: `/invoices/${i.id}` })),
    });
  if (quotes)
    lists.push({
      key: "quotes",
      label: "Quotes",
      all: "/quotes",
      rows: quotes.map((q) => ({ id: q.id, number: q.number, name: q.company, date: longDay(q.day), state: QUOTE_STATE[q.status], amount: amount(q.total), href: `/quotes/${q.id}` })),
    });
  if (payments)
    lists.push({
      key: "payments",
      label: "Payments received",
      all: "/payments-in",
      rows: payments.map((x) => ({ id: x.id, number: x.number, name: x.company, date: longDay(x.day), state: x.voided ? { label: "Cancelled", tone: "neutral" } : { label: METHOD[x.method] ?? x.method, tone: "success" }, amount: amount(x.amount), href: "/payments-in" })),
    });
  if (!lists.length) return null;
  return <LatestTabs lists={lists} />;
}

async function Today() {
  const t = await whoIsIn();
  if (!t.inside.length && !t.away.length && !t.off.length) return null;
  return (
    <Block title="Today" hint="attendance" flush>
      <WhoIsIn inside={t.inside} away={t.away} off={t.off} />
    </Block>
  );
}
