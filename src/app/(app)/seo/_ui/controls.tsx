"use client";

import { BarChart3, Eye, EyeOff, Gauge, MapPin, Plus, ScanSearch, Search, Swords, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Result } from "@/lib/prospecting/result";
import type { KeywordStatus } from "@/lib/website/keywords";
import { addGapIdeasAction, checkProfileAction, checkRanksAction, competitorGapAction, fillVolumesAction, startCrawlAction, startSpeedAction } from "../dataforseo-actions";
import { addSearchAction, deleteKeywordAction, importKeywordsAction, setKeywordStatusAction, setKeywordTrackedAction } from "../keyword-actions";
import { usePaid } from "./use-paid";
import { useSite } from "./use-site";

/** Runs an action, shows its problem or the success text, and reloads the numbers. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<Result<T>>, ok?: (v: T) => string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.error !== undefined) return void toast.error(res.error);
      if (ok) toast.success(ok(res.value));
      after?.();
      router.refresh();
    });
  return { pending, run };
}

/** Import a keyword list (.csv with a "keyword" column, such as a Google Keyword Planner export). */
export function KeywordImport() {
  const site = useSite();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          start(async () => {
            const form = new FormData();
            form.set("file", file);
            const res = await importKeywordsAction(site, form);
            if (input.current) input.current.value = "";
            if (res.error !== undefined) return void toast.error(res.error);
            toast.success(`${res.value.added} added, ${res.value.updated} updated${res.value.skipped ? `, ${res.value.skipped} skipped` : ""}`);
            router.refresh();
          });
        }}
      />
      <Button size="sm" pending={pending} onClick={() => input.current?.click()}>
        <Upload /> Import .csv
      </Button>
    </>
  );
}

const STATUSES: { key: KeywordStatus; label: string }[] = [
  { key: "idea", label: "Idea" },
  { key: "planned", label: "Planned" },
  { key: "writing", label: "Writing" },
  { key: "draft", label: "Draft" },
  { key: "published", label: "Published" },
];

/** Status and planned date of one keyword, saved on change. A published target page keeps it published. */
export function KeywordState({ id, status, plannedFor, locked }: { id: number; status: KeywordStatus; plannedFor: string | null; locked: boolean }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (next: { status?: KeywordStatus; plannedFor?: string | null }) =>
    start(async () => {
      const res = await setKeywordStatusAction(site, { id, status: next.status ?? status, plannedFor: next.plannedFor === undefined ? plannedFor : next.plannedFor });
      if (res.error !== undefined) return void toast.error(res.error);
      router.refresh();
    });
  return (
    <div className="flex items-center gap-1.5" aria-busy={pending}>
      <NativeSelect size="sm" className="w-28" aria-label="Status" value={status} disabled={locked || pending} onChange={(e) => save({ status: e.target.value as KeywordStatus })}>
        {STATUSES.map((s) => (
          <NativeSelectOption key={s.key} value={s.key}>
            {s.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <input
        type="date"
        aria-label="Planned for"
        defaultValue={plannedFor ?? ""}
        disabled={pending}
        onBlur={(e) => e.target.value !== (plannedFor ?? "") && save({ plannedFor: e.target.value || null })}
        className="h-7 rounded-md border bg-background px-1.5 text-xs"
      />
    </div>
  );
}

export function KeywordDelete({ id, keyword }: { id: number; keyword: string }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      pending={pending}
      aria-label={`Remove "${keyword}"`}
      title="Remove from the plan"
      onClick={() =>
        confirm(`Remove "${keyword}" from the SEO plan?`) &&
        start(async () => {
          const res = await deleteKeywordAction(site, id);
          if (res.error !== undefined) return void toast.error(res.error);
          router.refresh();
        })
      }
    >
      <Trash2 />
    </Button>
  );
}

/** The paid DataForSEO buttons on the Rankings tab (admins only; the price is asked about first). */
export function DfsButtons() {
  const site = useSite();
  const vol = usePaid("volumes", "Get search volumes");
  const rank = usePaid("ranks", "Check rankings now");
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        pending={vol.pending}
        title="Monthly searches and difficulty for keywords that have none"
        onClick={() => vol.run(() => fillVolumesAction(site), (v) => `Search volumes for ${v.updated} keyword(s)`)}
      >
        <BarChart3 /> Get volumes
      </Button>
      <Button
        size="sm"
        variant="outline"
        pending={rank.pending}
        title="Google positions of the tracked keywords (also runs once a week)"
        onClick={() =>
          rank.run(
            () => checkRanksAction(site),
            (v) =>
              v.ordered
                ? `${v.ordered} searches ordered${v.stopped ? " (stopped at the spending limit)" : ""}. Results come in over the next 5-45 minutes.`
                : v.stopped
                  ? "The month's budget or today's limit is used up. See SEO › Settings."
                  : "Every tracked keyword was already checked or ordered today.",
          )
        }
      >
        <Search /> Check rankings now
      </Button>
      {vol.dialog}
      {rank.dialog}
    </div>
  );
}

/** "Add to plan" for one search from the competitor gap. */
export function AddGapIdea({ keyword }: { keyword: string }) {
  const site = useSite();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      pending={pending}
      onClick={() =>
        start(async () => {
          const res = await addGapIdeasAction(site, [keyword]);
          if (res.error !== undefined) return void toast.error(res.error);
          toast.success(res.value.added ? `"${keyword}" added to the plan` : "Already in the plan");
          router.refresh();
        })
      }
    >
      <Plus /> Add
    </Button>
  );
}

/** The eye: this keyword is (not) in the weekly ranking check. */
export function KeywordTrack({ id, tracked }: { id: number; tracked: boolean }) {
  const site = useSite();
  const { pending, run } = useRun();
  return (
    <Button size="icon-sm" variant="ghost" pending={pending} aria-pressed={tracked} aria-label="Weekly ranking check" title={tracked ? "In the weekly ranking check (click to leave out)" : "Not in the weekly ranking check (click to add)"} onClick={() => run(() => setKeywordTrackedAction(site, id, !tracked))}>
      {tracked ? <Eye /> : <EyeOff className="opacity-40" />}
    </Button>
  );
}

/** "Add" for a search Google already shows us for. */
export function AddSearch({ query, page }: { query: string; page: string }) {
  const site = useSite();
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant="ghost" pending={pending} onClick={() => run(() => addSearchAction(site, { query, page }), (v) => (v.added ? `"${query}" added to the plan` : "Already in the plan"))}>
      <Plus /> Add
    </Button>
  );
}

