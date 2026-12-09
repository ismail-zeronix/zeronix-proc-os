import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { Pager, PAGE_SIZE } from "@/components/pager";
import { cn } from "@/lib/utils";

/** Pieces shared by every tab of Website › SEO: view chips, a list card with its own paging, and the "connect it first" box. */

export type Params = Record<string, string | string[] | undefined>;

export const chip = (on: boolean) => cn("rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap", on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted");
export const dayLabel = (d: Date | string) => new Date(typeof d === "string" ? `${d}T00:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: typeof d === "string" ? "UTC" : "Asia/Dubai" });

/** One page of a list held in memory. A page past the end (a filter got shorter) shows the last one, like the Pager says. */
export function pageOf<T>(rows: T[], page: number, size = PAGE_SIZE): T[] {
  const last = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, last);
  return rows.slice((p - 1) * size, p * size);
}

/** The lists inside one tab; the first is the default and has no `view` in its address. Switching starts at page 1. */
export function ViewChips({ tab, views, current, keep = {} }: { tab: string; views: { key: string; label: string; count?: number }[]; current: string; keep?: Record<string, string> }) {
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Show">
      {views.map((v, i) => {
        const q = new URLSearchParams({ tab, ...(i ? { view: v.key } : {}) });
        for (const [k, x] of Object.entries(keep)) if (x) q.set(k, x);
        return (
          <Link key={v.key} href={`/website/seo?${q}`} className={chip(current === v.key)} aria-current={current === v.key ? "page" : undefined}>
            {v.label}
            {v.count !== undefined && <span className="ml-1 tabular-nums opacity-70">{v.count.toLocaleString("en-US")}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** A titled card around a list, with the pager under the rows. */
export function ListCard({ title, hint, empty, total, page, params, pageSize = PAGE_SIZE, children }: { title: string; hint: React.ReactNode; empty: string; total: number; page: number; params: Params; pageSize?: number; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card">
      <header className="border-b px-3 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </header>
      {total ? children : <p className="px-3 py-3 text-sm text-muted-foreground">{empty}</p>}
      {total > 0 && (
        <footer className="border-t px-3 py-2">
          <Pager path="/website/seo" params={params} page={page} total={total} pageSize={pageSize} showSingle />
        </footer>
      )}
    </section>
  );
}

export function NeedsSetup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <CircleAlert className="size-4 text-amber-600" aria-hidden /> {title}
      </p>
      <p className="mt-1 text-muted-foreground">{children}</p>
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground tabular-nums">{hint}</p>}
    </section>
  );
}
