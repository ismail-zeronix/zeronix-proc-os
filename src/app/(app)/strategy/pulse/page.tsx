import { AlertTriangle, ArrowRight, Banknote, Coins, HandCoins, Receipt, Target, TrendingUp } from "lucide-react";
import Link from "next/link";
import { TrendPanel } from "@/components/charts/trend-panel";
import { Delta, KpiTile } from "@/components/kpi-tile";
import { PageToolbar } from "@/components/page-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { currentOrgId } from "@/lib/org";
import { aed, aedShort, stageLabel } from "@/lib/sales";
import { requireStrategy } from "@/lib/strategy/access";
import { monthLabel } from "@/lib/strategy/model";
import { dubaiToday } from "@/lib/dates";
import { dashboard } from "@/lib/strategy/dashboard";
import { listMetrics } from "@/lib/strategy/data";
import { businessPulse, liveKpis, liveText, planKpiInputs, type Pulse } from "@/lib/strategy/pulse";
import { forecastChecks, type ForecastCheck } from "@/lib/strategy/snapshots";
import { ExecBar, Section } from "../strategy-ui";

export const metadata = { title: "Pulse · Zeronix Strategy" };

const mLabel = (m: string) => monthLabel(`${m}-01`);
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * How the business is going, read from every app (never written to): this month against last month and last year, the
 * sales engine, next month's forecast with how each part was worked out, and what to push to reach the target.
 */
