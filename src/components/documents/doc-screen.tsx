"use client";

import { Check, CloudOff, Eye, EyeOff, Loader2, PenLine } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { BackButton } from "@/components/back-button";
import { FitWidth } from "@/components/fit-width";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
export function DocScreen({ back, title, subtitle, total, draft, actions, notices, paper, children }: {
  back: string;
  title: string;
  subtitle: React.ReactNode;
  /** The total as printed, next to Save. */
  total: string;
  draft?: DraftState;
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
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="sticky top-(--header-h) z-20 -mx-3 -mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background/95 px-3 py-2 backdrop-blur md:-mx-4 md:-mt-4 md:px-4">
        <BackButton fallback={back} />
        <div className="grid min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">{title}</h1>
          <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
        </div>
        {draft && <DraftNote state={draft} />}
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
          {actions}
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
