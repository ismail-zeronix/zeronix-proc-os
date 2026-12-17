import { AlertTriangle, ArrowRight, ListChecks, Target } from "lucide-react";
import Link from "next/link";
import { Empty, Kpi } from "@/components/stat-tile";
import { TaskItem } from "@/components/task-ui";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { aed, OPEN_STAGES } from "@/lib/sales";
import { salesPulse } from "@/lib/sales-data";
import { dueTasksFor } from "@/lib/tasks";

/** Placeholder while a widget's data loads. */
export function WidgetSkeleton({ className = "h-40" }: { className?: string }) {
  return <Skeleton className={`w-full ${className}`} />;
}

/** Open tasks assigned to me that are due today or overdue. */
export async function MyTasksCard({ userId }: { userId: number }) {
  const { tasks, overdue } = await dueTasksFor(userId);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ListChecks className="size-4" /> My tasks today
        </CardTitle>
        <CardDescription>
          {tasks.length === 0 ? "Nothing due today." : overdue ? `${tasks.length} due, ${overdue} overdue` : `${tasks.length} due today`}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/tasks" />}>
            All tasks <ArrowRight />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-0.5">
        {tasks.slice(0, 6).map((t) => (
          <TaskItem key={t.id} task={t} compact />
        ))}
        {tasks.length > 6 && (
          <Link href="/tasks" className="px-2 py-1 text-xs text-muted-foreground hover:underline">
            + {tasks.length - 6} more
          </Link>
        )}
        {!tasks.length && (
          <Empty>
            You are clear.{" "}
            <Link href="/tasks" className="underline">
              Add a task
            </Link>{" "}
            to plan the day.
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}

/** Sales numbers for this week: the whole team for admins, your own deals for everybody else. */
export async function ThisWeekSales({ userId, team }: { userId: number; team: boolean }) {
  const p = await salesPulse(userId, team);
  // admins see the whole team here, so the pipeline must open on the team too or the numbers will not match
  const to = (stage = "") => {
    const q = new URLSearchParams({ ...(team ? { who: "all" } : {}), ...(stage ? { stage } : {}) }).toString();
    return q ? `/crm/deals?${q}` : "/crm/deals";
  };
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
      <Kpi label="New deals" value={p.newThisWeek} hint={`this week · ${p.scope}`} href={to("new")} />
      <Kpi label="Open deals" value={p.openCount} hint={aed(p.openValue)} href={to()} />
      <Kpi label="Waiting for an answer" value={p.quotedCount} hint="quote sent" href={to("quoted")} />
      <Kpi label="Won this week" value={p.wonCount} hint={aed(p.wonValue)} href={to("won")} />
    </div>
  );
}

/** Open deals by stage as simple bars. */
export async function PipelineCard({ userId, team }: { userId: number; team: boolean }) {
  const p = await salesPulse(userId, team);
  const max = Math.max(1, ...p.stages.map((s) => s.count));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="size-4" /> Pipeline
        </CardTitle>
        <CardDescription>
          {p.openCount} open deal{p.openCount === 1 ? "" : "s"} · {aed(p.openValue)} · {p.scope}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={team ? "/crm" : "/crm?who=mine"} />}>
            Overview <ArrowRight />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-2">
        {OPEN_STAGES.map((s) => {
          const row = p.stages.find((x) => x.stage === s.key);
          const n = row?.count ?? 0;
          return (
            <div key={s.key} className="grid grid-cols-[9.5rem_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate text-muted-foreground">{s.label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-primary-solid" style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <span className="w-8 text-right tabular-nums">{n}</span>
            </div>
          );
        })}
        {p.openCount === 0 && (
          <Empty>
            No open deals.{" "}
            <Link href="/crm/new" className="underline">
              Add a deal
            </Link>
            .
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}

/** Open deals that have gone quiet. */
export async function DealsAttentionCard({ userId, team }: { userId: number; team: boolean }) {
  const p = await salesPulse(userId, team);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="size-4" /> Deals going quiet
        </CardTitle>
        <CardDescription>
          {p.attention.length ? "Nothing logged for 3 days or more. A call or a follow-up keeps them alive." : "Every open deal has had some activity in the last 3 days."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-1">
        {p.attention.map((a) => (
          <Link key={a.id} href={`/crm/deals/${a.id}`} className="rounded-md px-2 py-2 hover:bg-muted">
            <div className="truncate text-sm font-medium">{a.title}</div>
            <div className="truncate text-xs text-muted-foreground">
              {a.companyName} · {a.reason}
            </div>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

