import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { Figure, Figures } from "@/components/app/figures";
import { Block, Page, PageHead } from "@/components/app/page";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { TrendPanel } from "@/components/charts/trend-panel";
import { Delta } from "@/components/kpi-tile";
import { Segmented } from "@/components/segmented";
import { requirePage } from "@/lib/access/guard";
import { viewerOf } from "@/lib/auth/visibility";
import { dayLabel } from "@/lib/dates";
import { phaseLabel } from "@/lib/projects";
import { projectsOverview } from "@/lib/projects-data";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Projects overview" };

const monthLabel = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

export default async function ProjectsOverviewPage({ searchParams }: PageProps<"/projects">) {
  const access = await requirePage("projects.see");
  const { short: aedShort } = await companyMoney();
  const sp = await searchParams;
  // people who only see their own deals have no team view
  const mine = !access.seesAll || sp.who === "mine";
  const o = await projectsOverview(viewerOf(access), mine ? access.user.id : undefined);
  const k = o.kpi;
  const n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
  // open the list on the same people this overview shows
  const list = mine ? "/projects/list" : "/projects/list?who=all";

  return (
    <Page>
      <PageHead title="Projects overview" hint="this month, compared with last month">
        {access.seesAll && (
          <Segmented
            items={[
              { href: "/projects", label: "Team", title: "Whole team", active: !mine },
              { href: "/projects?who=mine", label: "Mine", title: "Only my projects", active: mine },
            ]}
          />
        )}
      </PageHead>

      <Figures>
        <Figure label="In progress" hint={`${aedShort(k.activeValue)} of won work`} href={list}>
          {k.active}
        </Figure>
        <Figure label="Project leads" hint={aedShort(k.leadsValue)} href={list}>
          {k.leads}
        </Figure>
        <Figure label="Quoted" hint={aedShort(k.quotedValue)} href={list}>
          {k.quoted}
        </Figure>
        <Figure label="Won this month" hint={<Delta cur={k.wonValue} prev={k.wonPrevValue} label="vs last month" />}>
          {aedShort(k.wonValue)} <span className="text-sm font-normal text-muted-foreground">· {n(k.wonCount, "project")}</span>
        </Figure>
        <Figure label="Completed this month" hint={<Delta cur={k.completedCount} prev={k.completedPrev} label="vs last month" />}>
          {k.completedCount}
        </Figure>
      </Figures>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2 [&>section]:h-full">
          <HBarPanel
            title="Projects by phase"
            hint="Leads, quoted, won and the work on site"
            views={[
              { key: "count", label: "Projects", unit: "projects", format: "count", empty: "No projects yet.", data: o.phases.map((p) => ({ label: phaseLabel(p.phase), value: p.count, note: aedShort(p.value) })) },
              { key: "value", label: "Value", unit: "Value", format: "aed", empty: "No projects yet.", data: o.phases.map((p) => ({ label: phaseLabel(p.phase), value: p.value, note: n(p.count, "project") })) },
            ]}
          />
        </div>
        <HBarPanel
          title="Open projects by type"
          hint="Leads to work in progress"
          views={[
            { key: "value", label: "Value", unit: "Value", format: "aed", empty: "No open projects.", data: o.types.map((t) => ({ label: t.label, value: t.value, note: n(t.count, "project") })) },
            { key: "count", label: "Projects", unit: "projects", format: "count", empty: "No open projects.", data: o.types.map((t) => ({ label: t.label, value: t.count })) },
          ]}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TrendPanel
            title="Won and completed"
            hint="Projects per month"
            points={o.months.map((m) => ({ label: monthLabel(m.start), won: m.won, completed: m.completed }))}
            series={[
              { key: "won", label: "Won", color: "var(--series-1)" },
              { key: "completed", label: "Completed", color: "var(--series-2)" },
            ]}
          />
        </div>
        <Block title="Needs attention" hint={String(o.attention.length)}>
          <ul className="grid gap-0.5">
            {o.attention.slice(0, 10).map((a) => (
              <li key={a.id}>
                <Link href={`/projects/list/${a.id}`} className="grid gap-0.5 rounded-md px-2 py-1.5 hover:bg-muted">
                  <span className="truncate text-sm">
                    {a.title} <span className="text-muted-foreground">· {a.company}</span>
                  </span>
                  <span className="flex items-center gap-1 text-xs text-destructive">
                    {a.due && <CalendarClock className="size-3.5" />}
                    {a.reason}
                    {a.due && ` · ${dayLabel(a.due)}`}
                  </span>
                </Link>
              </li>
            ))}
            {!o.attention.length && <li className="px-2 py-3 text-sm text-muted-foreground">Nothing overdue. Every won project has a start date.</li>}
          </ul>
        </Block>
      </div>
    </Page>
  );
}
