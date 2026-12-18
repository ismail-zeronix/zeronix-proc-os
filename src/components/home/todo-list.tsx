"use client";

import { Check, FileClock, PackageCheck, PhoneCall, ReceiptText, SquareCheckBig, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { FilterTabs } from "@/components/app/page";
import { StatusPill, type Tone } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";

export type TodoKind = "follow" | "quote" | "task" | "late" | "order";
type Tab = "all" | "follow" | "quote" | "task" | "money";

export interface TodoRow {
  key: string;
  kind: TodoKind;
  title: string;
  /** Customer, number, amount: one quiet line. */
  sub: string;
  /** A stage or a state. */
  chip?: { label: string; tone: Tone };
  due: { label: string; late: boolean };
  href: string;
  /** The one button of the row; a task gets "Done". */
  action?: { label: string; href: string };
  taskId?: number;
}

const KIND: Record<TodoKind, { icon: LucideIcon; tone: string; tab: Exclude<Tab, "all"> }> = {
  follow: { icon: PhoneCall, tone: "text-pending-fg", tab: "follow" },
  quote: { icon: FileClock, tone: "text-info-fg", tab: "quote" },
  task: { icon: SquareCheckBig, tone: "text-analytics-fg", tab: "task" },
  late: { icon: ReceiptText, tone: "text-danger-fg", tab: "money" },
  order: { icon: PackageCheck, tone: "text-success-fg", tab: "money" },
};

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "follow", label: "Follow-ups" },
  { key: "quote", label: "Quotes" },
  { key: "task", label: "Tasks" },
  { key: "money", label: "Money" },
];

/**
 * What this person should do today, the latest first: follow-ups, quotes with no answer, tasks, late invoices and
 * delivered orders with no invoice. A tab only shows when it has something. `done` ticks a task off.
 */
export function TodoList({ rows, done, empty }: { rows: TodoRow[]; done?: (taskId: number) => Promise<unknown>; empty: React.ReactNode }) {
  const [tab, setTab] = useState<Tab>("all");
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const live = rows.filter((r) => !gone.has(r.key));
  const count = (t: Tab) => (t === "all" ? live.length : live.filter((r) => KIND[r.kind].tab === t).length);
  const shown = live.filter((r) => tab === "all" || KIND[r.kind].tab === tab);
  const tick = (r: TodoRow) => {
    setGone((s) => new Set(s).add(r.key));
    if (done && r.taskId) start(async () => void (await done(r.taskId!)));
  };
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-1.5">
        <h2 className="text-sm font-semibold text-heading">To do today</h2>
        {!!live.length && (
          <FilterTabs
            value={tab}
            onChange={setTab}
            label="Kind of work"
            options={TABS.filter((t) => t.key === "all" || count(t.key)).map((t) => ({ key: t.key, label: t.label, count: count(t.key), alert: t.key !== "all" && live.some((r) => KIND[r.kind].tab === t.key && r.due.late) }))}
          />
        )}
      </div>
      {shown.length ? (
        <ul className="divide-y border-t">
          {shown.map((r) => {
            const k = KIND[r.kind];
            return (
              <li key={r.key} className="flex items-center gap-2.5 px-3 py-[0.4375rem] hover:bg-surface-sunken">
                <k.icon className={`size-4 shrink-0 ${k.tone}`} aria-hidden />
                <Link href={r.href} className="min-w-0 flex-1 outline-none focus-visible:underline">
                  <span className="block truncate text-sm leading-snug font-medium text-heading">{r.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.sub}</span>
                </Link>
                {r.chip && (
                  <span className="max-sm:hidden">
                    <StatusPill tone={r.chip.tone}>{r.chip.label}</StatusPill>
                  </span>
                )}
                <span className={`shrink-0 text-end text-xs sm:w-20 tabular-nums ${r.due.late ? "font-medium text-danger-fg" : "text-muted-foreground"}`}>{r.due.label}</span>
                {r.taskId ? (
                  <Button size="xs" variant="outline" className="shrink-0 max-sm:size-6 max-sm:px-0 sm:w-[6.5rem]" onClick={() => tick(r)} aria-label={`Done: ${r.title}`}>
                    <Check /> <span className="max-sm:hidden">Done</span>
                  </Button>
                ) : (
                  <Button size="xs" variant="outline" className="w-[6.5rem] shrink-0 max-sm:hidden" nativeButton={false} render={<Link href={r.action?.href ?? r.href} />}>
                    {r.action?.label ?? "Open"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="border-t px-3 py-4 text-sm text-muted-foreground">{empty}</div>
      )}
    </section>
  );
}
