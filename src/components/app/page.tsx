import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Table spacing of every list: rows of about 33 px, so a screen shows some 20 of them. Goes on the <Table>. */
export const DENSE = "[&_td]:px-2.5 [&_td]:py-1.5 [&_td:first-child]:ps-3 [&_td:last-child]:pe-3 [&_th]:h-8 [&_th]:px-2.5 [&_th:first-child]:ps-3 [&_th:last-child]:pe-3";

/** The body of a page: 12 px between its parts. The frame gives it its edges. */
export function Page({ children, narrow = false }: { children: React.ReactNode; /** Forms and settings: lines that are too long are hard to read. */ narrow?: boolean }) {
  return <div className={`grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-3 ${narrow ? "max-w-[78rem]" : ""}`}>{children}</div>;
}

/** The one row on top of a page: title, a few quiet words, and the page's controls, always at the right end. */
export function PageHead({ title, hint, back, children }: { title: React.ReactNode; hint?: React.ReactNode; back?: { href: string; label: string }; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {back && (
          <Button variant="ghost" size="icon-sm" className="-me-1 -ms-1" aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`} nativeButton={false} render={<Link href={back.href} />}>
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
        )}
        <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold text-heading">{title}</h1>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children && <div className="ms-auto flex flex-wrap items-center gap-2 max-sm:w-full">{children}</div>}
    </div>
  );
}

/** A small switch between views or filters, on the page's one row. */
export function FilterTabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { key: T; label: string; count?: number; alert?: boolean }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} data-slot="segmented" className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border bg-muted/50 p-0.5">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.key)}
            className={`flex h-[1.625rem] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "bg-card text-heading shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {o.label}
            {!!o.count && <span className={`tabular-nums ${o.alert ? "text-danger-fg" : "font-normal text-muted-foreground"}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The same look as FilterTabs, but each tab is an address (?tab=…), so a server page can use it and Back works. */
export function LinkTabs({ value, options, label }: { value: string; options: { key: string; label: string; href: string; count?: number; alert?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} data-slot="segmented" className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border bg-muted/50 p-0.5">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Link
            key={o.key}
            href={o.href}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`flex h-[1.625rem] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "bg-card text-heading shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {o.label}
            {!!o.count && <span className={`tabular-nums ${o.alert ? "text-danger-fg" : "font-normal text-muted-foreground"}`}>{o.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** The states of a list as a strip above it: how many, how much, and a click shows only those. */
export function FilterTiles<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { key: T; label: string; count: number; amount?: React.ReactNode; alert?: boolean }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-px overflow-x-auto rounded-lg border bg-border">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.key)}
            className={`min-w-32 flex-1 px-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset ${on ? "bg-selected shadow-[inset_0_-2px_0_var(--primary)]" : "bg-card hover:bg-surface-sunken"}`}
          >
            <span className="flex items-baseline justify-between gap-2 text-xs">
              <span className={on ? "font-medium text-primary" : "text-muted-foreground"}>{o.label}</span>
              <span className={`tabular-nums ${o.alert && o.count ? "font-medium text-danger-fg" : "text-muted-foreground"}`}>{o.count}</span>
            </span>
            {o.amount !== undefined && <span className="block truncate text-sm font-semibold text-heading tabular-nums">{o.amount}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** FilterTiles for a server page: each tile is an address (?view=…). */
export function LinkTiles({ value, options, label }: { value: string; options: { key: string; label: string; href: string; count: number; amount?: React.ReactNode; alert?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-px overflow-x-auto rounded-lg border bg-border">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Link
            key={o.key}
            href={o.href}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`min-w-32 flex-1 px-3 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset ${on ? "bg-selected shadow-[inset_0_-2px_0_var(--primary)]" : "bg-card hover:bg-surface-sunken"}`}
          >
            <span className="flex items-baseline justify-between gap-2 text-xs">
              <span className={on ? "font-medium text-primary" : "text-muted-foreground"}>{o.label}</span>
              <span className={`tabular-nums ${o.alert && o.count ? "font-medium text-danger-fg" : "text-muted-foreground"}`}>{o.count}</span>
            </span>
            {o.amount !== undefined && <span className="block truncate text-sm font-semibold text-heading tabular-nums">{o.amount}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** A block of one subject. The heading is optional; the body has no padding of its own when it holds a table or rows. */
export function Block({ title, hint, action, children, flush = false, id }: { title?: React.ReactNode; hint?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; flush?: boolean; id?: string }) {
  return (
    <section id={id} className="min-w-0 overflow-hidden rounded-lg border bg-card">
      {title && (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 className="text-sm font-semibold text-heading">{title}</h2>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? (title ? "border-t" : "") : `px-3 pb-3 ${title ? "" : "pt-3"}`}>{children}</div>
    </section>
  );
}

/**
 * Blocks in two columns when there is room, read down the first and then the second, so a page of short blocks leaves
 * no empty half. `size` is roughly how many rows a block has; the split is fixed by it, so nothing moves while in use.
 */
export function Columns({ blocks }: { blocks: { key: string; size: number; node: React.ReactNode }[] }) {
  const all = blocks.reduce((t, b) => t + b.size, 0);
  let cut = 1;
  let best = Infinity;
  blocks.reduce((sum, b, i) => {
    const left = sum + b.size;
    const gap = Math.abs(all - 2 * left);
    if (gap < best) {
      best = gap;
      cut = i + 1;
    }
    return left;
  }, 0);
  const column = (list: typeof blocks) => <div className="grid min-w-0 content-start gap-3">{list.map((b) => <div key={b.key} className="min-w-0">{b.node}</div>)}</div>;
  if (blocks.length < 2) return column(blocks);
  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      {column(blocks.slice(0, cut))}
      {cut < blocks.length && column(blocks.slice(cut))}
    </div>
  );
}
