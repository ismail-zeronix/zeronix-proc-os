"use client";

import { Bot, Check, Link2, MessageSquarePlus, Plus, Sparkles, Trash2, Undo2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MARKETS, type MarketCode } from "@/lib/website/dataforseo-core";
import type { AiEngine } from "@/lib/website/dataforseo-extra";
import {
  addIdeasAction,
  addPromptAction,
  addStarterPromptsAction,
  deletePromptAction,
  findIdeasAction,
  findLinkGapAction,
  runAiCheckAction,
  setIdeasStatusAction,
  updateLinkProspectAction,
  updatePromptAction,
} from "../dataforseo-actions";
import { seoPath } from "@/lib/website/seo-projects-core";
import { usePaid } from "./use-paid";
import { useSite } from "./use-site";

function MarketSelect({ value, onChange, id }: { value: MarketCode; onChange: (v: MarketCode) => void; id?: string }) {
  return (
    <NativeSelect id={id} size="sm" value={value} onChange={(e) => onChange(e.target.value as MarketCode)}>
      {MARKETS.map((m) => (
        <NativeSelectOption key={m.code} value={m.code}>
          {m.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** "Find keywords": seed terms + a country → Google keyword ideas (one paid call). The form resets each time it opens. */
export function IdeaFinder({ market: initial }: { market: MarketCode }) {
  const site = useSite();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [seeds, setSeeds] = useState("");
  const [market, setMarket] = useState(initial);
  const [cluster, setCluster] = useState("");
  const [pending, start] = useTransition();
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setSeeds("");
          setCluster("");
          setMarket(initial);
        }
      }}
    >
      <PopoverTrigger render={<Button size="sm" />}>
        <Sparkles /> Find keywords
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await findIdeasAction(site, { seeds, market, cluster });
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(res.value.found ? `${res.value.found} ideas (${res.value.fresh} new)` : "Google has no ideas with searches for these terms in that country");
              setOpen(false);
              router.push(seoPath(site, "keywords", { view: "ideas", market }));
              router.refresh();
            });
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="idea-seeds">Seed terms (one per line, up to 20)</Label>
            <Textarea id="idea-seeds" rows={4} value={seeds} onChange={(e) => setSeeds(e.target.value)} placeholder={"mikrotik router\nlaptop wholesale"} required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1">
              <Label htmlFor="idea-market">Country</Label>
              <MarketSelect id="idea-market" value={market} onChange={setMarket} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="idea-cluster">Cluster</Label>
              <Input id="idea-cluster" className="h-7" value={cluster} onChange={(e) => setCluster(e.target.value)} placeholder="Networking · Kenya" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Google Ads ideas with monthly searches and what advertisers pay per click. About USD 0.08 a search.</p>
          <Button type="submit" size="sm" pending={pending}>
            Find keywords
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Add / dismiss / restore one idea, or several at once (`ids`). */
export function IdeaActions({ ids, status, compact = true }: { ids: number[]; status: "new" | "added" | "dismissed"; compact?: boolean }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; value?: unknown }>, ok?: string) =>
    start(async () => {
      const res = await fn();
      if (res.error !== undefined) return void toast.error(res.error);
      if (ok) toast.success(ok);
      router.refresh();
    });
  if (status === "added") return <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><Check className="size-3.5" /> In plan</span>;
  if (status === "dismissed")
    return (
      <Button size="sm" variant="ghost" pending={pending} onClick={() => run(() => setIdeasStatusAction(site, ids, "new"))}>
        <Undo2 /> Restore
      </Button>
    );
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant={compact ? "ghost" : "outline"} pending={pending} onClick={() => run(() => addIdeasAction(site, ids), ids.length > 1 ? `${ids.length} added to the plan` : undefined)}>
        <Plus /> {compact ? "Add" : `Add ${ids.length} buyer searches`}
      </Button>
      {compact && (
        <Button size="icon-sm" variant="ghost" aria-label="Dismiss" title="Not for us" disabled={pending} onClick={() => run(() => setIdeasStatusAction(site, ids, "dismissed"))}>
          <X />
        </Button>
      )}
    </div>
  );
}

/** "Find link gap": who links to the competitors and not to us (one paid call per competitor). */
export function LinkGapButton() {
  const site = useSite();
  const { pending, run, dialog } = usePaid("linkgap", "Find link gap");
  return (
    <>
      <Button size="sm" pending={pending} title="Reads who links to each competitor in the project settings and to us" onClick={() => run(() => findLinkGapAction(site), (v) => `${v.prospects} sites link to competitors and not to us (${v.competitors} competitors read)`)}>
        <Link2 /> Find link gap
      </Button>
      {dialog}
    </>
  );
}

const LINK_STATUSES = [
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "listed", label: "Listed" },
  { key: "skipped", label: "Skipped" },
] as const;

