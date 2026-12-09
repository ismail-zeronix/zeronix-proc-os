import { CircleAlert, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Pager, pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { requireApp } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { getDfs, rankOverview, ranksWaiting } from "@/lib/website/dataforseo";
import { ESTIMATE_USD, isOurs, isTracked, marketName } from "@/lib/website/dataforseo-core";
import { getGsc, queryStats } from "@/lib/website/gsc";
import { listKeywords, type KeywordView } from "@/lib/website/keywords";
import { dubaiDay } from "@/lib/website/traffic";
import { AddGapIdea, DfsButtons, GapButton, KeywordDelete, KeywordImport, KeywordState, KeywordTrack } from "./seo-controls";
import { CheckTab, OpportunitiesTab, OverviewTab, SearchesTab } from "./seo-google-tabs";
import { dayLabel, ListCard, NeedsSetup, pageOf, ViewChips, type Params } from "./seo-parts";
import { AiTab, IdeasTab, LinksTab, MarketChips } from "./seo-tools-tabs";

export const metadata = { title: "SEO · Zeronix Website" };

/** Clusters are shown whole (a cluster's keywords never split across pages), a few clusters per page. */
const CLUSTERS_PER_PAGE = 8;

/** The calendar shows whole weeks, a few per page. */
const WEEKS_PER_PAGE = 6;

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "searches", label: "Searches" },
  { key: "opportunities", label: "Opportunities" },
  { key: "rankings", label: "Rankings" },
  { key: "competitors", label: "Competitors" },
  { key: "check", label: "Site check" },
  { key: "clusters", label: "Clusters" },
  { key: "calendar", label: "Calendar" },
  { key: "ideas", label: "Keyword ideas" },
  { key: "links", label: "Links" },
  { key: "ai", label: "AI answers" },
] as const;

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

/** The SEO plan: what to rank for, which page answers it, and when it gets written (website/content/seo-research.md). */
export default async function SeoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireApp("website");
  const sp = await searchParams;
  const want = String(sp.tab ?? "");
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const market = /^[A-Z]{2}$/.test(one("market")) ? one("market") : "";
  const tab = TABS.find((t) => t.key === want)?.key ?? "overview";
  const page = pageParam(sp.page);
  const view = one("view");
  const admin = user.role === "admin";
  const list = await listKeywords();
  // real Google numbers for the last 28 days beside each keyword, once Search Console is connected
  const queries = tab === "clusters" && (await getGsc())?.credentials ? await queryStats() : [];
  const rank = new Map(queries.map((q) => [q.query.toLowerCase(), q]));
  const clusters = [...new Set(list.map((k) => k.cluster))];
  const live = list.filter((k) => k.status === "published").length;
  const noTarget = list.filter((k) => !k.targetPath).length;
  const thisWeek = monday(dubaiDay());
  const dueThisWeek = list.filter((k) => k.plannedFor && monday(k.plannedFor) === thisWeek && k.status !== "published").length;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">SEO</h1>
        <nav className="flex max-w-full gap-1 overflow-x-auto">
          {TABS.map((t) => (
            <Link key={t.key} href={t.key === "overview" ? "/website/seo" : `/website/seo?tab=${t.key}`} className={cn("shrink-0 rounded-md px-2.5 py-1 text-sm whitespace-nowrap", tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
              {t.label}
            </Link>
          ))}
        </nav>
        <span className="ml-auto text-xs text-muted-foreground">
          {list.length} keywords · {clusters.length} clusters · {live} live · {dueThisWeek} due this week{noTarget ? ` · ${noTarget} without a page` : ""}
        </span>
        {(tab === "clusters" || tab === "calendar") && <KeywordImport />}
      </div>

      {tab === "overview" ? (
        <OverviewTab />
      ) : tab === "searches" ? (
        <SearchesTab view={view} q={one("q")} page={page} params={sp} />
      ) : tab === "opportunities" ? (
        <OpportunitiesTab view={view} page={page} params={sp} plan={list} />
      ) : tab === "rankings" ? (
        <Rankings admin={admin} market={market} view={view} page={page} params={sp} tracked={list.filter(isTracked).length} />
      ) : tab === "competitors" ? (
        <Competitors admin={admin} page={page} params={sp} planned={new Set(list.map((k) => k.keyword.toLowerCase()))} />
      ) : tab === "check" ? (
        <CheckTab admin={admin} view={view} issue={one("issue")} page={page} params={sp} />
      ) : tab === "ideas" ? (
        <IdeasTab admin={admin} market={market} status={one("status")} signal={one("signal")} page={page} params={sp} />
      ) : tab === "links" ? (
        <LinksTab admin={admin} status={one("status")} page={page} params={sp} />
      ) : tab === "ai" ? (
        <AiTab admin={admin} view={view} page={page} params={sp} />
      ) : list.length === 0 ? (
        <section className="rounded-lg border bg-card p-6 text-sm">
          <p className="font-medium">No keywords yet.</p>
          <p className="mt-1 text-muted-foreground">
            Import <code className="text-xs">website/content/keywords.csv</code> (the first research) or a Google Keyword Planner export. Each keyword gets a cluster, the page that should rank for it and a date to write it.
          </p>
        </section>
      ) : tab === "clusters" ? (
        <>
          <Clusters list={list} clusters={clusters.slice((page - 1) * CLUSTERS_PER_PAGE, page * CLUSTERS_PER_PAGE)} rank={rank} />
          <Pager path="/website/seo" params={sp} page={page} total={clusters.length} pageSize={CLUSTERS_PER_PAGE} />
        </>
      ) : (
        <Calendar list={list} thisWeek={thisWeek} page={page} params={sp} />
      )}
    </div>
  );
}

