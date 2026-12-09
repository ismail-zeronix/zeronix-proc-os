"use client";

import type { ComponentProps, ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

/**
 * The lines of a sales or purchase document as one table: the column template is given once (`cols`, a container-query
 * class such as `@min-[48rem]:grid-cols-[2rem_minmax(14rem,1fr)_3.5rem_2rem]`), and the header and every row take
 * their cells from it (subgrid), so they always line up. The header stays in view under the app header on long lists.
 *
 * Under 48rem of room (a phone, or a narrow panel) each row stacks: the leading button, the description and the end
 * button on the first line, the numbers on the next, and its note under them. Give each cell its class from `cell`.
 * The table needs a `@container` around it.
 */
export function LineTable({ cols, head, children, className, style, onEnterPastEnd }: { cols: string; style?: React.CSSProperties; head: ReactNode; children: ReactNode; className?: string; /** Enter on the last line's numbers: e.g. go to Add an item. */ onEnterPastEnd?: () => void }) {
  // Enter in a number box or select of a line goes to the next line's description, like a spreadsheet
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
    const row = t.closest<HTMLElement>("[role=row][data-line]");
    if (!row || !e.currentTarget.contains(row)) return;
    e.preventDefault();
    let next = row.nextElementSibling;
    while (next && !(next instanceof HTMLElement && next.matches("[role=row][data-line]:not([data-heading])"))) next = next.nextElementSibling;
    const field = next?.querySelector<HTMLElement>(FIELD);
    if (field) field.focus();
    else onEnterPastEnd?.();
  };
  return (
    <div role="table" style={style} className={cn("grid min-w-0 gap-x-1.5", cols, className)} onKeyDown={onKeyDown}>
      <div role="row" className="sticky top-(--header-h) z-5 col-span-full hidden grid-cols-subgrid items-center rounded-md bg-muted py-1.5 text-xs font-medium text-muted-foreground @min-[48rem]:grid">
        {head}
      </div>
      {children}
    </div>
  );
}

/** The first field of a line that takes typing: its description, or the button that picks its item. */
const FIELD = "textarea, input, select, button:not([tabindex='-1'])";

/** One line of a LineTable (give it `data-line`, which Enter uses to find the next line). `active`: the line the cursor is on. */
export function LineRow({ active = false, className, ...props }: ComponentProps<"div"> & { active?: boolean }) {
  return (
    <div
      role="row"
      className={cn(
        "col-span-full flex min-w-0 flex-wrap items-start gap-1.5 border-b border-border/60 py-1.5 last:border-b-0 @min-[48rem]:grid @min-[48rem]:grid-cols-subgrid @min-[48rem]:gap-y-1 @min-[48rem]:py-1",
        active && "bg-muted/40",
        className,
      )}
      {...props}
    />
  );
}

/** The place of each cell in a LineRow (on a phone: description line, then numbers, then the note). */
export const cell = {
  /** The item button at the start. */
  lead: "w-8 shrink-0",
  /** The description: the widest column. */
  desc: "min-w-0 flex-1 basis-[calc(100%-5rem)]",
  /** A number input (qty, cost, price) or a short select (VAT). */
  num: "min-w-0 flex-1 basis-16 @max-[48rem]:order-2",
  /** The line amount (text). */
  amount: "min-w-0 flex-1 basis-20 text-right text-sm tabular-nums @max-[48rem]:order-2",
  /** The remove button at the end. */
  end: "w-8 shrink-0",
  /** A warning or extra field under the line, from the description column to the end. */
  note: "min-w-0 basis-full @max-[48rem]:order-3 @min-[48rem]:col-start-2 @min-[48rem]:-col-end-1",
} as const;

/**
 * A VAT code picker for a narrow column: the box shows the short label ("5%", "Exempt"), the list the full names, and
 * the hint shows on hover.
 */
export function TaxCodeSelect({ value, onChange, options, className }: { value: string; onChange: (code: string) => void; options: readonly { code: string; label: string; short: string; hint: string }[]; className?: string }) {
  const o = options.find((x) => x.code === value);
  return (
    <div className={cn("relative min-w-0", className)} title={o ? `${o.label}: ${o.hint}` : undefined}>
      <NativeSelect className="w-full [&_select]:text-transparent" aria-label="VAT code" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((x) => (
          <NativeSelectOption key={x.code} value={x.code}>
            {x.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-7 left-2.5 flex items-center truncate text-sm">
        {o?.short ?? value}
      </span>
    </div>
  );
}

/**
 * A number (or short select) cell of a LineRow. On a phone, where the column header is hidden, it carries its own small
 * caption; on a wider screen the caption is for screen readers only.
 */
export function NumCell({ label, amount = false, children }: { label: string; amount?: boolean; children: ReactNode }) {
  return (
    <div className={cn(amount ? cell.amount : cell.num, "grid content-start gap-0.5")}>
      <span className={cn("text-[11px] leading-none text-muted-foreground @min-[48rem]:sr-only", amount && "text-right")}>{label}</span>
      {children}
    </div>
  );
}

/** A header cell; numbers are right-aligned. */
export function HeadCell({ children, end = false, className }: { children?: ReactNode; end?: boolean; className?: string }) {
  return (
    <span role="columnheader" className={cn("truncate", end && "text-right", className)}>
      {children}
    </span>
  );
}

/** A labelled field of a document form: a small label, an optional note on its right (`aside`), and the input. */
export function Field({ label, htmlFor, aside, className, title, children }: { label: ReactNode; htmlFor?: string; aside?: ReactNode; className?: string; title?: string; children: ReactNode }) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1", className)} title={title}>
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className={cn("text-xs text-muted-foreground", aside && "shrink-0")}>
            {label}
          </Label>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
        )}
        {aside && <span className="truncate text-xs text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * Put on the root of a document form: a field reached with Tab scrolls clear of the sticky line header at the top and
 * of the pinned total bar at the bottom, instead of stopping underneath one of them.
 */
export const ENTRY_SCROLL = "[&_:is(input,textarea,select,button)]:scroll-mt-24 [&_:is(input,textarea,select,button)]:scroll-mb-24";