export function GapButton() {
  const site = useSite();
  const { pending, run, dialog } = usePaid("gap", "Find competitor gap");
  return (
    <>
      <Button size="sm" pending={pending} title="Reads what each competitor in the project settings ranks for" onClick={() => run(() => competitorGapAction(site), (v) => `${v.rows} searches found`)}>
        <Swords /> Find competitor gap
      </Button>
      {dialog}
    </>
  );
}

export function CrawlButton({ busy }: { busy: boolean }) {
  const site = useSite();
  const { pending, run, dialog } = usePaid("crawl", "Crawl the site");
  return (
    <>
      <Button size="sm" pending={pending} disabled={busy} title="Reads every page of the site" onClick={() => run(() => startCrawlAction(site), (v) => (v.started ? "Crawl started. It takes 10-20 minutes." : "A crawl is already running."))}>
        <ScanSearch /> Crawl the site
      </Button>
      {dialog}
    </>
  );
}

export function SpeedButton({ busy }: { busy: boolean }) {
  const site = useSite();
  const { pending, run, dialog } = usePaid("speed", "Test speed");
  return (
    <>
      <Button size="sm" pending={pending} disabled={busy} title="Google's phone speed test on 6 pages" onClick={() => run(() => startSpeedAction(site), (v) => (v.pages ? `Testing ${v.pages} pages. It takes a few minutes.` : "A test is already running."))}>
        <Gauge /> Test speed
      </Button>
      {dialog}
    </>
  );
}

/** Looks the business up on Google Maps by name. The form starts from the last name each time it opens. */
export function ProfileCheck({ name: last }: { name: string }) {
  const site = useSite();
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(last);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setName(last);
      }}
    >
      <PopoverTrigger render={<Button size="sm" />}>
        <MapPin /> Look up
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => checkProfileAction(site, name),
              (v) => (v.found ? "Profile read" : "Google shows no business under this name"),
              () => setOpen(false),
            );
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="gbp-name">Business name as on Google Maps</Label>
            <Input id="gbp-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <Button type="submit" size="sm" pending={pending}>
            Look up
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