export default async function PulsePage() {
  await requireStrategy();
  const orgId = await currentOrgId();
  const p = await businessPulse(orgId);
  // only finished months: a forecast against half a month would look wrong
  const checks = await forecastChecks(orgId, new Map(p.months.slice(0, -1).map((m) => [m.month, m.sales])));
  const [o, metrics] = await Promise.all([dashboard(orgId, dubaiToday()), listMetrics(orgId)]);
  const live = liveKpis(p, planKpiInputs({ exec: o.exec, owners: o.founders }));
  const now = p.months.at(-1)!;
  const last = p.months.at(-2)!;
  const yearAgo = p.months[0];
  const full = p.months.slice(0, -1);
  return (
    <div className="grid gap-3">
      <PageToolbar title="Pulse" meta={`How Zeronix is doing · ${mLabel(p.month)} so far · read from Accounts, CRM and Sales`} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          hero
          icon={<TrendingUp />}
          label={`Sales, ${mLabel(p.month)} so far (before VAT)`}
          value={aedShort(now.sales)}
          spark={full.map((m) => m.sales)}
          delta={<Delta cur={now.sales} prev={p.lastToDate.sales} label={`vs ${mLabel(last.month)} 1–${Number(p.lastToDate.until.slice(8))}`} />}
          hint={`All of ${mLabel(last.month)}: ${aedShort(last.sales)}${yearAgo.sales ? ` · ${mLabel(yearAgo.month)}: ${aedShort(yearAgo.sales)}` : ""}`}
        />
        <KpiTile icon={<Coins />} label={`Gross profit, ${mLabel(last.month)}`} value={last.gross == null ? "Not measured" : aedShort(last.gross)} hint={last.gross == null ? "Needs the ledger in Accounts" : last.sales ? `${pct(last.gross / last.sales)} of sales` : undefined} />
        <KpiTile icon={<Banknote />} label={`Net profit, ${mLabel(last.month)}`} value={last.profit == null ? "Not measured" : aedShort(last.profit)} tone={last.profit != null && last.profit < 0 ? "bad" : undefined} hint="After all expenses" />
        <KpiTile icon={<HandCoins />} label="Cash and bank today" value={p.cash == null ? "Not measured" : aedShort(p.cash)} hint={`In ${aedShort(now.cashIn)} · out ${aedShort(now.cashOut)} this month`} />
        <KpiTile icon={<Receipt />} label="Customers owe us" value={aedShort(p.owedToUs.owed)} tone={p.owedToUs.overdue > 0 ? "bad" : undefined} hint={`${aedShort(p.owedToUs.overdue)} overdue`} />
        <KpiTile icon={<Receipt />} label="We owe suppliers" value={aedShort(p.weOwe.owed)} hint={`${aedShort(p.weOwe.overdue)} overdue`} />
        <KpiTile icon={<Target />} label="Open pipeline" value={aedShort(p.sales.open.value)} hint={`${p.sales.open.count} open deals · ${aedShort(p.waiting.value)} quoted, waiting`} />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[3fr_2fr]">
        <TrendPanel
          title="Sales and gross profit by month"
          hint="Last 12 full months and this month so far, before VAT"
          format="aed"
          points={p.months.map((m) => ({ label: mLabel(m.month), sales: m.sales, gross: m.gross ?? 0 }))}
          series={[
            { key: "sales", label: "Sales", color: "var(--series-1)" },
            ...(p.ledgerOn ? [{ key: "gross", label: "Gross profit", color: "var(--series-7)" }] : []),
          ]}
        />
        <ForecastCard p={p} checks={checks} />
      </div>

      <PushCard p={p} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Section title="Sales engine" hint={`${mLabel(p.month)} so far, against ${mLabel(last.month)}`}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            <Fig label="New leads" value={p.sales.leadsNow} sub={`${p.sales.leadsLast} last month`} href="/crm/deals" />
            <Fig label="Quotes sent" value={p.sales.quotesSentNow} sub={`${p.sales.quotesSentLast} last month`} href="/sales/quotes" />
            <Fig label="Quote win rate" value={pct(p.sales.quoteWin.value)} sub={p.sales.quoteWin.measured ? `${p.sales.quoteWin.basis} answered, 180 days` : `Assumed: ${p.sales.quoteWin.basis} answered so far`} />
            <Fig label="Won this month" value={aedShort(p.sales.wonNow.value)} sub={`${p.sales.wonNow.count} deals · ${p.sales.lostNow} lost`} />
            <Fig label="Calls made" value={p.activity.callsNow} sub={`${p.activity.callsLast} last month`} href="/crm/team" />
            <Fig label="Follow-ups overdue" value={p.activity.overdueFollowUps} sub="Open deals past their date" href="/crm/deals" bad={p.activity.overdueFollowUps > 0} />
          </dl>
          {p.sales.byStage.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Open deals by stage: {p.sales.byStage.map((s) => `${stageLabel(s.stage)} ${s.count} (${aedShort(s.value)})`).join(" · ")}
            </p>
          )}
        </Section>

        <Section title="Where good leads come from" hint="Deals created in the last 6 months">
          {p.sources.length === 0 ? (
            <p className="text-sm text-muted-foreground">No deals in the last 6 months.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Leads</TableHead>
                  <TableHead className="text-right">Won</TableHead>
                  <TableHead className="text-right">Won value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {p.sources.map((s) => (
                  <TableRow key={s.source}>
                    <TableCell className="max-w-40 truncate">{s.source}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.leads}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.won} <span className="text-xs text-muted-foreground">({s.leads ? pct(s.won / s.leads) : "-"})</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{aedShort(s.wonValue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <ActionList
          title="Money to chase"
          hint={`${aedShort(p.owedToUs.overdue)} overdue`}
          empty="Nothing overdue."
          rows={p.owedToUs.chase.map((i) => ({ key: i.id, href: `/accounts/invoices/${i.id}`, main: i.customer, sub: `${i.number} · ${i.daysOverdue} days late`, value: aed(i.balance) }))}
        />
        <ActionList
          title="Quotes waiting for an answer"
          hint={`${p.waiting.count} · ${aedShort(p.waiting.value)}`}
          empty="No quotes waiting."
          rows={p.waiting.expiring.map((q) => ({ key: q.id, href: `/sales/quotes/${q.id}`, main: q.company || q.number, sub: `${q.number} · valid until ${q.validUntil}`, value: aed(q.value) }))}
        />
        <ActionList
          title="Deals gone quiet"
          hint="No contact for 14 days or more"
          empty="Every open deal was touched in the last two weeks."
          rows={p.activity.stale.map((d) => ({ key: d.id, href: `/crm/deals/${d.id}`, main: d.title, sub: `${d.company ? `${d.company} · ` : ""}${d.days} days quiet`, value: d.value == null ? "" : aed(d.value) }))}
        />
      </div>

      <EazyCard p={p} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Section
          title="Plans"
          hint="Work done across all plans"
          action={
            <Link href="/strategy" className="text-xs font-medium hover:underline">
              Open the plans
            </Link>
          }
        >
          {o.plans.length ? (
            <>
              <div className="flex items-center gap-3 text-sm">
                <ExecBar exec={o.exec} wide className="flex-1" />
              </div>
              <p className="text-xs text-muted-foreground">
                {o.activePlans} active plans · {o.tasks.done} tasks done, {o.tasks.pending} to do · {o.tasks.overdue} overdue · {o.tasks.blocked} blocked
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No plans yet. Add one on the Plans page.</p>
          )}
        </Section>
        <Section title="Goals & KPIs" hint="Results, apart from work done">
          {metrics.length ? (
            <ul className="grid gap-1">
              {metrics.map((m) => (
                <li key={m.id} className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  {live[m.key] ? (
                    <span className="text-xs font-medium tabular-nums" title={live[m.key].note}>
                      {liveText(live[m.key])}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground" title="No source in the portal for this one yet">
                      Not measured
                    </span>
                  )}
                  {m.target != null && (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      target {m.target.toLocaleString("en-US")}
                      {m.unit ? ` ${m.unit}` : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No KPIs yet: add them in Settings.</p>
          )}
        </Section>
      </div>
    </div>
  );
}

function Fig({ label, value, sub, href, bad }: { label: string; value: number | string; sub: string; href?: string; bad?: boolean }) {
  const v = <span className={`text-xl font-semibold tabular-nums ${bad ? "text-red-700 dark:text-red-400" : ""}`}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</span>;
  return (
    <div className="grid min-w-0">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd>{href ? <Link href={href} className="hover:underline">{v}</Link> : v}</dd>
      <dd className="truncate text-xs text-muted-foreground">{sub}</dd>
    </div>
  );
}

function ForecastCard({ p, checks }: { p: Pulse; checks: ForecastCheck[] }) {
  const f = p.forecast;
  return (
    <Section title={`Forecast for ${mLabel(f.month)}`} hint="Sales before VAT">
      <div className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["Low", f.low],
            ["Likely", f.likely],
            ["High", f.high],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className={`rounded-lg border p-2 ${k === "Likely" ? "border-[var(--series-7)] bg-muted/40" : ""}`}>
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className={`font-semibold tabular-nums ${k === "Likely" ? "text-2xl" : "text-lg"}`}>{aedShort(v)}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{f.method}</p>
      <ul className="grid gap-1.5 text-sm">
        {f.parts.map((x) => (
          <li key={x.key} className="grid grid-cols-[1fr_auto] gap-x-3">
            <span className="font-medium">{x.label}</span>
            <span className="tabular-nums">{aed(x.value)}</span>
            <span className="col-span-2 text-xs text-muted-foreground">{x.how}</span>
          </li>
        ))}
      </ul>
      {f.notes.length > 0 && (
        <ul className="grid gap-1 rounded-lg bg-muted/50 p-2 text-xs text-muted-foreground">
          {f.notes.map((n) => (
            <li key={n} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden /> {n}
            </li>
          ))}
        </ul>
      )}
      {checks.length > 0 && (
        <div className="grid gap-1">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase">How past forecasts did</h3>
          <ul className="grid gap-0.5 text-xs">
            {checks.map((c) => (
              <li key={c.month} className="flex justify-between gap-2">
                <span>{mLabel(c.month)}</span>
                <span className="tabular-nums text-muted-foreground">
                  forecast {aedShort(c.likely)} · actual <span className="font-medium text-foreground">{aedShort(c.actual)}</span>
                  {c.actual < c.low ? " · below the low" : c.actual > c.high ? " · above the high" : " · in range"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function PushCard({ p }: { p: Pulse }) {
  const x = p.push;
  return (
    <Section
      title={`What to push in ${mLabel(p.forecastFor)}`}
      hint={p.target ? `Target ${aed(p.target)} a month` : "No sales target set"}
      action={
        <Link href="/strategy/settings" className="text-xs text-muted-foreground hover:underline">
          {p.target ? "Change target" : "Set a target"}
        </Link>
      }
    >
      <p className="text-sm">{x.text}</p>
      {x.quotes != null && x.quotes > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <Fig label="Gap to target" value={aedShort(x.gap)} sub={`Likely ${aedShort(p.forecast.likely)}`} />
          <Fig label="More quotes" value={x.quotes} sub={`${x.quotesPerWeek} a week`} href="/sales/quotes" />
          {x.calls != null && <Fig label="More calls" value={x.calls} sub={`${x.callsPerDay} a working day`} href="/prospecting/calls" />}
        </dl>
      )}
      <ul className="grid gap-1 text-sm">
        {p.owedToUs.overdue > 0 && <Tip href="/accounts/invoices">Collect {aed(p.owedToUs.overdue)} of overdue invoices: it is cash already earned.</Tip>}
        {p.waiting.count > 0 && <Tip href="/sales/quotes">Follow up {p.waiting.count} waiting quotes ({aedShort(p.waiting.value)}) before they expire.</Tip>}
        {p.toInvoice.count > 0 && <Tip href="/sales/orders">Invoice {p.toInvoice.count} confirmed orders ({aedShort(p.toInvoice.value)}).</Tip>}
        {p.activity.stale.length > 0 && <Tip href="/crm/deals">Wake up {p.activity.stale.length} deals with no contact for two weeks.</Tip>}
        {(() => {
          const best = p.sources.find((s) => s.won > 0 && s.source !== "Not recorded");
          return best ? <Tip href="/crm/deals">Put more time into {best.source}: it brought the most won business in 6 months ({aedShort(best.wonValue)}).</Tip> : null;
        })()}
        {p.eazy && p.eazy.renewals.customers > 0 && (
          <Tip href="/accounts/invoices">
            {p.eazy.renewals.customers} Eazytime renewal{p.eazy.renewals.customers === 1 ? "" : "s"} due in {mLabel(p.forecastFor)} ({aedShort(p.eazy.renewals.value)}): send the invoices on time.
          </Tip>
        )}
      </ul>
    </Section>
  );
}

function Tip({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="group flex items-start gap-1.5 hover:underline">
        <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden /> {children}
      </Link>
    </li>
  );
}

function ActionList({ title, hint, empty, rows }: { title: string; hint: string; empty: string; rows: { key: number; href: string; main: string; sub: string; value: string }[] }) {
  return (
    <Section title={title} hint={hint}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="-mx-1 grid">
          {rows.map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="grid grid-cols-[1fr_auto] gap-x-3 rounded-md px-1 py-1.5 hover:bg-muted">
                <span className="truncate text-sm font-medium">{r.main}</span>
                <span className="text-sm tabular-nums">{r.value}</span>
                <span className="col-span-2 truncate text-xs text-muted-foreground">{r.sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function EazyCard({ p }: { p: Pulse }) {
  const e = p.eazy;
  return (
    <Section title="Eazytime" hint="Billed yearly · from Accounts invoice lines">
      {!e ? (
        <p className="text-sm text-muted-foreground">
          No invoice line mentions “{p.eazyKeyword}” yet: customers, MRR and renewals appear here with the first Eazytime invoice. The word to look for is set in{" "}
          <Link href="/strategy/settings" className="underline">
            Strategy settings
          </Link>
          .
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-5">
          <Fig label="Paying customers" value={e.active} sub="Paid within a year (+30 days to renew)" />
          <Fig label="MRR" value={aedShort(e.mrr)} sub={`Yearly ${aedShort(e.arr)} ÷ 12`} />
          <Fig label="Renewals next month" value={e.renewals.customers} sub={aedShort(e.renewals.value)} />
          <Fig label="Lost in 12 months" value={e.churned} sub="Did not renew" bad={e.churned > 0} />
          <Fig label="Invoices read" value={e.billed} sub={`Lines with “${e.keyword}”`} />
        </dl>
      )}
    </Section>
  );
}
