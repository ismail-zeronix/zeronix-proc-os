import Link from "next/link";
import { TrendPanel } from "@/components/charts/trend-panel";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { cn } from "@/lib/utils";
import { bingConnected } from "@/lib/website/bing";
import { getDfs } from "@/lib/website/dataforseo";
import { cleanKeyword, marketName, marketOf } from "@/lib/website/dataforseo-core";
import { googleReady, queryStats } from "@/lib/website/gsc";
import { plannedIn, recentLookups, savedLookup } from "@/lib/website/seo-lookup";
import { ease, isQuestion, type KeywordLookup } from "@/lib/website/seo-lookup-core";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { KeywordTable } from "../../_ui/keyword-table";
import { chip, dayLabel, monthLabel, NeedsDfs, ProjectTitle, Stat, Tag, ViewChips, type Params } from "../../_ui/parts";
import { ExportList, LookupAgain, LookupForm, PlanOne } from "../../_ui/research-controls";

export const metadata = { title: "Keyword research" };

const n = (v: number | null | undefined) => v?.toLocaleString("en-US") ?? "—";
const VIEWS = ["matching", "related", "questions", "bing"] as const;
const INTENT: Record<string, { label: string; hint: string }> = {
  informational: { label: "Learning", hint: "a guide fits best" },
  commercial: { label: "Comparing", hint: "a category or comparison page fits" },
  transactional: { label: "Buying", hint: "a product or category page fits" },
  navigational: { label: "A known site", hint: "they look for one brand or website" },
};
/** The parts of a results page worth knowing, in plain words. */
const FEATURE: Record<string, string> = {
  ai_overview: "AI Overview",
  paid: "ads",
  shopping: "shopping",
  popular_products: "products",
  local_pack: "map",
  map: "map",
  images: "pictures",
  video: "videos",
  top_stories: "news",
  featured_snippet: "answer box",
  knowledge_graph: "info box",
};

