import { ListChecks, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { HBarPanel } from "@/components/charts/hbar-panel";
import { TrendPanel } from "@/components/charts/trend-panel";
import { PageToolbar } from "@/components/page-toolbar";
import { Kpi } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { dubaiToday } from "@/lib/dates";
import { currentOrgId } from "@/lib/org";
import { requireStrategy } from "@/lib/strategy/access";
import { dashboard } from "@/lib/strategy/dashboard";
import { currentContainer, founders, listTemplates } from "@/lib/strategy/data";
import { dayText, monthLabel } from "@/lib/strategy/model";
import { pctText } from "@/lib/strategy/progress";
import { ItemDialog } from "./item-forms";
import { Due, ExecBar, PriorityTag, Section, StatusBadge } from "./strategy-ui";

export const metadata = { title: "Plans · Zeronix Strategy" };

/**
 * The Strategy home: where the company's plans stand, at a glance. Tiles, one card per plan with its progress bar,
 * the deadlines coming up, each founder's progress, and two charts. Every number is worked out from the tasks.
 */
export default async function PlansPage() {
  await requireStrategy();
  const orgId = await currentOrgId();
  const today = dubaiToday();
  const [d, container, people, templates] = await Promise.all([dashboard(orgId, today), currentContainer(orgId), founders(orgId), listTemplates(orgId)]);
  const catLabel = new Map(templates.map((t) => [t.key, t.label]));
  const tOptions = templates.map((t) => ({ key: t.key, label: t.label, steps: t.steps, enabled: t.enabled }));
  const all = "/strategy/tasks?who=all";

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <PageToolbar
        title="Plans"
        meta={container ? `${container.name} · ${dayText(container.startOn)} – ${dayText(container.endOn)}` : undefined}
      >
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/strategy/tasks" />}>
              <ListChecks /> My tasks
            </Button>
            <ItemDialog
              kind="plan"
              people={people}
              templates={tOptions}
              trigger={
                <Button size="sm">
                  <Plus /> Add plan
                </Button>
              }
            />
      </PageToolbar>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Active plans" value={d.activePlans} hint={`${d.plans.length} in all`} />
        <Kpi label="Overall completion" value={pctText(d.exec.pct)} hint={`${d.exec.doneCount} of ${d.exec.count} pieces of work`} />
        <Kpi label="Completed tasks" value={d.tasks.done} hint={d.tasks.review ? `${d.tasks.review} waiting for review` : "Done and confirmed"} href={`${all}&status=done`} />
        <Kpi label="Pending tasks" value={d.tasks.pending} hint="Still to finish" href={`${all}&status=open`} />
        <Kpi label="Overdue tasks" value={d.tasks.overdue} hint="Past their deadline" href={`${all}&due=overdue`} />
        <Kpi label="Blocked tasks" value={d.tasks.blocked} hint="Waiting on something" href={`${all}&status=blocked`} />
      </div>

      {d.plans.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {d.plans.map((c) => (
            <Link key={c.item.id} href={`/strategy/plans/${c.item.id}`} className="grid min-w-0 content-start gap-2 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start gap-2">
                <h2 className="min-w-0 flex-1 font-semibold leading-snug">{c.item.title}</h2>
                <PriorityTag priority={c.item.priority} />
                {c.item.status !== "not_started" && c.item.status !== "in_progress" && <StatusBadge status={c.item.status} />}
              </div>
              <div className="text-xs text-muted-foreground">
                {c.ownerName}
                {c.item.category ? ` · ${catLabel.get(c.item.category) ?? c.item.category}` : ""}
              </div>
              <ExecBar exec={c.exec} wide />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  {c.tasksDone} of {c.tasks} tasks done
                </span>
                {c.overdue > 0 && <span className="font-medium text-red-700 dark:text-red-400">{c.overdue} overdue</span>}
                {c.blocked > 0 && <span className="font-medium text-red-700 dark:text-red-400">{c.blocked} blocked</span>}
                {c.item.dueDate && <span className="ml-auto">Target {dayText(c.item.dueDate)}</span>}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="grid justify-items-start gap-2 rounded-xl border bg-card p-4 text-sm">
          <p>No plans yet. Add the first one, or bring in the Vision 2027 file.</p>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/strategy/import" />}>
            <Upload /> Import the plan file
          </Button>
        </div>
      )}

      {/* full-width sections: side-by-side boxes of different heights left a hole under the shorter one */}
      <Section title="Founders" hint="Their tasks and subtasks">
        {d.founders.length ? (
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {d.founders.map((f) => (
              <li key={f.ownerId ?? "none"} className="grid gap-1">
                <div className="flex items-baseline gap-2">
                  <Link href={f.ownerId ? `/strategy/tasks?who=${f.ownerId}` : `${all}&owner=none`} className={`min-w-0 flex-1 truncate hover:underline ${f.ownerId ? "font-medium" : "text-muted-foreground italic"}`}>
                    {f.name}
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {f.exec.doneCount}/{f.exec.count} done
                    {f.parts.overdue ? ` · ${f.parts.overdue} overdue` : ""}
                  </span>
                </div>
                <ExecBar exec={f.exec} wide />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No work assigned yet.</p>
        )}
      </Section>

        <Section title="Next deadlines" hint="Open work, soonest first">
          {d.upcoming.length ? (
            <ul className="grid grid-cols-1 text-sm md:grid-cols-2 md:gap-x-6 [&>li]:border-b">
              {d.upcoming.map(({ item, planTitle, ownerName }) => (
                <li key={item.id} className="flex items-center gap-2 py-1.5">
                  <Link href={`/strategy/tasks/${item.kind === "subtask" ? item.parentId : item.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className="block truncate">{item.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {planTitle} · {ownerName}
                    </span>
                  </Link>
                  <Due day={item.dueDate} overdue={item.dueDate! < d.today} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No open work has a deadline yet.</p>
          )}
        </Section>

      {d.exec.doneCount > 0 && (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          <TrendPanel title="Completed per month" hint="Tasks and subtasks finished" points={d.monthly.map((m) => ({ label: monthLabel(`${m.month}-01`), done: m.done }))} series={[{ key: "done", label: "Completed", color: "var(--series-1)" }]} />
          <HBarPanel
            title="Completion by plan"
            views={[
              {
                key: "pct",
                label: "Work done",
                data: d.plans.map((c) => ({ label: c.item.title, value: Math.round(c.exec.pct ?? 0), note: `${c.exec.doneCount} of ${c.exec.count} done` })),
                format: "count",
                unit: "% done",
                empty: "No plans yet",
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
