import { CalendarClock } from "lucide-react";
import { dayText, STATUS_LABEL, STATUS_TONE, type Priority, type Status } from "@/lib/strategy/model";
import { pctText, type Execution } from "@/lib/strategy/progress";

/** Small display pieces of the Strategy pages. Server components: no JavaScript in the browser. */

export function StatusBadge({ status, reason }: { status: Status; reason?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${STATUS_TONE[status]}`} title={reason || undefined}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityTag({ priority }: { priority: Priority }) {
  if (priority !== "high") return null;
  return <span className="shrink-0 rounded-md bg-orange-100 px-1.5 py-0.5 text-[11px] font-medium text-orange-800 dark:bg-orange-950 dark:text-orange-300">High</span>;
}

/** Done work out of all of it, as a bar with the figure next to it; "N/A" when there is nothing to count yet. */
export function ExecBar({ exec, className = "", wide = false }: { exec: Execution | undefined; className?: string; wide?: boolean }) {
  const pct = exec?.pct ?? null;
  return (
    <span className={`inline-flex items-center gap-2 ${className}`} title={exec ? `${exec.doneCount} of ${exec.count} pieces of work done` : "Nothing to count yet"}>
      <span className={`relative h-1.5 overflow-hidden rounded-full bg-muted ${wide ? "w-full min-w-24" : "w-16"}`} aria-hidden>
        {pct != null && <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--series-7)]" style={{ width: `${Math.min(100, pct)}%` }} />}
      </span>
      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{pctText(pct)}</span>
    </span>
  );
}

/** A deadline: red when it has passed on open work. */
export function Due({ day, overdue }: { day: string | null; overdue?: boolean }) {
  if (!day) return <span className="text-xs text-muted-foreground">No deadline</span>;
  return (
    <span className={`inline-flex items-center gap-1 text-xs whitespace-nowrap tabular-nums ${overdue ? "font-medium text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>
      <CalendarClock className="size-3" aria-hidden /> {dayText(day)}
      {overdue ? " · overdue" : ""}
    </span>
  );
}

/** A section card with a small heading. */
export function Section({ title, hint, action, children, className = "" }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`grid min-w-0 grid-cols-1 content-start gap-2 rounded-xl border bg-card p-3 md:p-4 ${className}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}
