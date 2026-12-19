import { ExternalLink } from "lucide-react";
import { PageToolbar } from "@/components/page-toolbar";
import { Pager, pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { isTracked, marketName } from "@/lib/website/dataforseo-core";
import { googleReady, queryStats } from "@/lib/website/gsc";
import { listKeywords, type KeywordView } from "@/lib/website/keywords";
import { siteUrl, type SeoProject } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { dubaiDay } from "@/lib/website/traffic";
import { openProject } from "../../access";
import { KeywordDelete, KeywordImport, KeywordState, KeywordTrack } from "../../_ui/controls";
import { Ideas } from "../../_ui/ideas";
import { dayLabel, pageOf, ViewChips, ProjectTitle, type Params } from "../../_ui/parts";

export const metadata = { title: "Keywords" };

/** Clusters are shown whole (a cluster's keywords never split across pages), a few clusters per page. */
const CLUSTERS_PER_PAGE = 8;

/** The calendar shows whole weeks, a few per page. */
const WEEKS_PER_PAGE = 6;

const STATUS_TONE: Record<string, string> = {
  published: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  draft: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  writing: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  planned: "bg-muted text-foreground",
  idea: "bg-muted text-muted-foreground",
};

const monday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/** The SEO plan of one website: what to rank for, which page answers it and when it gets written, and new ideas to add. */
export default async function KeywordsPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const view = one("view") === "calendar" ? "calendar" : one("view") === "ideas" ? "ideas" : "clusters";
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "keywords");
  const list = await listKeywords(project);
  // real Google numbers for the last 28 days beside each keyword, once Search Console is connected
  const queries = view === "clusters" && (await googleReady(project)) ? await queryStats(project) : [];
  const rank = new Map(queries.map((q) => [q.query.toLowerCase(), q]));
  const clusters = [...new Set(list.map((k) => k.cluster))];
  const live = list.filter((k) => k.status === "published").length;
  const noTarget = list.filter((k) => !k.targetPath).length;
  const thisWeek = monday(dubaiDay());
  const dueThisWeek = list.filter((k) => k.plannedFor && monday(k.plannedFor) === thisWeek && k.status !== "published").length;

  const meta = [`${list.length} keywords`, `${clusters.length} clusters`, `${live} live`, `${dueThisWeek} due this week`, noTarget ? `${noTarget} without a page` : ""].filter(Boolean).join(" · ");
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Keywords" />} meta={meta}>
        {view !== "ideas" && <KeywordImport />}
      </PageToolbar>
      <ViewChips
        path={path}
        current={view}
        views={[
          { key: "clusters", label: "Plan", title: "Every keyword, by subject" },
          { key: "calendar", label: "Calendar", title: "What gets written when" },
          { key: "ideas", label: "Ideas", title: "Searches found by Google, to add or dismiss" },
        ]}
      />
      {view === "ideas" ? (
        <Ideas project={project} admin={admin} market={/^[A-Z]{2}$/.test(one("market")) ? one("market") : ""} status={one("status")} signal={one("signal")} page={page} params={sp} />
      ) : list.length === 0 ? (
        <section className="rounded-lg border bg-card p-6 text-sm">
          <p className="font-medium">No keywords yet.</p>
          <p className="mt-1 text-muted-foreground">
            Find some under Ideas, add the searches Google already shows you for (Google search › Not in the plan), or import a .csv with a &quot;keyword&quot; column, such as a Google Keyword Planner export.
          </p>
        </section>
      ) : view === "clusters" ? (
        <>
          <Clusters project={project} list={list} clusters={pageOf(clusters, page, CLUSTERS_PER_PAGE)} rank={rank} />
          <Pager path={path} params={sp} page={page} total={clusters.length} pageSize={CLUSTERS_PER_PAGE} />
        </>
      ) : (
        <Calendar path={path} list={list} thisWeek={thisWeek} page={page} params={sp} />
      )}
    </div>
  );
}

function Target({ k, site }: { k: KeywordView; site: string }) {
  if (!k.targetPath) return <span className="text-xs text-amber-700 dark:text-amber-400">No page yet</span>;
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs">
      <span className="truncate" title={k.targetPath}>
        {k.targetTitle ?? k.targetPath}
      </span>
      {k.status === "published" && (
        <a href={/^https?:/.test(k.targetPath) ? k.targetPath : `${site}${k.targetPath}`} target="_blank" rel="noreferrer" aria-label="Open on the site" className="shrink-0 text-muted-foreground hover:text-foreground">
          <ExternalLink className="size-3" />
        </a>
      )}
    </span>
  );
}

type QueryStat = Awaited<ReturnType<typeof queryStats>>[number];