/** Any word or phrase: how many search it, how hard page one is, what else people type, and who holds page one now. */
export default async function ResearchPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const keyword = cleanKeyword(one("k")) ?? "";
  const market = marketOf(one("m") || project.market).code;
  const view = VIEWS.find((v) => v === one("view")) ?? "matching";
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "research");
  const [dfs, bingOn, saved, bing, recent] = await Promise.all([getDfs(), bingConnected(), keyword ? savedLookup("keyword", keyword, market) : null, keyword ? savedLookup("bing", keyword, market) : null, recentLookups("keyword")]);
  if (!dfs?.login && !recent.length && !bingOn) return <NeedsDfs admin={admin}>Then you can type any keyword and see its searches, how hard it is, related searches and who is on page one.</NeedsDfs>;

  const [planned, google] = saved || bing ? await Promise.all([plannedIn(project, market), googleReady(project).then((on) => (on ? queryStats(project) : null))]) : [new Set<string>(), null];
  const ours = google ? new Map(google.map((r) => [r.query.toLowerCase(), r.position])) : null;
  const d = saved?.data;
  const all = d ? [...d.matching, ...d.related] : [];
  const questions = all.filter((r) => isQuestion(r.keyword));
  const q = one("q").toLowerCase();
  const bingList = (bing ? [...(bing.data.seed ? [bing.data.seed] : []), ...bing.data.matching] : []).filter((r) => !q || r.keyword.includes(q));
  const bingTable = bing && (
    <KeywordTable
      site={project.domain}
      market={market}
      lookup={bing.id}
      rows={bingList}
      planned={planned}
      ours={ours}
      path={path}
      title={`Searches on Bing like “${keyword}”`}
      hint={`Free, read ${dayLabel(bing.at)}. The numbers are Bing's, which are far below Google's: use them to compare the searches with each other. Added to the plan, they get Google's numbers with Get volumes.`}
      empty={q ? "No searches match." : "Bing has no related searches for this in that country."}
      page={page}
      params={sp}
    />
  );
  const list = (view === "related" ? (d?.related ?? []) : view === "questions" ? questions : (d?.matching ?? [])).filter((r) => !q || r.keyword.includes(q));
  const seed = d?.seed ?? null;
  const features = [...new Set((d?.features ?? []).flatMap((f) => (FEATURE[f] ? [FEATURE[f]] : [])))];
  const us = ours?.get(keyword);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Keyword research" />} meta={saved ? `Looked up ${dayLabel(saved.at)}` : undefined}>
        {(view === "bing" ? bing : saved) && <ExportList url={`/api/seo/export?lookup=${(view === "bing" ? bing : saved)!.id}&view=${view === "bing" ? "matching" : view}`} label={`${keyword} ${view}`} />}
        {saved && !saved.fresh && admin && <LookupAgain kind="keyword" target={keyword} market={market} label="Look up again" />}
      </PageToolbar>
      <section className="grid gap-2.5 rounded-lg border bg-card p-3">
        <LookupForm kind="keyword" value={keyword} market={market} admin={admin} bing={bingOn} />
        {recent.length > 0 && (
          <nav className="flex flex-wrap items-center gap-1" aria-label="Recent">
            <span className="w-20 shrink-0 text-xs text-muted-foreground max-sm:w-full">Recent</span>
            {recent.map((r) => (
              <Link key={`${r.target}|${r.market}`} href={seoPath(project.domain, "research", { k: r.target, m: r.market })} className={chip(r.target === keyword && r.market === market)}>
                {r.target}
                {r.market !== project.market && <span className="ml-1 opacity-70">{r.market}</span>}
              </Link>
            ))}
          </nav>
        )}
      </section>
      {!keyword ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Type what a buyer would search, such as “laptop supplier dubai”: you see how many search it, how hard page one is, what else they type, and who is on page one now.</p>
      ) : !saved || !d ? (
        <>
          <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm">
            <p className="min-w-0 flex-1 text-muted-foreground">
              “{keyword}” has not been researched in {marketName(market)} yet.
            </p>
            {admin && dfs?.login && <LookupAgain kind="keyword" target={keyword} market={market} label="Research it" primary />}
          </section>
          {bingTable}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{keyword}</h2>
            <span className="text-sm text-muted-foreground">in {marketName(market)}</span>
            {us && <Tag tone="info">We are at #{Math.round(us)}</Tag>}
            {planned.has(keyword) ? <Tag tone="good">In the plan</Tag> : seed && <PlanOne lookup={saved.id} keyword={keyword} />}
          </div>
          {!seed && <p className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">Too few people search exactly this in {marketName(market)} for Google to give numbers. The searches around it are below.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Stat label="Searches a month" value={n(seed?.volume)} hint={`in ${marketName(market)}`} />
            <Stat label="Difficulty" value={seed?.difficulty ?? "—"} hint={seed?.difficulty != null ? `${ease(seed.difficulty)}, of 100` : marketOf(market).labs ? undefined : "not measured in this country"} />
            <Stat label="Sites linking to page one" value={n(seed?.linksNeeded)} hint="average per page: what you are up against" />
            <Stat label="Price per click" value={seed?.cpcUsd != null ? `$${seed.cpcUsd.toFixed(2)}` : "—"} hint="what advertisers pay" />
            <Stat label="Ads competition" value={seed?.competition ?? "—"} hint={seed?.competition != null ? "of 100" : undefined} />
            <Stat label="They want" value={INTENT[seed?.intent ?? ""]?.label ?? "—"} hint={INTENT[seed?.intent ?? ""]?.hint} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 min-[1200px]:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <ViewChips
                  path={path}
                  current={view}
                  keep={{ k: keyword, m: market }}
                  views={[
                    { key: "matching", label: "With these words", count: d.matching.length, title: "Longer searches that contain it" },
                    { key: "related", label: "Related", count: d.related.length, title: "What people search next" },
                    { key: "questions", label: "Questions", count: questions.length, title: "How, what, which, versus… good subjects for guides" },
                    ...(bing ? [{ key: "bing", label: "On Bing", count: bing.data.matching.length + (bing.data.seed ? 1 : 0), title: "What people search on Bing, free" }] : []),
                  ]}
                />
                <span className="ml-auto max-sm:ml-0 max-sm:w-full">
                  <ListSearch placeholder="Filter" className="w-full sm:w-44" />
                </span>
              </div>
              {view === "bing" && bingTable ? (
                bingTable
              ) : (
                <KeywordTable
                  site={project.domain}
                  market={market}
                  lookup={saved.id}
                  rows={list}
                  planned={planned}
                  ours={ours}
                  path={path}
                  title={view === "matching" ? "Searches with these words" : view === "related" ? "Related searches" : "Questions"}
                  hint="Most searched first. Tick the good ones and add them to the plan; a click on a search researches that one."
                  empty={q ? "No searches match." : "Nothing found."}
                  page={page}
                  params={sp}
                />
              )}
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
              <PageOne d={d} features={features} project={project} market={market} />
              {seed && seed.trend.length > 2 && <TrendPanel title="Searches each month" hint={marketName(market)} points={seed.trend.map((t) => ({ label: monthLabel(t.month), searches: t.volume }))} series={[{ key: "searches", label: "Searches", color: "var(--series-1)" }]} />}
              {d.asked.length > 0 && (
                <section className="min-w-0 rounded-lg border bg-card">
                  <header className="border-b px-3 py-2">
                    <h2 className="text-sm font-semibold">People also ask</h2>
                    <p className="text-xs text-muted-foreground">Answer these on the page, word for word.</p>
                  </header>
                  <ul className="divide-y text-sm">
                    {d.asked.map((a) => (
                      <li key={a.question} className="px-3 py-1.5">
                        {a.question}
                        {a.url && (
                          <a href={a.url} target="_blank" rel="noreferrer nofollow" className="block truncate text-xs text-muted-foreground hover:underline">
                            {a.domain}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Google's first page on the day of the lookup; each site opens its own lookup. */
function PageOne({ d, features, project, market }: { d: KeywordLookup; features: string[]; project: Awaited<ReturnType<typeof openProject>>["project"]; market: string }) {
  return (
    <section className="min-w-0 rounded-lg border bg-card">
      <header className="border-b px-3 py-2">
        <h2 className="text-sm font-semibold">Page one now</h2>
        <p className="text-xs text-muted-foreground">{features.length ? `The page also shows ${features.join(", ")}.` : "Who you would have to pass."}</p>
      </header>
      {d.results.length ? (
        <ol className="divide-y text-sm">
          {d.results.map((r) => {
            const us = r.domain === project.domain;
            return (
              <li key={r.position} className={cn("flex min-w-0 items-start gap-2.5 px-3 py-1.5", us && "bg-emerald-50 dark:bg-emerald-950/40")}>
                <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">{r.position}</span>
                <span className="min-w-0 flex-1">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer nofollow" className="block truncate hover:underline" title={r.title}>
                      {r.title || r.url}
                    </a>
                  ) : (
                    <span className="block truncate">{r.title || r.domain}</span>
                  )}
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {r.domain ? (
                      <Link href={seoPath(project.domain, "lookup", { d: r.domain, m: marketOf(market).labs ? market : "" })} className="truncate hover:underline" title={`Look up ${r.domain}`}>
                        {r.domain}
                      </Link>
                    ) : (
                      "Google hid the address"
                    )}
                    {us ? <Tag tone="good">Us</Tag> : project.competitors.includes(r.domain) ? <Tag tone="warn">Competitor</Tag> : null}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="px-3 py-3 text-sm text-muted-foreground">Google&apos;s results could not be read this time. Add the keyword to the plan to see who ranks in the weekly check.</p>
      )}
    </section>
  );
}
