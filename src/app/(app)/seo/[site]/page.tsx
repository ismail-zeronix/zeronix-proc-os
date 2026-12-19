import type { Metadata } from "next";
import { ChevronRight, CircleCheck } from "lucide-react";
import Link from "next/link";
import { TrendPanel } from "@/components/charts/trend-panel";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { cn } from "@/lib/utils";
import { linkStanding } from "@/lib/website/backlinks";
import { getDfs } from "@/lib/website/dataforseo";
import { monthOf, spentIn } from "@/lib/website/dataforseo-core";
import { aiOverview } from "@/lib/website/dataforseo-tools";
import { googleReady, queryPages, queryStats, searchOverview } from "@/lib/website/gsc";
import { indexOverview } from "@/lib/website/index-check";
import { auditOverview, emptyCategories } from "@/lib/website/seo-audit";
import { competingPages, findings, hasError, looksAutomated } from "@/lib/website/seo-audit-core";
import { seoPath } from "@/lib/website/seo-projects-core";
import { dubaiDay } from "@/lib/website/traffic";
import { openProject } from "../access";
import { dayLabel, isNear, SEVERITY, Stat, ProjectTitle, type Params } from "../_ui/parts";

export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> {
  return { title: `Overview · ${(await params).site}` };
}

const RANGES = [28, 90, 365] as const;
const n = (v: number) => v.toLocaleString("en-US");
const daysAgo = (d: number) => dubaiDay(new Date(Date.now() - d * 86400_000));

/** Where one website stands in Google, and what to do next, from Search Console and the last checks. */
export default async function SeoOverviewPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project }, sp] = await Promise.all([openProject(params), searchParams]);
  const days = RANGES.find((r) => String(r) === sp.days) ?? 28;
  const [dfs, gsc, audit, links, empty, index, ai, queries, pairs, now, before] = await Promise.all([
    getDfs(),
    googleReady(project),
    auditOverview(project),
    linkStanding(project),
    project.store ? emptyCategories() : [],
    indexOverview(project),
    aiOverview(project),
    queryStats(project),
    queryPages(project),
    searchOverview(project, daysAgo(days), daysAgo(0)),
    searchOverview(project, daysAgo(days * 2), daysAgo(days + 1)),
  ]);
  const impressions = queries.reduce((s, q) => s + q.impressions, 0);
  const asked = index.rows.filter((r) => r.indexed !== null);
  const inGoogle = asked.filter((r) => r.indexed).length;
  const answers = ai.byEngine.reduce((s, e) => s + e.answers, 0);
  const named = ai.byEngine.reduce((s, e) => s + e.mentioned, 0);
  const list = findings({
    domain: project.domain,
    brand: project.brandWords[0] ?? project.name,
    connected: Boolean(dfs?.login),
    budgetUsd: dfs?.budgetUsd ?? 0,
    lastError: dfs?.lastError ?? "",
    aiAnswers: answers,
    aiFailed: ai.failed,
    aiNamed: named,
    gsc,
    impressions,
    automated: queries.filter(looksAutomated).reduce((s, q) => s + q.impressions, 0),
    nearPageOne: queries.filter(isNear).length,
    competing: competingPages(pairs).length,
    indexChecked: asked.length,
    notIndexed: asked.length - inGoogle,
    emptyCategories: empty,
    crawlErrors: audit.crawl ? audit.crawl.pages.filter(hasError).length : null,
    linkingSites: links?.sites ?? null,
    slowPages: audit.speed.filter((s) => (s.result.lcp ?? 0) > 2.5).length,
    profileTodo: audit.profile?.result.todo ?? [],
  });
  const was = (v: number) => `${n(v)} the ${days} days before`;
  // Google is two days behind: the lines stop at the last day it gave
  const last = now.daily.reduce((d, x) => (x.day > d ? x.day : d), "");
  const byDay = new Map(now.daily.map((x) => [x.day, x]));
  const points = Array.from({ length: days + 1 }, (_, i) => daysAgo(days - i))
    .filter((d) => d <= last)
    .map((d) => ({ label: dayLabel(d), clicks: byDay.get(d)?.clicks ?? 0, impressions: byDay.get(d)?.impressions ?? 0 }));
  const range = days === 365 ? "12 months" : `${days} days`;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Overview" />} meta={dfs?.login ? `DataForSEO: $${spentIn(dfs, monthOf(dubaiDay())).toFixed(2)} of $${dfs.budgetUsd} used this month` : undefined}>
        <Segmented items={RANGES.map((d) => ({ href: seoPath(project.domain, "", { days: d === 28 ? "" : String(d) }), label: d === 365 ? "12 months" : `${d} days`, title: `Last ${d} days`, active: d === days }))} />
      </PageToolbar>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label={`Clicks from Google, ${range}`} value={n(now.totals.clicks)} hint={was(before.totals.clicks)} />
        <Stat label={`Times shown in Google, ${range}`} value={n(now.totals.impressions)} hint={was(before.totals.impressions)} />
        <Stat label="Searches on page one, 28 days" value={n(queries.filter((q) => q.position <= 10).length)} hint={`of ${n(queries.length)} we show up for`} />
        <Stat label="Pages in Google" value={asked.length ? n(inGoogle) : "—"} hint={asked.length ? `${n(asked.length)} of ${n(index.rows.length)} asked` : `${n(index.rows.length)} in the sitemap, not asked yet`} />
        <Stat label="Site check score" value={audit.crawl?.score ?? "—"} hint={audit.crawl ? `${n(audit.crawl.pages.length)} pages, ${dayLabel(audit.crawl.at)}` : "not crawled yet"} />
        <Stat label="Sites linking to us" value={links ? n(links.sites) : "—"} hint={links ? (links.fresh || links.lost ? `${n(links.fresh)} links new, ${n(links.lost)} lost in 90 days` : links.at ? dayLabel(links.at) : "from a file") : "not read yet"} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-5">
        {points.length > 1 && (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 xl:col-span-3">
            <TrendPanel title="Clicks from Google" hint="Per day, from Search Console (about two days behind)" points={points} series={[{ key: "clicks", label: "Clicks", color: "var(--series-1)" }]} />
            <TrendPanel title="Times shown in Google" hint="Per day" points={points} series={[{ key: "impressions", label: "Shown", color: "var(--series-7)" }]} />
          </div>
        )}
        <section className={cn("min-w-0 rounded-lg border bg-card", points.length > 1 ? "xl:col-span-2" : "xl:col-span-5")}>
        <header className="border-b px-3 py-2">
          <h2 className="text-sm font-semibold">What to do next</h2>
          <p className="text-xs text-muted-foreground">Worked out from Search Console{project.store ? ", the catalogue" : ""} and the last checks, most serious first.</p>
        </header>
        {list.length ? (
          <ul className="divide-y text-sm">
            {list.map((f) => {
              const s = SEVERITY[f.severity];
              return (
                <li key={f.title}>
                  <Link href={f.href} className="flex items-start gap-2.5 px-3 py-2 hover:bg-muted/50">
                    <s.icon className={cn("mt-0.5 size-4 shrink-0", s.tone)} aria-label={s.label} />
                    <span className="grid min-w-0 flex-1">
                      <span className="font-medium">{f.title}</span>
                      <span className="text-xs text-muted-foreground">{f.detail}</span>
                    </span>
                    <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-emerald-600" aria-hidden /> Nothing needs attention.
          </p>
        )}
        </section>
      </div>
    </div>
  );
}