/** Status and notes of one link prospect, saved on change / on leaving the field. */
export function LinkProspectEdit({ id, status, notes }: { id: number; status: string; notes: string }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (patch: { status?: (typeof LINK_STATUSES)[number]["key"]; notes?: string }) =>
    start(async () => {
      const res = await updateLinkProspectAction(site, { id, ...patch });
      if (res.error !== undefined) return void toast.error(res.error);
      router.refresh();
    });
  return (
    <div className="flex items-center gap-1.5" aria-busy={pending}>
      <NativeSelect size="sm" className="w-28" aria-label="Status" value={status} disabled={pending} onChange={(e) => save({ status: e.target.value as (typeof LINK_STATUSES)[number]["key"] })}>
        {LINK_STATUSES.map((s) => (
          <NativeSelectOption key={s.key} value={s.key}>
            {s.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <input
        aria-label="Notes"
        defaultValue={notes}
        placeholder="Contact, listing link…"
        onBlur={(e) => e.target.value !== notes && save({ notes: e.target.value })}
        className="h-7 w-44 rounded-md border bg-background px-2 text-xs max-md:w-32"
      />
    </div>
  );
}

/** "Ask AI now": every active question on every engine, in the background. */
export function AiRunButton() {
  const site = useSite();
  const { pending, run, dialog } = usePaid("ai", "Ask the AI assistants now");
  return (
    <>
      <Button
        size="sm"
        pending={pending}
        title="Asks ChatGPT, Perplexity, Gemini and Claude every active question (also runs on the 1st of each month)"
        onClick={() => run(() => runAiCheckAction(site), () => "AI check started. It takes a few minutes; reload this page to see the answers.")}
      >
        <Bot /> Ask AI now
      </Button>
      {dialog}
    </>
  );
}

/** Add a question (the form resets each time it opens), or the starter set. */
export function PromptAdd({ starter, market: initial }: { /** Offer the shop's ready-made questions. */ starter: boolean; market: MarketCode }) {
  const site = useSite();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [market, setMarket] = useState<MarketCode>(initial);
  const [pending, start] = useTransition();
  const [starting, startStarter] = useTransition();
  return (
    <div className="flex gap-2">
      {starter && (
        <Button
          size="sm"
          variant="outline"
          pending={starting}
          onClick={() =>
            startStarter(async () => {
              const res = await addStarterPromptsAction(site);
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(`${res.value.added} starter questions added`);
              router.refresh();
            })
          }
        >
          Add starter questions
        </Button>
      )}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) {
            setPrompt("");
            setMarket(initial);
          }
        }}
      >
        <PopoverTrigger render={<Button size="sm" variant="outline" />}>
          <MessageSquarePlus /> Add question
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80">
          <form
            className="grid gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const res = await addPromptAction(site, { prompt, market });
                if (res.error !== undefined) return void toast.error(res.error);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <div className="grid gap-1">
              <Label htmlFor="ai-prompt">Question, as a buyer would ask an AI assistant</Label>
              <Textarea id="ai-prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Where can I buy Cisco switches in Dubai for a project in Uganda?" required />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ai-market">Buyer&apos;s country</Label>
              <MarketSelect id="ai-market" value={market} onChange={setMarket} />
            </div>
            <Button type="submit" size="sm" pending={pending}>
              Add question
            </Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Pause / resume and remove one question. */
export function PromptControls({ id, active }: { id: number; active: boolean }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.error !== undefined) return void toast.error(res.error);
      router.refresh();
    });
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => updatePromptAction(site, id, { active: !active }))}
        className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground")}
        title={active ? "Asked every month (click to pause)" : "Paused (click to ask again)"}
      >
        {active ? "Active" : "Paused"}
      </button>
      <Button size="icon-sm" variant="ghost" aria-label="Remove question" disabled={pending} onClick={() => confirm("Remove this question and its answers?") && run(() => deletePromptAction(site, id))}>
        <Trash2 />
      </Button>
    </div>
  );
}

export interface AnswerCellData {
  engine: AiEngine;
  engineName: string;
  model: string;
  checkedOn: string;
  mentioned: boolean;
  cited: boolean;
  previous: boolean | null;
  answer: string;
  sources: { domain: string; url: string; title: string }[];
  error: string;
}

/** One engine's latest answer to one question: a status chip that opens the answer and the sites it cites. */
export function AnswerCell({ data, ourHost }: { data: AnswerCellData | null; ourHost: string }) {
  if (!data) return <span className="text-xs text-muted-foreground">—</span>;
  const tone = data.error
    ? "bg-muted text-muted-foreground"
    : data.cited
      ? "bg-emerald-600 text-white"
      : data.mentioned
        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
        : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300";
  const label = data.error ? "Failed" : data.cited ? "Cited" : data.mentioned ? "Named" : "Not named";
  const lost = data.previous === true && !data.mentioned && !data.error;
  return (
    <Popover>
      <PopoverTrigger className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", tone)} title={`${data.engineName} · ${data.model}`}>
        {label}
        {lost && <span aria-label="named last time">↓</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[70vh] w-[min(36rem,90vw)] overflow-y-auto">
        <div className="grid gap-2 text-sm">
          <p className="text-xs text-muted-foreground">
            {data.engineName} · {data.model} · {new Date(`${data.checkedOn}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
          </p>
          {data.error ? <p className="text-red-700 dark:text-red-400">{data.error}</p> : <p className="whitespace-pre-wrap">{data.answer || "No text in the answer."}</p>}
          {data.sources.length > 0 && (
            <div className="grid gap-1 border-t pt-2">
              <p className="text-xs font-medium">Sites it relied on</p>
              <ul className="grid gap-0.5 text-xs">
                {data.sources.map((s) => (
                  <li key={s.url} className="truncate">
                    <a href={s.url} target="_blank" rel="noreferrer" className={cn("hover:underline", s.domain === ourHost && "font-semibold text-emerald-700 dark:text-emerald-400")}>
                      {s.domain}
                    </a>
                    {s.title ? <span className="text-muted-foreground"> · {s.title}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
