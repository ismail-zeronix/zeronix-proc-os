"use client";

import { Check, CloudOff, Eye, EyeOff, Keyboard, Loader2, PenLine } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { BackButton } from "@/components/back-button";
import { FitWidth } from "@/components/fit-width";
import { Key } from "@/components/key-hints";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { removeLineAtCursor } from "./doc-lines";
import type { DraftState } from "./use-draft";

const KEY = "doc-paper";
const WIDE = "(min-width: 80rem)";
const ROOMY = "(min-width: 96rem)";
const sub = (fn: () => void) => {
  const m = window.matchMedia(ROOMY);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};
/** Beside the form on a big screen unless it was closed there; on a smaller one only when asked for. */
const usual = () => {
  const kept = window.matchMedia(WIDE).matches ? window.localStorage.getItem(KEY) : "off";
  return kept ? kept === "on" : window.matchMedia(ROOMY).matches;
};

/**
 * The screen every document is written on: quotes, invoices and bills, new ones and corrections. On top, always in
 * sight: what it is, its total and Save. Then who and when, the lines, and the totals, with the real paper beside it.
 */
export function DocScreen({ back, title, subtitle, total, draft, why, actions, notices, paper, children }: {
  back: string;
  title: string;
  subtitle: React.ReactNode;
  /** The total as printed, next to Save. */
  total: string;
  draft?: DraftState;
  /** Why Save cannot be pressed yet, shown beside it (a greyed button alone says nothing). */
  why?: string | null;
  /** Save, and what stands before it. */
  actions: React.ReactNode;
  notices?: React.ReactNode;
  /** The paper the customer gets, drawn from what is typed. A supplier's bill has none. */
  paper?: React.ReactNode;
  children: React.ReactNode;
}) {
  const start = useSyncExternalStore(sub, usual, () => false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const shown = !!paper && (chosen ?? start);
  const toggle = () => {
    setChosen(!shown);
    if (window.matchMedia(WIDE).matches) window.localStorage.setItem(KEY, shown ? "off" : "on");
  };
  const saving = useRef<HTMLDivElement>(null);
  const latest = useRef(toggle);
  useEffect(() => {
    latest.current = toggle;
  });
  const hasPaper = !!paper;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a window over the document (a new customer) has its own keys
      if ((e.target as HTMLElement | null)?.closest?.("[role=dialog], [role=alertdialog]")) return;
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      const run =
        ctrl && (e.key === "Enter" || e.code === "KeyS")
          ? () => {
              // the main half of a split button ("Issue invoice"), not its arrow; else the last button there
              const all = saving.current?.querySelectorAll<HTMLButtonElement>("button");
              const save = saving.current?.querySelector<HTMLButtonElement>("[data-main-action]") ?? all?.[all.length - 1];
              if (save?.disabled) toast.info(save.title || "Not ready to save yet.");
              else save?.click();
            }
          : alt && e.code === "KeyL"
            ? () => document.querySelector<HTMLButtonElement>("[data-add-line]")?.click()
            : alt && e.key === "Delete"
              ? removeLineAtCursor
              : alt && e.code === "KeyP" && hasPaper
                ? () => latest.current()
                : null;
      if (!run) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    };
    // before the fields see it: Ctrl+Enter in a line saves, it does not go to the next line
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hasPaper]);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="sticky top-(--header-h) z-20 -mx-3 -mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background/95 px-3 py-2 backdrop-blur md:-mx-4 md:-mt-4 md:px-4">
        <BackButton fallback={back} />
        <div className="grid min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">{title}</h1>
          <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
        </div>
        {draft && <DraftNote state={draft} />}
        {why && (
          <span className="text-xs text-warning-fg max-sm:order-last max-sm:w-full" role="status">
            {why}
          </span>
        )}
        <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
          <span className="text-sm font-semibold tabular-nums max-sm:me-auto" aria-label="Total">
            {total}
          </span>
          {paper && (
            <Button type="button" variant="outline" size="sm" onClick={toggle} aria-pressed={shown} title={shown ? "Hide the paper" : "See the paper as it will print"}>
              {shown ? <EyeOff className="max-xl:hidden" /> : <Eye />}
              {shown && <PenLine className="xl:hidden" />}
              {shown ? <span><span className="xl:hidden">Edit</span><span className="max-xl:hidden">Paper</span></span> : "Paper"}
            </Button>
          )}
          <Shortcuts paper={hasPaper} />
          <div ref={saving} className="contents">
            {actions}
          </div>
        </div>
      </div>
      {notices}
      <div className={shown ? "grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]" : "grid min-w-0"}>
        <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 ${shown ? "max-xl:hidden" : ""}`}>{children}</div>
        {shown && (
          <aside aria-label="The paper" className="min-w-0 overflow-hidden rounded-xl border bg-white xl:sticky xl:top-[calc(var(--header-h)+4rem)] xl:max-h-[calc(100svh-var(--header-h)-5rem)] xl:overflow-y-auto">
            <FitWidth>{paper}</FitWidth>
          </aside>
        )}
      </div>
    </div>
  );
}

/** The keys of this screen, one press away. Not on a phone. */
function Shortcuts({ paper }: { paper: boolean }) {
  const rows: [string[], string][] = [
    [["↓"], "On an empty line: the items sold most"],
    [["↑", "↓", "Enter"], "Move in a list and choose"],
    [["Enter"], "After a number: the price, then the next line"],
    [["↑", "↓"], "Same column, line above or below"],
    [["Alt", "L"], "New line"],
    [["Alt", "Delete"], "Remove this line"],
    ...(paper ? [[["Alt", "P"], "Show or hide the paper"] as [string[], string]] : []),
    [["Ctrl", "Enter"], "Save or issue"],
  ];
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" className="max-sm:hidden" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" />}>
        <Keyboard />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-1.5">
        <p className="text-sm font-semibold text-heading">Without the mouse</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-xs">
          {rows.map(([keys, what]) => (
            <div key={what} className="contents">
              <dt className="flex justify-end gap-1">
                {keys.map((k) => (
                  <Key key={k}>{k}</Key>
                ))}
              </dt>
              <dd className="text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

function DraftNote({ state }: { state: DraftState }) {
  if (state === "none") return null;
  const [Icon, text, tone] = {
    saving: [Loader2, "Saving draft", "text-muted-foreground"],
    saved: [Check, "Draft saved", "text-muted-foreground"],
    failed: [CloudOff, "Draft not saved", "text-warning-fg"],
    gone: [CloudOff, "Used or deleted in another tab", "text-warning-fg"],
  }[state] as [typeof Check, string, string];
  return (
    <span role="status" className={`flex items-center gap-1 text-xs whitespace-nowrap ${tone}`}>
      <Icon className={`size-3.5 ${state === "saving" ? "animate-spin" : ""}`} /> {text}
    </span>
  );
}

/** Who, when and on what terms: up to four fields on a row. */
export function DocHead({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Details" className="@container rounded-xl border bg-card p-3">
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-2.5 @3xl:grid-cols-4">{children}</div>
    </section>
  );
}

export function DocField({ id, label, wide, hint, children }: { id?: string; label: React.ReactNode; /** Two places instead of one. */ wide?: boolean; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`grid min-w-0 gap-1 ${wide ? "col-span-2" : ""}`}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** Under the lines: notes and extras at the start, the totals at the end. */
export function DocFoot({ children, totals }: { children?: React.ReactNode; totals: React.ReactNode }) {
  return (
    <section aria-label="Totals and notes" className="@container rounded-xl border bg-card p-3">
      <div className="grid items-start gap-3 @2xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid min-w-0 content-start gap-3 @max-2xl:order-last">{children}</div>
        <dl className="grid gap-1 text-sm">{totals}</dl>
      </div>
    </section>
  );
}

export function TotalRow({ label, children, strong, title }: { label: React.ReactNode; children: React.ReactNode; strong?: boolean; title?: string }) {
  return (
    <div title={title} className={`flex items-center justify-between gap-2 ${strong ? "border-t pt-1.5 text-base font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}
