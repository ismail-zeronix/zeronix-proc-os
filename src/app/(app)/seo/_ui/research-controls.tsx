"use client";

import { Check, Download, FileUp, ListPlus, Plus, RefreshCw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ExportButton } from "@/components/export-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { MARKETS, type MarketCode } from "@/lib/website/dataforseo-core";
import { COST } from "@/lib/website/seo-lookup-core";
import { seoPath } from "@/lib/website/seo-projects-core";
import { refreshLinksAction } from "../dataforseo-actions";
import { addCompetitorAction, lookupAction, planFromLookupAction } from "../lookup-actions";
import { bingKeywordsAction, readBingLinksAction } from "../project-actions";
import { useRun } from "./controls";
import { usePaid } from "./use-paid";
import { useSite } from "./use-site";

/** The controls of Backlinks, Look up a site and Keyword research. */

const n = (v: number) => v.toLocaleString("en-US");
const count = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

// ---------- backlinks ----------

/** "Read links": every link to the website now (admins; also runs once a week). */
export function RefreshLinks() {
  const site = useSite();
  const { pending, run, dialog } = usePaid("links", "Read every link");
  return (
    <>
      <Button
        size="sm"
        pending={pending}
        title="Reads every link to the site from DataForSEO (about USD 0.15; also runs once a week)"
        onClick={() => run(() => refreshLinksAction(site), (v) => `${count(v.links, "link")} from ${count(v.sites, "site")}${v.fresh ? ` · ${n(v.fresh)} new here` : ""}${v.lost ? ` · ${n(v.lost)} lost` : ""}${v.stopped ? " · stopped early: the budget or the credit ran out" : ""}`)}
      >
        <RefreshCw /> Read links
      </Button>
      {dialog}
    </>
  );
}

/** "From Bing": the links Bing Webmaster Tools knows, free (also once a week). */
export function BingLinks() {
  const site = useSite();
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant="outline" pending={pending} title="Adds the links Bing Webmaster Tools knows. Free; also runs once a week" onClick={() => run(() => readBingLinksAction(site), (v) => (v.added || v.updated ? `Bing: ${count(v.added, "link")} added, ${n(v.updated)} known already` : "Bing knows no links to this website yet"))}>
      <Download /> From Bing
    </Button>
  );
}

/** Adds the links of an Ahrefs or Search Console export (a file of up to 9 MB, so not a server action). */
export function ImportLinks() {
  const site = useSite();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const send = (file: File) =>
    start(async () => {
      const form = new FormData();
      form.set("site", site);
      form.set("file", file);
      const res = await fetch("/api/seo/links", { method: "POST", body: form })
        .then(async (r) => ({ ok: r.ok, body: await r.json() }))
        .catch(() => ({ ok: false, body: { error: "The file could not be sent. Please try again." } }));
      if (!res.ok) return void toast.error(res.body.error ?? "The file could not be read.");
      const { source, added, updated, skipped } = res.body as { source: string; added: number; updated: number; skipped: number };
      toast.success(`${source === "gsc" ? "Search Console" : "Ahrefs"}: ${count(added, "link")} added, ${n(updated)} known already${skipped ? `, ${n(skipped)} left out` : ""}`);
      router.refresh();
    });
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) send(file);
        }}
      />
      <Button size="sm" variant="outline" pending={pending} title="Add the links of an Ahrefs “Backlinks” export or a Search Console “Latest links” export (.csv)" onClick={() => input.current?.click()}>
        <FileUp /> Import file
      </Button>
    </>
  );
}

/** One list as .csv, filtered as on the page. */
export const ExportList = ({ url, label }: { url: string; label: string }) => (
  <ExportButton url={url} label={label} size="sm" variant="outline" title="Download this list as .csv">
    <Download /> Export
  </ExportButton>
);

// ---------- look up a site, keyword research ----------

/**
 * The box at the top of both pages. An answer from the last week opens for free; otherwise it is asked for, which only
 * admins can do (others open the saved one).
 */
