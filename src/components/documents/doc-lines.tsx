"use client";

import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Key } from "@/components/key-hints";
import { Button } from "@/components/ui/button";

export interface LineColumn<L> {
  key: string;
  label: string;
  /** CSS width of the column, e.g. "7rem". */
  width: string;
  /** Numbers stand at the end of the line. */
  end?: boolean;
  /** A line is not finished without it: Enter stops here while it is empty. */
  needed?: boolean;
  cell: (line: L, index: number) => React.ReactNode;
}

const put = (el: HTMLInputElement | null | undefined) => {
  el?.focus();
  el?.select();
};
const itemOf = (line: Element | null | undefined) => line?.querySelector<HTMLInputElement>("input[role=combobox]");
const cellsOf = (line: Element | null | undefined) => [...(line?.querySelectorAll<HTMLInputElement>("[data-cells] input") ?? [])];
const empty = (el: HTMLInputElement) => !Number(el.value.replace(/,/g, ""));

/**
 * Moving through the lines without the mouse. Enter after a number goes to the price while that is still missing, then to
 * the next line, or a new one after the last. Up and down stay in the same column.
 */
function moveInLines(e: React.KeyboardEvent<HTMLElement>, last: boolean, onAdd: () => void) {
  const el = e.target as HTMLInputElement;
  if (e.defaultPrevented || el.tagName !== "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
  const line = el.closest("[data-line]");
  const inCells = cellsOf(line).indexOf(el);
  if (e.key === "Enter" && el.getAttribute("role") !== "combobox") {
    e.preventDefault();
    const missing = [...(line?.querySelectorAll<HTMLInputElement>("[data-needed] input") ?? [])].find((x) => x !== el && !x.disabled && empty(x));
    if (missing && inCells >= 0) put(missing);
    else if (last) onAdd();
    else put(itemOf(line?.nextElementSibling));
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const to = e.key === "ArrowDown" ? line?.nextElementSibling : line?.previousElementSibling;
    const next = inCells >= 0 ? cellsOf(to)[inCells] : el.getAttribute("role") === "combobox" ? itemOf(to) : null;
    if (!next) return;
    e.preventDefault();
    put(next);
  }
}

/**
 * The lines of a document, the same for quotes, invoices and bills: the item first, then the columns this document
 * uses. In a narrow place (a phone, or beside the paper) each line becomes two rows, with its labels above the fields.
 */
export function DocLines<L extends { key: number }>({ title = "Items", itemLabel = "Item", lines, columns, item, below, onAdd, onRemove, onUndo, hint }: {
  title?: string;
  itemLabel?: string;
  lines: L[];
  columns: LineColumn<L>[];
  item: (line: L, index: number) => React.ReactNode;
  /** A full-width part under a line, such as its serial numbers. */
  below?: (line: L) => React.ReactNode;
  onAdd: () => void;
  /** Takes the line away; `false` when it may not go (the line then stays and no Undo is offered). */
  onRemove: (key: number) => void | false;
  /** Puts a removed line back where it was: the "Undo" of the note shown after a removal. */
  onUndo?: (line: L, at: number) => void;
  hint?: React.ReactNode;
}) {
  const remove = (l: L, i: number) => {
    if (onRemove(l.key) === false || !onUndo) return;
    toast(`Line ${i + 1} removed`, { duration: 6000, action: { label: "Undo", onClick: () => onUndo(l, i) } });
  };
  const cols = { "--cols": `1.25rem minmax(0,1fr) ${columns.map((c) => c.width).join(" ")} 1.75rem` } as React.CSSProperties;
  return (
    <section className="@container rounded-xl border bg-card" aria-label={title} style={cols}>
      <div className="doc-lines-head hidden grid-cols-(--cols) gap-2 rounded-t-xl border-b px-3 py-1.5 text-xs font-medium @4xl:grid">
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
            onKeyDown={(e) => moveInLines(e, i === lines.length - 1, onAdd)}
            className="grid grid-cols-[minmax(0,1fr)_1.75rem] items-start gap-x-2 gap-y-1.5 px-3 py-2 @4xl:grid-cols-(--cols) @4xl:py-1.5"
          >
            <span className="hidden pt-2 text-xs text-muted-foreground tabular-nums @4xl:block">{i + 1}</span>
            {item(l, i)}
            <Button data-remove-line type="button" variant="ghost" size="icon-sm" className="mt-0.5 text-muted-foreground hover:text-destructive @4xl:order-last" aria-label={`Remove line ${i + 1}`} title="Remove this line" disabled={lines.length === 1} onClick={() => remove(l, i)}>
              <Trash2 />
            </Button>
            <div data-cells className="col-span-2 grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] items-start gap-2 has-[>[data-col=vat]:first-child]:grid-cols-[minmax(8.75rem,1.6fr)_repeat(auto-fit,minmax(5.25rem,1fr))] @4xl:contents">
              {columns.map((c) => (
                <div key={c.key} data-col={c.key} data-needed={c.needed || undefined} className={`grid min-w-0 gap-0.5 @max-4xl:last:col-[span_2/-1] ${c.end ? "text-end" : ""}`}>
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
        <Button data-add-line type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus /> Line
          <span aria-hidden className="ms-1 max-sm:hidden">
            <Key>Alt L</Key>
          </span>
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

/** Takes away the line the cursor is in, and leaves the cursor in the line that took its place (the last line stays). */
export function removeLineAtCursor() {
  const line = document.activeElement?.closest("[data-line]");
  const bin = line?.querySelector<HTMLButtonElement>("[data-remove-line]");
  if (!line || !bin || bin.disabled) return;
  const n = [...(line.parentElement?.children ?? [])].indexOf(line);
  bin.click();
  requestAnimationFrame(() => {
    const left = document.querySelectorAll("[data-line]");
    put(itemOf(left[Math.min(n, left.length - 1)]));
  });
}

/** After the customer is chosen: on to the first line, when nothing is written there yet. */
export function focusFirstLine() {
  requestAnimationFrame(() => {
    const first = itemOf(document.querySelector("[data-line]"));
    if (first && !first.value) first.focus();
  });
}

/** Puts the cursor in the last line, once it is drawn (after Enter or "Line"). */
export function focusLastLine() {
  requestAnimationFrame(() => {
    const all = document.querySelectorAll<HTMLInputElement>("input[aria-label='Item or description']");
    all[all.length - 1]?.focus();
  });
}