function Clusters({ project, list, clusters, rank }: { project: SeoProject; list: KeywordView[]; clusters: string[]; rank: Map<string, QueryStat> }) {
  const site = siteUrl(project);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {clusters.map((c) => {
        const rows = list.filter((k) => k.cluster === c);
        const live = rows.filter((k) => k.status === "published").length;
        return (
          <section key={c} className="min-w-0 rounded-lg border bg-card">
            <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <h2 className="text-sm font-semibold">{c}</h2>
              <span className="text-xs text-muted-foreground">
                {rows.length} keyword{rows.length === 1 ? "" : "s"} · {live} live
              </span>
              <div className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${live} of ${rows.length} live`}>
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${(live / rows.length) * 100}%` }} />
              </div>
            </header>
            <div className="overflow-x-auto">
              <PhoneCards><table className="w-full min-w-[760px] text-sm">
                <tbody className="divide-y">
                  {rows.map((k) => (
                    <tr key={k.id}>
                      <td className="w-[34%] px-3 py-1.5">
                        <div className="font-medium">{k.keyword}</div>
                        <div className="truncate text-xs text-muted-foreground max-md:whitespace-normal" title={k.notes}>
                          P{k.priority} · {k.intent}
                          {k.market !== project.market ? ` · ${marketName(k.market)}` : ""}
                          {k.industry ? ` · ${k.industry}` : ""}
                          {k.volume !== null ? ` · ${k.volume.toLocaleString("en-US")}/mo` : ""}
                          {k.difficulty !== null ? ` · KD ${k.difficulty}` : ""}
                          {k.notes ? ` · ${k.notes}` : ""}
                        </div>
                        {rank.get(k.keyword) && (
                          <div className="text-xs font-medium tabular-nums">
                            Google #{rank.get(k.keyword)!.position.toFixed(1)} · {rank.get(k.keyword)!.clicks} clicks · {rank.get(k.keyword)!.impressions} impressions (28 days)
                          </div>
                        )}
                      </td>
                      <td className="max-w-0 px-2 py-1.5">
                        <Target k={k} site={site} />
                      </td>
                      <td className="w-px px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          <KeywordTrack id={k.id} tracked={isTracked(k)} />
                          <KeywordState id={k.id} status={k.status} plannedFor={k.plannedFor} locked={k.status === "published"} />
                        </div>
                      </td>
                      <td className="w-px py-1.5 pr-2">
                        <KeywordDelete id={k.id} keyword={k.keyword} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></PhoneCards>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Calendar({ path, list, thisWeek, page, params }: { path: string; list: KeywordView[]; thisWeek: string; page: number; params: Params }) {
  // one page answers several keywords: the calendar lists pages, each with its keywords
  const pages = new Map<string, { week: string; title: string; path: string; status: string; keywords: string[] }>();
  for (const k of list.filter((x) => x.plannedFor)) {
    const key = k.targetPath || `kw:${k.keyword}`;
    const cur = pages.get(key);
    if (cur) {
      cur.keywords.push(k.keyword);
      if (monday(k.plannedFor!) < cur.week) cur.week = monday(k.plannedFor!);
    } else pages.set(key, { week: monday(k.plannedFor!), title: k.targetTitle ?? (k.targetPath || k.keyword), path: k.targetPath, status: k.status, keywords: [k.keyword] });
  }
  // this week and the ones ahead first, then the past, newest first
  const all = [...new Set([...pages.values()].map((p) => p.week))].sort();
  const weeks = [...all.filter((w) => w >= thisWeek), ...all.filter((w) => w < thisWeek).reverse()];
  const unscheduled = list.filter((k) => !k.plannedFor && k.status !== "published").length;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {pageOf(weeks, page, WEEKS_PER_PAGE).map((w) => (
        <section key={w} className="rounded-lg border bg-card">
          <h2 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
            Week of {dayLabel(w)}
            {w === thisWeek && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">This week</span>}
            {w < thisWeek && [...pages.values()].some((p) => p.week === w && p.status !== "published") && <span className="text-xs font-normal text-amber-700 dark:text-amber-400">Behind</span>}
          </h2>
          <ul className="divide-y text-sm">
            {[...pages.values()]
              .filter((p) => p.week === w)
              .map((p) => (
                <li key={`${p.path}|${p.title}`} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", STATUS_TONE[p.status])}>{p.status}</span>
                  <span className="font-medium">{p.title}</span>
                  <span className="w-full min-w-0 truncate text-xs text-muted-foreground sm:w-auto sm:flex-1">{p.keywords.join(" · ")}</span>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {weeks.length === 0 && <p className="text-sm text-muted-foreground">Nothing has a date yet. Set one in Plan.</p>}
      <Pager path={path} params={params} page={page} total={weeks.length} pageSize={WEEKS_PER_PAGE} showSingle={weeks.length > 0} />
      {unscheduled > 0 && <p className="text-xs text-muted-foreground">{unscheduled} keywords have no date yet (set one in Plan).</p>}
    </div>
  );
}

