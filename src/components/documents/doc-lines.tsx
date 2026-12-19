"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface LineColumn<L> {
  key: string;
  label: string;
  /** CSS width of the column, e.g. "7rem". */
  width: string;
  /** Numbers stand at the end of the line. */
  end?: boolean;
  cell: (line: L, index: number) => React.ReactNode;
}

/**
 * The lines of a document, the same for quotes, invoices and bills: the item first, then the columns this document
 * uses. In a narrow place (a phone, or beside the paper) each line becomes two rows, with its labels above the fields.
 */
export function DocLines<L extends { key: number }>({ title = "Items", itemLabel = "Item", lines, columns, item, below, onAdd, onRemove, hint }: {
  title?: string;
  itemLabel?: string;
  lines: L[];
  columns: LineColumn<L>[];
  item: (line: L, index: number) => React.ReactNode;
  /** A full-width part under a line, such as its serial numbers. */
  below?: (line: L) => React.ReactNode;
  onAdd: () => void;
  onRemove: (key: number) => void;
  hint?: React.ReactNode;
}) {
  const cols = { "--cols": `1.25rem minmax(0,1fr) ${columns.map((c) => c.width).join(" ")} 1.75rem` } as React.CSSProperties;
  return (
    <section className="@container rounded-xl border bg-card" aria-label={title} style={cols}>
      <div className="hidden grid-cols-(--cols) gap-2 rounded-t-xl border-b bg-surface-sunken px-3 py-1.5 text-xs text-muted-foreground @4xl:grid">
        <span>#</span>
        <span>{itemLabel}</span>
        {columns.map((c) => (
          <span key={c.key} className={c.end ? "text-end" : ""}>
            {c.label}
          </span>
        ))}
        <span />
      </div>
      <div className="divide-y">
        {lines.map((l, i) => (
          <div
            key={l.key}
            data-line
            // Enter after the numbers: the next line, or a new one after the last
            onKeyDown={(e) => {
              const el = e.target as HTMLElement;
              if (e.key !== "Enter" || e.defaultPrevented || el.tagName !== "INPUT" || el.getAttribute("role") === "combobox") return;
              e.preventDefault();
              if (i === lines.length - 1) onAdd();
              else (el.closest("[data-line]")?.nextElementSibling?.querySelector("input[role=combobox]") as HTMLInputElement | null)?.focus();
            }}
            className="grid grid-cols-[minmax(0,1fr)_1.75rem] items-start gap-x-2 gap-y-1.5 px-3 py-2 @4xl:grid-cols-(--cols) @4xl:py-1.5"
          >
            <span className="hidden pt-2 text-xs text-muted-foreground tabular-nums @4xl:block">{i + 1}</span>
            {item(l, i)}
            <Button type="button" variant="ghost" size="icon-sm" className="mt-0.5 text-muted-foreground hover:text-destructive @4xl:order-last" aria-label={`Remove line ${i + 1}`} title="Remove this line" disabled={lines.length === 1} onClick={() => onRemove(l.key)}>
              <Trash2 />
            </Button>
            <div data-cells className="col-span-2 grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] items-start gap-2 @4xl:contents">
              {columns.map((c) => (
                <div key={c.key} className={`grid min-w-0 gap-0.5 @max-4xl:last:col-[span_2/-1] ${c.end ? "text-end" : ""}`}>
                  <span className="text-[11px] text-muted-foreground @4xl:hidden">{c.label}</span>
                  {c.cell(l, i)}
                </div>
              ))}
            </div>
            {below && <Below>{below(l)}</Below>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2">
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus /> Line
        </Button>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
    </section>
  );
}

/** Under the item, across the whole line; nothing at all when the line has nothing to ask. */
function Below({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return <div className="order-last col-span-full @4xl:ps-7">{children}</div>;
}

/** An amount worked out on a line, level with its fields. */
export function LineAmount({ children }: { children: React.ReactNode }) {
  return <span className="pt-1.5 text-sm font-medium whitespace-nowrap tabular-nums">{children}</span>;
}

/** Puts the cursor in the last line, once it is drawn (after Enter or "Line"). */
export function focusLastLine() {
  requestAnimationFrame(() => {
    const all = document.querySelectorAll<HTMLInputElement>("input[aria-label='Item or description']");
    all[all.length - 1]?.focus();
  });
}
