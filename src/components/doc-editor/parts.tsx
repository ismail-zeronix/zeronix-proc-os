"use client";

import { ChevronUp, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DocType } from "./state";
import type { Columns } from "./types";

/** The columns each person chose, kept in their browser; `start` (Settings › Transactions) until they choose. */
const COLS = "portal:doc-cols:";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function useColumns(type: DocType, start: Columns): [Columns, (c: Columns) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(COLS + type);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const save = (c: Columns) => {
    try {
      localStorage.setItem(COLS + type, JSON.stringify(c));
    } catch {}
    listeners.forEach((fn) => fn());
  };
  try {
    if (raw) return [{ ...start, ...JSON.parse(raw) }, save];
  } catch {}
  return [start, save];
}

export interface DockPart {
  icon: LucideIcon;
  title: string;
  /** What it holds now, beside the title. */
  summary: string;
  body: ReactNode;
  hide?: boolean;
}

/**
 * The card pinned to the bottom of the screen: notes and terms on the left, the total and the main button on the right.
 * A part opens above the card, over the page, so nothing moves; a click elsewhere or Escape closes it. The round chat
 * button sits in the card's free right end, so the card stays as wide as the cards above it. On a phone the parts are
 * a normal card in the page, and only the total and the button are pinned, above the tab bar.
 */
export function Dock({ parts, hint, count, total, children }: { parts: DockPart[]; /** What is still missing. */ hint: string | null; count: string; total: string; children: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const part = parts.find((x) => x.title === open);
  const shown = !!part;
  useEffect(() => {
    if (!shown) return;
    const away = (e: Event) => e.target instanceof Node && !box.current?.contains(e.target) && setOpen(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", esc);
    };
  }, [shown]);
  return (
    <div className="contents md:sticky md:bottom-4 md:z-20 md:flex md:min-h-12 md:items-center md:gap-4 md:rounded-xl md:border md:bg-card md:py-1.5 md:pr-16 md:pl-1.5 md:shadow-lg">
      <div ref={box} className={`min-w-0 rounded-xl border bg-card p-1 ${parts.length ? "" : "max-md:hidden"} md:flex-1 md:rounded-none md:border-0 md:bg-transparent md:p-0`}>
        <div className="flex min-w-0 flex-wrap gap-1 md:flex-nowrap">
          {parts.map((x) => (
            <Button key={x.title} type="button" variant="ghost" className="min-w-0 shrink justify-start aria-expanded:bg-muted" aria-expanded={open === x.title} onClick={() => setOpen(open === x.title ? null : x.title)}>
              <x.icon className="text-muted-foreground" />
              <span className="shrink-0 font-semibold">{x.title}</span>
              <span className="hidden min-w-0 truncate text-xs font-normal text-muted-foreground @min-[60rem]/doc:inline">{x.summary}</span>
              <ChevronUp className={`text-muted-foreground ${open === x.title ? "max-md:rotate-0 md:rotate-180" : "max-md:rotate-180"}`} />
            </Button>
          ))}
        </div>
        {part && (
          <section className="@container max-md:mt-1 max-md:border-t max-md:p-2 md:absolute md:bottom-[calc(100%+0.5rem)] md:left-0 md:max-h-[60svh] md:w-full md:max-w-4xl md:overflow-y-auto md:rounded-xl md:border md:bg-popover md:p-3 md:shadow-xl" role="group" aria-label={part.title}>
            <div className="mb-2 hidden items-center justify-between md:flex">
              <h2 className="text-sm font-semibold">{part.title}</h2>
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Close" onClick={() => setOpen(null)}>
                <X />
              </Button>
            </div>
            {part.body}
          </section>
        )}
      </div>
      <div className="sticky bottom-[calc(var(--mobile-nav-h)+0.5rem)] z-20 flex items-center gap-3 rounded-xl border bg-card px-3 py-2 shadow-lg md:static md:shrink-0 md:gap-4 md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none" role="region" aria-label="Total and actions">
        <span className={`min-w-0 flex-1 truncate text-xs md:text-right ${hint ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>{hint ?? count}</span>
        <span className="flex shrink-0 items-baseline gap-2">
          <span className="text-sm text-muted-foreground max-sm:sr-only">Total</span>
          <span className="text-lg font-semibold tabular-nums">{total}</span>
        </span>
        {children}
      </div>
    </div>
  );
}

export function TextBox({ id, label, value, onChange, reset, max, placeholder, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; /** The default text, to go back to. */ reset?: string; max: number; placeholder?: string; hint?: string }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label}
        </Label>
        {reset != null && reset !== value && (
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={() => onChange(reset)}>
            Use the default
          </button>
        )}
      </div>
      <Textarea id={id} rows={3} className="min-h-20" maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** An amber line above the form, with its buttons. */
export const Notice = ({ children }: { children: ReactNode }) => <p className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-sm">{children}</p>;