function Target({ k }: { k: KeywordView }) {
  if (!k.targetPath) return <span className="text-xs text-amber-700 dark:text-amber-400">No page yet</span>;
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs">
      <span className="truncate" title={k.targetPath}>
        {k.targetTitle ?? k.targetPath}
      </span>
      {k.status === "published" && (
        <a href={`${process.env.SITE_PUBLIC_URL ?? ""}${k.targetPath}`} target="_blank" rel="noreferrer" aria-label="Open on the site" className="shrink-0 text-muted-foreground hover:text-foreground">
          <ExternalLink className="size-3" />
        </a>
      )}
    </span>
  );
}

type QueryStat = Awaited<ReturnType<typeof queryStats>>[number];

function Clusters({ list, clusters, rank }: { list: KeywordView[]; clusters: string[]; rank: Map<string, QueryStat> }) {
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
                        <div className="truncate text-xs text-muted-foreground" title={k.notes}>
                          P{k.priority} · {k.intent}
                          {k.market !== "AE" ? ` · ${marketName(k.market)}` : ""}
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
                        <Target k={k} />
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

function Calendar({ list, thisWeek, page, params }: { list: KeywordView[]; thisWeek: string; page: number; params: Params }) {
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
      {weeks.length === 0 && <p className="text-sm text-muted-foreground">Nothing has a date yet. Set one in Clusters.</p>}
      <Pager path="/website/seo" params={params} page={page} total={weeks.length} pageSize={WEEKS_PER_PAGE} showSingle={weeks.length > 0} />
      {unscheduled > 0 && <p className="text-xs text-muted-foreground">{unscheduled} keywords have no date yet (set one in Clusters).</p>}
    </div>
  );
}

/**
 * DataForSEO (website/SEO-STRATEGY.md step 7): where we rank on Google for the tracked keywords, who holds the top ten,
 * and the questions Google shows with those searches. Checked weekly from the standard queue, collected by the worker.
 */
