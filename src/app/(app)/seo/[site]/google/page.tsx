import { CircleAlert } from "lucide-react";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { pageTitles } from "@/lib/website/analytics";
import { googleReady, pageStats, queryPages, queryStats } from "@/lib/website/gsc";
import { indexOverview } from "@/lib/website/index-check";
import { listKeywords } from "@/lib/website/keywords";
import { competingPages, looksAutomated } from "@/lib/website/seo-audit-core";
import { siteUrl, type SeoProject } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { AddSearch } from "../../_ui/controls";
import { dayLabel, isNear, ListCard, NeedsGsc, pageOf, SitePath, ViewChips, ProjectTitle, type Params } from "../../_ui/parts";

export const metadata = { title: "Google search" };

const n = (v: number) => v.toLocaleString("en-US");
const VIEWS = ["searches", "pages", "index", "near", "clicks", "fresh", "competing"] as const;

/**
 * Google Search Console for one website, the last 28 days: what people typed, which pages Google shows and has, and what
 * that says to do next (searches just off page one, pages seen but not clicked, searches nobody planned for, own pages
 * competing).
 */
export default async function GoogleSearchPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  if (!(await googleReady(project)))
    return (
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <PageToolbar title={<ProjectTitle site={project.domain} page="Google search" />} />
        <NeedsGsc domain={project.domain} admin={admin} />
      </div>
    );
  const v = VIEWS.find((x) => x === one("view")) ?? "searches";
  const path = seoPath(project.domain, "google");
  const site = siteUrl(project);
  const page = pageParam(sp.page);
  const q = one("q").toLowerCase();
  const has = (s: string) => s.toLowerCase().includes(q);
  const [queries, stats, pairs, plan] = await Promise.all([queryStats(project), pageStats(project), queryPages(project), listKeywords(project)]);
  const planned = new Set(plan.map((k) => k.keyword.toLowerCase()));
  const seen = <T extends { impressions: number }>(a: T, b: T) => b.impressions - a.impressions;
  const close = queries.filter(isNear).sort((a, b) => Number(looksAutomated(a)) - Number(looksAutomated(b)) || seen(a, b));
  const unclicked = stats.filter((p) => p.impressions >= 100 && p.clicks / p.impressions < 0.015).sort(seen);
  const fresh = queries.filter((q) => q.impressions >= 5 && !planned.has(q.query.toLowerCase())).sort((a, b) => Number(looksAutomated(a)) - Number(looksAutomated(b)) || seen(a, b));
  const competing = competingPages(pairs);
  const titles = v === "clicks" ? await titlesOf(project, unclicked.map((p) => p.page)) : new Map<string, string>();
  const row = "flex items-center gap-3 px-3 py-1.5";
  const auto = <span className="ml-1.5 rounded border px-1 text-[10px] font-normal text-muted-foreground">Automated?</span>;
  const rows: RowsProps = { project, has, page, params: sp, path, site };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Google search" />} meta={`Last 28 days${project.gscImportedAt ? ` · read ${dayLabel(project.gscImportedAt)}` : ""}`}>
        <ListSearch placeholder={v === "pages" || v === "index" || v === "clicks" ? "Find a page" : "Find a search"} />
      </PageToolbar>
      {project.gscError && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> The last import failed: {project.gscError}
        </p>
      )}
      <ViewChips
        path={path}
        current={v}
        views={[
          { key: "searches", label: "Searches" },
          { key: "pages", label: "Pages" },
          { key: "index", label: "In Google?" },
          { key: "near", label: "Almost on page one", count: close.length },
          { key: "clicks", label: "Seen but not clicked", count: unclicked.length },
          { key: "fresh", label: "Not in the plan", count: fresh.length },
          { key: "competing", label: "Our pages compete", count: competing.length },
        ]}
      />
      {v === "searches" && <SearchRows {...rows} />}
      {v === "pages" && <PageRows {...rows} />}
      {v === "index" && <IndexRows {...rows} />}
      {v === "near" && (
        <ListCard path={path} title="Almost on page one" hint="Positions 8-30 in the last 28 days, likely people first: improve or expand the page, and link to it from others." empty="Nothing between positions 8 and 30 yet." total={close.filter((x) => has(x.query)).length} page={page} params={sp}>
          <ul className="divide-y text-sm">
            {pageOf(close.filter((x) => has(x.query)), page).map((q) => (
              <li key={q.query} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{q.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {q.query}
                    {looksAutomated(q) && auto}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <SitePath site={site} path={q.page} />
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums">{n(q.impressions)} shown</span>
              </li>
            ))}
          </ul>
        </ListCard>
      )}
      {v === "clicks" && (
        <ListCard
          path={path}
          title="Seen but not clicked"
          hint="Shown 100+ times with under 1.5% clicks. Past position 10 the page has to rank higher first; on page one, a better title and description help."
          empty="No page needs a better title yet."
          total={unclicked.filter((x) => has(x.page)).length}
          page={page}
          params={sp}
        >
          <ul className="divide-y text-sm">
            {pageOf(unclicked.filter((x) => has(x.page)), page).map((p) => (
              <li key={p.page} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{p.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1 font-medium">
                  <SitePath site={site} path={p.page} title={titles.get(p.page)} />
                </span>
                <span className="shrink-0 text-xs tabular-nums">
                  {n(p.impressions)} shown · {p.clicks} clicks
                </span>
              </li>
            ))}
          </ul>
        </ListCard>
      )}
      {v === "fresh" && (
        <ListCard path={path} title="Searches not in the plan" hint="Google already shows us for these (5+ times). Add puts one in the plan, aimed at the page Google shows." empty="Every search we show up for is in the plan." total={fresh.filter((x) => has(x.query)).length} page={page} params={sp}>
          <ul className="divide-y text-sm">
            {pageOf(fresh.filter((x) => has(x.query)), page).map((q) => (
              <li key={q.query} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{q.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {q.query}
                    {looksAutomated(q) && auto}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <SitePath site={site} path={q.page} />
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums">{n(q.impressions)} shown</span>
                <AddSearch query={q.query} page={q.page} />
              </li>
            ))}
          </ul>
        </ListCard>
      )}
      {v === "competing" && (
        <ListCard
          path={path}
          title="Our own pages compete"
          hint="Google shows several of our pages for the same search and cannot decide. Choose the best one, link the others to it with the search as the link text, and drop the overlap from their titles."
          empty="No search has two of our pages competing."
          total={competing.filter((x) => has(x.query)).length}
          page={page}
          params={sp}
          pageSize={25}
        >
          <ul className="divide-y text-sm">
            {pageOf(competing.filter((x) => has(x.query)), page, 25).map((c) => (
              <li key={c.query} className="grid grid-cols-[minmax(0,1fr)] gap-0.5 px-3 py-1.5">
                <span className="font-medium">
                  {c.query} <span className="text-xs font-normal text-muted-foreground tabular-nums">· {n(c.impressions)} shown</span>
                </span>
                {c.pages.map((p) => (
                  <span key={p.page} className="flex gap-2 text-xs text-muted-foreground">
                    <span className="w-28 shrink-0 tabular-nums">
                      #{p.position.toFixed(0)} · {p.impressions} shown
                    </span>
                    <span className="min-w-0 truncate">
                      <SitePath site={site} path={p.page} />
                    </span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </ListCard>
      )}
    </div>
  );
}

/** The shop's own page titles; another website's are not known here, its addresses show instead. */
const titlesOf = (p: SeoProject, paths: string[]) => (p.store ? pageTitles(paths) : Promise.resolve(new Map<string, string>()));

type RowsProps = { project: SeoProject; has: (s: string) => boolean; page: number; params: Params; path: string; site: string };
const th = "px-2 py-1.5 font-medium";
const tdNum = "w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums";

async function SearchRows({ project, has, page, params, path, site }: RowsProps) {
  const rows = (await queryStats(project)).filter((r) => has(r.query)).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.query.localeCompare(b.query));
  return (
    <ListCard
      path={path}
      title="Searches we show up for"
      hint={
        <>
          Last 28 days, clicked ones first. <b>Automated?</b> marks searches seen only on desktop, past page one and never clicked: more likely rank-checking tools than buyers. Google leaves out very rare searches.
        </>
      }
      empty="No searches found."
      total={rows.length}
      page={page}
      params={params}
    >
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Search</th>
                <th className={th}>Page shown</th>
                <th className={cn(th, "text-right")}>Clicks</th>
                <th className={cn(th, "text-right")}>Shown</th>
                <th className={cn(th, "text-right")}>Position</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pageOf(rows, page).map((r) => (
                <tr key={r.query}>
                  <td className="px-3 py-1.5">
                    <span className="font-medium">{r.query}</span>
                    {looksAutomated(r) && <span className="ml-1.5 rounded border px-1 text-[10px] text-muted-foreground">Automated?</span>}
                  </td>
                  <td className="max-w-0 px-2 py-1.5 text-xs text-muted-foreground">
                    <SitePath site={site} path={r.page} />
                  </td>
                  <td className={tdNum}>{r.clicks}</td>
                  <td className={tdNum}>{n(r.impressions)}</td>
                  <td className={tdNum}>{r.position.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

async function PageRows({ project, has, page, params, path, site }: RowsProps) {
  const all = await pageStats(project);
  const titles = await titlesOf(project, all.map((p) => p.page));
  const rows = all.filter((r) => has(r.page) || has(titles.get(r.page) ?? "")).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.page.localeCompare(b.page));
  return (
    <ListCard path={path} title="Pages Google shows" hint="Last 28 days, clicked ones first." empty="No pages found." total={rows.length} page={page} params={params}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Page</th>
                <th className={cn(th, "text-right")}>Searches</th>
                <th className={cn(th, "text-right")}>Clicks</th>
                <th className={cn(th, "text-right")}>Shown</th>
                <th className={cn(th, "text-right")}>Position</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pageOf(rows, page).map((r) => (
                <tr key={r.page}>
                  <td className="max-w-0 px-3 py-1.5">
                    <SitePath site={site} path={r.page} title={titles.get(r.page)} />
                    <span className="block truncate text-xs text-muted-foreground">{r.page}</span>
                  </td>
                  <td className={tdNum}>{n(r.queries)}</td>
                  <td className={tdNum}>{r.clicks}</td>
                  <td className={tdNum}>{n(r.impressions)}</td>
                  <td className={tdNum}>{r.position.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

async function IndexRows({ project, has, page, params, path, site }: RowsProps) {
  const { rows: all, error } = await indexOverview(project);
  const rows = all.filter((r) => has(r.path) || has(r.coverage));
  const waiting = all.filter((r) => r.indexed === null).length;
  return (
    <>
      {error && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> {error} It is tried again tomorrow.
        </p>
      )}
      <ListCard
      path={path}
        title="Is each page in Google?"
        hint={`Google's own answer for every page in the sitemap, asked again each week (free)${waiting ? `; ${n(waiting)} still to ask, a few a minute` : ""}. Not in Google first: link to those pages from others, then request indexing in Search Console.`}
        empty="No pages found."
        total={rows.length}
        page={page}
        params={params}
      >
        <ul className="divide-y text-sm">
          {pageOf(rows, page).map((r) => (
            <li key={r.path} className="flex flex-wrap items-center gap-x-3 px-3 py-1.5">
              <span className={cn("w-24 shrink-0 text-xs font-medium", r.indexed ? "text-emerald-700 dark:text-emerald-400" : r.indexed === false ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>{r.indexed ? "In Google" : r.indexed === false ? "Not in Google" : "Waiting"}</span>
              <span className="min-w-0 flex-1">
                <SitePath site={site} path={r.path} />
              </span>
              <span className="text-xs text-muted-foreground">
                {r.coverage}
                {r.lastCrawl ? ` · read ${dayLabel(r.lastCrawl)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </ListCard>
    </>
  );
}

