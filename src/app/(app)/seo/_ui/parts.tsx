import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Pager, PAGE_SIZE } from "@/components/pager";
import { cn } from "@/lib/utils";
import { MARKETS } from "@/lib/website/dataforseo-core";
import { buyerSignal, trendChange } from "@/lib/website/dataforseo-extra";
import type { Severity } from "@/lib/website/seo-audit-core";
import { ease } from "@/lib/website/seo-lookup-core";

/** Pieces shared by the pages of the SEO app: view chips, a list card with its own paging, and the "connect it first" box. */

export type Params = Record<string, string | string[] | undefined>;

export const chip = (on: boolean) => cn("rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap", on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted");
/** "zeronixtech.com › Rankings": always says which website, as the collapsed menu does not. Phones have the switcher above it. */
export const ProjectTitle = ({ site, page }: { site: string; page: string }) => (
  <>
    <span className="font-normal text-muted-foreground max-md:hidden">{site} › </span>
    {page}
  </>
);
export const dayLabel = (d: Date | string) => new Date(typeof d === "string" ? `${d}T00:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: typeof d === "string" ? "UTC" : "Asia/Dubai" });

/** One page of a list held in memory. A page past the end (a filter got shorter) shows the last one, like the Pager says. */
export function pageOf<T>(rows: T[], page: number, size = PAGE_SIZE): T[] {
  const last = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, last);
  return rows.slice((p - 1) * size, p * size);
}

/** The lists inside one page (`path`); the first is the default and has no `view` in its address. Switching starts at page 1. */
export function ViewChips({ path, views, current, keep = {} }: { path: string; views: { key: string; label: string; count?: number; title?: string }[]; current: string; keep?: Record<string, string> }) {
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Show">
      {views.map((v, i) => {
        const q = new URLSearchParams(i ? { view: v.key } : {});
        for (const [k, x] of Object.entries(keep)) if (x) q.set(k, x);
        return (
          <Link key={v.key} title={v.title} href={q.size ? `${path}?${q}` : path} className={chip(current === v.key)} aria-current={current === v.key ? "page" : undefined}>
            {v.label}
            {v.count !== undefined && <span className="ml-1 tabular-nums opacity-70">{v.count.toLocaleString("en-US")}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** A titled card around a list, with the pager under the rows. `path` is the page it is on. */
export function ListCard({ path, title, hint, empty, total, page, params, pageSize = PAGE_SIZE, action, children }: { path: string; title: string; hint: React.ReactNode; empty: string; total: number; page: number; params: Params; pageSize?: number; /** A button beside the title, while there are rows. */ action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card">
      <header className="flex items-start gap-3 border-b px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        {total > 0 && action}
      </header>
      {total ? children : <p className="px-3 py-3 text-sm text-muted-foreground">{empty}</p>}
      {total > 0 && (
        <footer className="border-t px-3 py-2">
          <Pager path={path} params={params} page={page} total={total} pageSize={pageSize} showSingle />
        </footer>
      )}
    </section>
  );
}

export function NeedsSetup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <CircleAlert className="size-4 text-amber-600" aria-hidden /> {title}
      </p>
      <p className="mt-1 text-muted-foreground">{children}</p>
    </section>
  );
}

/** A page of the project's own website, opened in a new tab. `site` is where it lives ("https://zeronixtech.com"). */
export function SitePath({ site, path, title }: { site: string; path: string; title?: string }) {
  return (
    <a href={`${site}${path}`} target="_blank" rel="noreferrer" className="block truncate hover:underline" title={path}>
      {title ?? path}
    </a>
  );
}

export const NeedsDfs = ({ admin, children }: { admin: boolean; children: React.ReactNode }) => (
  <NeedsSetup title="Needs DataForSEO">
    {admin ? (
      <>
        Connect it in{" "}
        <Link href="/seo/settings/dataforseo" className="text-primary hover:underline">
          SEO › Settings › DataForSEO
        </Link>{" "}
        (API login and a monthly budget).
      </>
    ) : (
      "An admin connects it in SEO › Settings."
    )}{" "}
    {children}
  </NeedsSetup>
);

export const NeedsGsc = ({ domain, admin }: { domain: string; admin: boolean }) => (
  <NeedsSetup title="Needs Google Search Console">
    {admin ? (
      <>
        Choose the Search Console property of {domain} in its{" "}
        <Link href={`/seo/${domain}/settings`} className="text-primary hover:underline">
          project settings
        </Link>
        .
      </>
    ) : (
      "An admin chooses the Search Console property in the project's settings."
    )}{" "}
    Then this shows the searches Google really shows the site for, with positions and clicks, and which pages are in Google.
  </NeedsSetup>
);

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground tabular-nums">{hint}</p>}
    </section>
  );
}

/** "12 Mar 2024" for a saved day. */
export const dateLabel = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

/** "Nov 26" for "2026-11". */
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

const TONE = {
  good: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  info: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  warn: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  plain: "bg-muted text-muted-foreground",
};
/** A small coloured word beside a name. */
export const Tag = ({ tone = "plain", title, children }: { tone?: keyof typeof TONE; title?: string; children: React.ReactNode }) => (
  <span title={title} className={cn("rounded-full px-1.5 py-px text-[10px] font-medium whitespace-nowrap", TONE[tone])}>
    {children}
  </span>
);

/** About to buy, or still comparing. */
export const Signal = ({ of }: { of: ReturnType<typeof buyerSignal> }) => (of ? <Tag tone={of === "buyer" ? "good" : "info"}>{of === "buyer" ? "Buyer" : "Research"}</Tag> : null);

/** 0-100 as a short bar with its number: how strong a website is. */
export function Strength({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span className="h-1.5 w-8 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="block h-full rounded-full bg-primary/70" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </span>
      {value}
    </span>
  );
}

/** How hard page one is, as a number and a word. */
export function Difficulty({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const word = ease(value);
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      {value} <Tag tone={word === "Easy" ? "good" : word === "Medium" ? "warn" : "bad"}>{word}</Tag>
    </span>
  );
}

/** 12 months as a bar strip (oldest left), drawn in CSS so the table stays light, with the last quarter against the one before. */
export function Trend({ values }: { values: number[] }) {
  if (values.length < 3) return <span className="text-muted-foreground">—</span>;
  const max = Math.max(...values, 1);
  const change = trendChange(values);
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-flex h-4 items-end gap-px" aria-hidden>
        {values.map((v, i) => (
          <span key={i} className="w-1 rounded-sm bg-primary/60" style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />
        ))}
      </span>
      {change !== null && <span className={cn("text-[11px] tabular-nums", change > 0 ? "text-emerald-700 dark:text-emerald-400" : change < 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>{change > 0 ? `+${change}` : change}%</span>}
    </span>
  );
}

/** How a finding or a page problem looks, by how serious it is. */
export const SEVERITY: Record<Severity, { icon: typeof Info; tone: string; label: string }> = {
  error: { icon: CircleAlert, tone: "text-red-600 dark:text-red-400", label: "Fix first" },
  warning: { icon: TriangleAlert, tone: "text-amber-600 dark:text-amber-400", label: "Improve" },
  notice: { icon: Info, tone: "text-sky-600 dark:text-sky-400", label: "Note" },
};

/** Just off page one: the searches worth working on first. */
export const isNear = (q: { position: number; impressions: number }) => q.position >= 8 && q.position <= 30 && q.impressions >= 10;

/** Country chips for a list measured in several countries. */
export function MarketChips({ markets, current, path, params = {} }: { markets: string[]; current: string; path: string; params?: Record<string, string> }) {
  if (markets.length < 2) return null;
  const href = (market: string) => {
    const q = new URLSearchParams(Object.entries({ ...params, market }).filter(([, v]) => v));
    return q.size ? `${path}?${q}` : path;
  };
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Country">
      <Link href={href("")} className={chip(!current)}>
        All countries
      </Link>
      {MARKETS.filter((m) => markets.includes(m.code)).map((m) => (
        <Link key={m.code} href={href(m.code)} className={chip(current === m.code)}>
          {m.name}
        </Link>
      ))}
    </nav>
  );
}