async function Rankings({ admin, market, view, page, params, tracked }: { admin: boolean; market: string; view: string; page: number; params: Params; tracked: number }) {
  const dfs = await getDfs();
  if (!dfs?.login)
    return (
      <NeedsSetup title="Needs DataForSEO">
        Connect it in Website › Settings (API login, a monthly budget and the competitor domains). Then this shows the Google position of every tracked keyword each week, which sites hold the top ten, and the questions people also ask.
      </NeedsSetup>
    );
  const [{ rows, share, lastDay, markets }, waiting] = await Promise.all([rankOverview(market || undefined), ranksWaiting()]);
  // each question once, with the searches it came up for and the site Google quotes
  const asked = new Map<string, { question: string; domain: string; url: string; keywords: string[] }>();
  for (const r of rows)
    for (const q of r.questions) {
      const cur = asked.get(q.question.toLowerCase());
      if (cur) cur.keywords.push(r.keyword);
      else asked.set(q.question.toLowerCase(), { ...q, keywords: [r.keyword] });
    }
  const questions = [...asked.values()].sort((a, b) => b.keywords.length - a.keywords.length || a.question.localeCompare(b.question));
  const ai = rows.filter((r) => r.aiOverview);
  const v = view === "sites" || view === "questions" ? view : "positions";
  const move = (r: (typeof rows)[number]) => {
    if (r.previous === null || r.position === null) return null;
    const d = r.previous - r.position;
    return d === 0 ? null : <span className={d > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>{d > 0 ? `▲${d}` : `▼${-d}`}</span>;
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {!(dfs.budgetUsd > 0) && (
        // a saved login with no budget skips every weekly check without a word (production, 2026-12-06)
        <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> The monthly budget is $0, so the weekly ranking check does not run. Set a budget in Website › Settings › DataForSEO ({tracked} tracked keywords cost about ${(tracked * ESTIMATE_USD.serp).toFixed(2)} a week).
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <ViewChips
          tab="rankings"
          current={v}
          keep={{ market }}
          views={[
            { key: "positions", label: "Our positions", count: rows.length },
            { key: "sites", label: "Who ranks above us", count: share.length },
            { key: "questions", label: "People also ask", count: questions.length },
          ]}
        />
        <MarketChips markets={markets} current={market} tab="rankings" view={v === "positions" ? "" : v} />
        <span className="text-xs text-muted-foreground">
          {tracked} tracked{lastDay ? ` · last checked ${dayLabel(lastDay)}` : " · not checked yet"}
          {waiting ? ` · ${waiting} on the way` : ""} · {rows.filter((r) => r.position !== null && r.position <= 10).length} on page one · {rows.filter((r) => r.position !== null).length} of {rows.length} in the top 30
          {ai.length ? ` · AI Overview on ${ai.length}, linking to us on ${ai.filter((r) => r.aiOverview?.cited).length}` : ""}
        </span>
        {admin && (
          <div className="ml-auto">
            <DfsButtons />
          </div>
        )}
      </div>
      {v === "positions" && (
        <ListCard title="Our positions" hint="Google's top 30 for each tracked keyword. The eye in Clusters puts a keyword in or out of the weekly check." empty={`No results yet. The check runs once a week${admin ? ", or press Check rankings now" : ""}.`} total={rows.length} page={page} params={params}>
          <ul className="divide-y text-sm">
            {pageOf(rows, page).map((r) => (
              <li key={r.keywordId} className="flex items-center gap-3 px-3 py-1.5">
                <span className="w-12 shrink-0 font-semibold tabular-nums">{r.position === null ? "—" : `#${r.position}`}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {r.keyword}
                    {r.market !== "AE" && <span className="ml-1.5 rounded border px-1 text-[10px] font-normal text-muted-foreground">{r.market}</span>}
                    {r.aiOverview && (
                      <span className={cn("ml-1.5 rounded border px-1 text-[10px] font-normal", r.aiOverview.cited ? "border-emerald-600 text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")} title={r.aiOverview.domains.join(", ")}>
                        {r.aiOverview.cited ? "AI Overview links to us" : "AI Overview"}
                      </span>
                    )}
                    {r.features.includes("local_pack") && <span className="ml-1.5 rounded border px-1 text-[10px] font-normal text-muted-foreground">Map</span>}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {r.url
                      ? r.url.replace(/^https?:\/\/(www\.)?/, "")
                      : `Top: ${
                          r.top
                            .map((t) => t.domain)
                            .filter(Boolean)
                            .slice(0, 3)
                            .join(", ") || "no results"
                        }`}
                  </span>
                </span>
                {r.volume !== null && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.volume.toLocaleString("en-US")}/mo</span>}
                <span className="w-8 shrink-0 text-right text-xs tabular-nums">{move(r)}</span>
              </li>
            ))}
          </ul>
        </ListCard>
      )}
      {v === "sites" && (
        <ListCard title="Who ranks above us" hint="How often each site is in the top ten of these searches." empty="Shows after the first check." total={share.length} page={page} params={params}>
          <ul className="divide-y text-sm">
            {pageOf(share, page).map((s) => (
              <li key={s.domain} className="flex items-center gap-2 px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate">{s.domain}</span>
                <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(s.share * 100)}%` }} />
                </span>
                <span className="w-10 text-right text-xs tabular-nums">{Math.round(s.share * 100)}%</span>
              </li>
            ))}
          </ul>
        </ListCard>
      )}
      {v === "questions" && (
        <ListCard title="People also ask" hint="Questions Google shows with these searches, and the site it quotes. Answer them in a guide or a page's FAQ: 40-60 words, the answer first." empty="Shows after the next check." total={questions.length} page={page} params={params}>
          <ul className="divide-y text-sm">
            {pageOf(questions, page).map((q) => (
              <li key={q.question} className="grid gap-0.5 px-3 py-1.5">
                <span className="font-medium">{q.question}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {q.domain ? (
                    <>
                      Quotes{" "}
                      <a href={q.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {q.domain}
                      </a>{" "}
                      ·{" "}
                    </>
                  ) : null}
                  {q.keywords.join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </ListCard>
      )}
    </div>
  );
}

/** Searches about things we sell where competitors are in Google UAE's top 20 and we are not. */
async function Competitors({ admin, page, params, planned }: { admin: boolean; page: number; params: Params; planned: Set<string> }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsSetup title="Needs DataForSEO">Connect it in Website › Settings with the competitor domains. Then this lists the searches they rank for and we do not.</NeedsSetup>;
  const gap = dfs.gap;
  const rows = (gap?.rows ?? []).filter((r) => isOurs(r.keyword) && !planned.has(r.keyword));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {dfs.competitors.length} competitors: {dfs.competitors.join(", ")}
        </span>
        {admin && <GapButton />}
      </div>
      <ListCard
        title="Competitor gap"
        hint={`Searches about things we sell where a competitor is in Google UAE's top 20 and we are not, most searched first. Phones, consoles and furniture are left out.${gap ? ` Found ${dayLabel(new Date(gap.at))}.` : ""}`}
        empty={gap ? "Nothing left: press Find competitor gap for a fresh list." : admin ? "Press Find competitor gap." : "Not run yet."}
        total={rows.length}
        page={page}
        params={params}
      >
        <div className="overflow-x-auto">
          <PhoneCards>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-1.5 font-medium">Search</th>
                  <th className="px-2 py-1.5 text-right font-medium">Searches/mo</th>
                  <th className="px-2 py-1.5 text-right font-medium" title="How hard page one is, 0-100">
                    Difficulty
                  </th>
                  <th className="px-2 py-1.5 font-medium">Who ranks</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageOf(rows, page).map((r) => (
                  <tr key={r.keyword}>
                    <td className="px-3 py-1.5 font-medium">{r.keyword}</td>
                    <td className="w-px px-2 py-1.5 text-right text-xs whitespace-nowrap tabular-nums">{r.volume?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="w-px px-2 py-1.5 text-right text-xs tabular-nums">{r.difficulty ?? "—"}</td>
                    <td className="max-w-0 px-2 py-1.5 text-xs text-muted-foreground">
                      <span className="block truncate">{r.competitors.map((c) => `${c.domain} #${c.position}`).join(" · ")}</span>
                    </td>
                    <td className="w-px py-1.5 pr-2">{admin && <AddGapIdea keyword={r.keyword} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PhoneCards>
        </div>
      </ListCard>
    </div>
  );
}