export function LookupForm({ kind, value, market, admin, bing }: { kind: "site" | "keyword"; value: string; market: MarketCode; admin: boolean; /** Bing is connected: offer its free searches too. */ bing?: boolean }) {
  const site = useSite();
  const router = useRouter();
  const [target, setTarget] = useState(value);
  const [country, setCountry] = useState(market);
  const [seen, setSeen] = useState(`${value}|${market}`);
  const [pending, start] = useTransition();
  const [asking, startBing] = useTransition();
  // a chip or the back button opened another one
  if (seen !== `${value}|${market}`) {
    setSeen(`${value}|${market}`);
    setTarget(value);
    setCountry(market);
  }
  const markets = kind === "site" ? MARKETS.filter((m) => m.labs) : MARKETS;
  const cost = kind === "site" ? COST.site : COST.keyword(country);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await lookupAction(site, { kind, target, market: country });
          if (res.error !== undefined) return void toast.error(res.error);
          router.push(kind === "site" ? seoPath(site, "lookup", { d: res.value.target, m: res.value.market }) : seoPath(site, "research", { k: res.value.target, m: res.value.market }));
          router.refresh();
        });
      }}
    >
      <div className="relative w-full sm:w-80">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="h-8 pl-8" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={kind === "site" ? "Website" : "Keyword"} placeholder={kind === "site" ? "Any website, e.g. microless.com" : "Any keyword, e.g. mikrotik router"} required />
      </div>
      <NativeSelect size="sm" aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value as MarketCode)}>
        {markets.map((m) => (
          <NativeSelectOption key={m.code} value={m.code}>
            {m.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" size="sm" pending={pending} disabled={!target.trim()}>
        {kind === "site" ? "Look up" : "Research"}
      </Button>
      {bing && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          pending={asking}
          disabled={!target.trim()}
          title="Related searches with Bing's own numbers"
          onClick={() =>
            startBing(async () => {
              const res = await bingKeywordsAction(site, target, country);
              if (res.error !== undefined) return void toast.error(res.error);
              if (!res.value.found) toast.info("Bing has no related searches for this in that country");
              router.push(seoPath(site, "research", { k: target.trim().toLowerCase(), m: country, view: "bing" }));
              router.refresh();
            })
          }
        >
          Ask Bing, free
        </Button>
      )}
      <span className="text-xs text-muted-foreground">{admin ? `${bing ? "Research costs about" : "About"} USD ${cost.toFixed(2)}, then free for a week.` : "Opens what was looked up before. An admin looks up new ones."}</span>
    </form>
  );
}

/** Asks for one answer: the links of a looked-up site, or an answer that is over a week old. */
export function LookupAgain({ kind, target, market, label, primary }: { kind: "site" | "links" | "keyword"; target: string; market: MarketCode; label: string; primary?: boolean }) {
  const site = useSite();
  const { pending, run } = useRun();
  const cost = kind === "site" ? COST.site : kind === "links" ? COST.links : COST.keyword(market);
  return (
    <Button size="sm" variant={primary ? "default" : "outline"} pending={pending} title={`About USD ${cost.toFixed(2)}`} onClick={() => run(() => lookupAction(site, { kind, target, market }))}>
      <RefreshCw /> {label}
    </Button>
  );
}

export function AddCompetitor({ domain }: { domain: string }) {
  const site = useSite();
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant="outline" pending={pending} title="Competitors and the sites to contact then take it into account" onClick={() => run(() => addCompetitorAction(site, domain), () => `${domain} is now a competitor`)}>
      <Plus /> Add as competitor
    </Button>
  );
}

// ---------- ticking searches for the plan ----------

const PickContext = createContext<{ on: Set<string>; set: (next: Set<string>) => void; all: string[] } | null>(null);

/** Ticks on one page of a keyword list. `all` are the searches that can be ticked (not those in the plan). Give it a `key` per page, so another page starts with none. */
export function Picks({ all, children }: { all: string[]; children: React.ReactNode }) {
  const [on, set] = useState<Set<string>>(new Set());
  return <PickContext.Provider value={{ on, set, all }}>{children}</PickContext.Provider>;
}

export function Pick({ keyword, planned }: { keyword: string; planned: boolean }) {
  const p = useContext(PickContext);
  if (planned) return <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-label="In the plan" />;
  if (!p) return null;
  return (
    <Checkbox
      aria-label={`Pick "${keyword}"`}
      checked={p.on.has(keyword)}
      onCheckedChange={(v) => {
        const next = new Set(p.on);
        if (v) next.add(keyword);
        else next.delete(keyword);
        p.set(next);
      }}
    />
  );
}

export function PickAll() {
  const p = useContext(PickContext);
  if (!p?.all.length) return null;
  const every = p.all.every((k) => p.on.has(k));
  return <Checkbox aria-label="Pick every search on this page" checked={every} indeterminate={!every && p.on.size > 0} onCheckedChange={() => p.set(new Set(every ? [] : p.all))} />;
}

/** Puts one search of a saved lookup into the plan. */
export function PlanOne({ lookup, keyword }: { lookup: number; keyword: string }) {
  const site = useSite();
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant="outline" pending={pending} onClick={() => run(() => planFromLookupAction(site, lookup, [keyword]), () => `"${keyword}" added to the plan`)}>
      <ListPlus /> Add to plan
    </Button>
  );
}

/** "Add 5 to plan", with the saved lookup the searches are in. */
export function PickAdd({ lookup }: { lookup: number }) {
  const site = useSite();
  const p = useContext(PickContext);
  const { pending, run } = useRun();
  const picked = p?.on.size ?? 0;
  return (
    <Button
      size="sm"
      pending={pending}
      disabled={!picked}
      title="Puts the ticked searches into Keywords as ideas"
      onClick={() =>
        run(
          () => planFromLookupAction(site, lookup, [...(p?.on ?? [])]),
          (v) => (v.added ? `${count(v.added, "search", "searches")} added to the plan` : "Already in the plan"),
          () => p?.set(new Set()),
        )
      }
    >
      <ListPlus /> {picked ? `Add ${picked} to plan` : "Add to plan"}
    </Button>
  );
}
