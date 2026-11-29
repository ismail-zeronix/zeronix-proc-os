import { CalendarClock, CircleDollarSign, FileText, TrendingUp, Users } from "lucide-react";
import { AppTile } from "@/components/app-tile";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { TrendPanel } from "@/components/charts/trend-panel";
import { Delta, KpiTile } from "@/components/kpi-tile";
import { PortalHeader } from "@/components/portal-header";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/user-avatar";
import { appByKey } from "@/lib/apps";
import { PIPELINE, REVENUE, SAAS_APPS } from "../../data";
import { DsNav } from "../../ds-nav";

const TODAY = [
  { title: "Call Palm Grove about the lab quote", due: "Today", tone: "pending", who: "Sara Khan", tag: "High" },
  { title: "Collect the balance from Gulf Horizon", due: "Overdue 1 day", tone: "danger", who: "Aisha Rahman", tag: "High" },
  { title: "Check stock of Cat6 boxes before Friday", due: "Today", tone: "pending", who: "Omar Haddad", tag: "" },
  { title: "Send revised price to Falcon Engineering", due: "Tomorrow", tone: "info", who: "Omar Haddad", tag: "" },
  { title: "Book the site survey for Coral Bay", due: "2 Dec", tone: "info", who: "Sara Khan", tag: "" },
] as const;

const ACTIVITY = [
  ["Aisha Rahman", "recorded payment ZRV-2026-0003 for INV-00004", "12 min"],
  ["Sara Khan", "moved Computer lab expansion to Negotiation", "40 min"],
  ["Omar Haddad", "sent quote ZQ-2026-0008 to Falcon Engineering", "1 h"],
  ["Aisha Rahman", "issued invoice INV-00006 to Crescent Law Associates", "4 days"],
] as const;

export default function DashboardPreview() {
  return (
    <>
      <PortalHeader />
      <DsNav current="/design-system/previews/dashboard" />
      <main className="mx-auto grid w-full max-w-[1400px] grid-cols-1 gap-4 p-3 pb-24 md:p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-heading">Good morning, Aisha</h1>
            <p className="text-xs text-muted-foreground">Sunday 29 November · 5 things for today · 3 invoices overdue</p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarClock className="size-3.5" /> This month vs October
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiTile label="Sales this month" icon={<TrendingUp />} value="AED 132.9K" delta={<Delta cur={132900} prev={118400} label="vs Oct" />} spark={REVENUE.map((r) => r.sales)} />
          <KpiTile label="Collected" icon={<CircleDollarSign />} value="AED 104.6K" delta={<Delta cur={104600} prev={97800} label="vs Oct" />} spark={REVENUE.map((r) => r.collected)} />
          <KpiTile label="Overdue" icon={<FileText />} value="AED 20.2K" tone="bad" delta={<Delta cur={20191} prev={9040} goodWhenUp={false} label="vs Oct" />} hint="3 invoices" />
          <KpiTile label="Open deals" icon={<Users />} value="8" delta={<Delta cur={8} prev={6} label="vs Oct" />} hint="AED 225.7K in play" />
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
          <div className="h-80 min-w-0">
            <TrendPanel
              title="Sales and collections"
              hint="Last 6 months, AED"
              format="aed"
              points={REVENUE}
              series={[
                { key: "sales", label: "Invoiced", color: "var(--series-1)" },
                { key: "collected", label: "Collected", color: "var(--series-2)" },
              ]}
            />
          </div>
          <div className="h-80 min-w-0">
            <HBarPanel title="Pipeline by stage" hint="Open deals, AED" views={[{ key: "value", label: "Value", data: PIPELINE, format: "aed", unit: "AED", empty: "No open deals" }]} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
          <section className="grid min-w-0 grid-cols-1 content-start gap-2">
            <h2 className="text-sm font-medium text-heading">Apps</h2>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SAAS_APPS.map((k) => (
                <AppTile key={k} app={appByKey(k)} badge={k === "accounts" ? 3 : k === "tasks" ? 5 : undefined} badgeLabel={k === "accounts" ? "3 overdue invoices" : "5 due today"} />
              ))}
            </div>
          </section>
          <section className="grid min-w-0 grid-cols-1 content-start gap-2">
            <h2 className="text-sm font-medium text-heading">Today</h2>
            <ul className="divide-y rounded-xl border bg-card">
              {TODAY.map((t) => (
                <li key={t.title} className="flex items-center gap-2.5 px-3 py-2">
                  <UserAvatar name={t.who} size={22} />
                  <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                  {t.tag && <Badge variant="outline" className="max-sm:hidden">{t.tag}</Badge>}
                  <Badge variant={t.tone}>{t.due}</Badge>
                </li>
              ))}
            </ul>
            <h2 className="mt-2 text-sm font-medium text-heading">Recent activity</h2>
            <ul className="grid gap-2 rounded-xl border bg-card p-3">
              {ACTIVITY.map(([who, what, when]) => (
                <li key={what} className="flex gap-2.5 text-xs">
                  <UserAvatar name={who} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-heading">{who}</span> <span className="text-muted-foreground">{what}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">{when}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </>
  );
}
