import { CircleAlert } from "lucide-react";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { cn } from "@/lib/utils";
import { getDfs, rankOverview, ranksWaiting } from "@/lib/website/dataforseo";
import { ESTIMATE_USD, isTracked } from "@/lib/website/dataforseo-core";
import { listKeywords } from "@/lib/website/keywords";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { DfsButtons } from "../../_ui/controls";
import { dayLabel, ListCard, MarketChips, NeedsDfs, pageOf, ViewChips, ProjectTitle, type Params } from "../../_ui/parts";

export const metadata = { title: "Rankings" };

/**
 * DataForSEO (website/SEO-STRATEGY.md step 7): where we rank on Google for the tracked keywords, who holds the top ten,
 * and the questions Google shows with those searches. Checked weekly from the standard queue, collected by the worker.
 */
export default async function RankingsPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const market = /^[A-Z]{2}$/.test(one("market")) ? one("market") : "";
  const view = one("view");
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "rankings");
  const dfs = await getDfs();
  if (!dfs?.login)
    return (
      <NeedsDfs admin={admin}>Then this shows the Google position of every tracked keyword each week, which sites hold the top ten, and the questions people also ask.</NeedsDfs>
    );
  const [{ rows, share, lastDay, markets }, waiting, plan] = await Promise.all([rankOverview(project, market || undefined), ranksWaiting(project), listKeywords(project)]);
  const tracked = plan.filter(isTracked).length;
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
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar
        title={<ProjectTitle site={project.domain} page="Rankings" />}
        meta={`${tracked} tracked${lastDay ? ` · last checked ${dayLabel(lastDay)}` : " · not checked yet"}${waiting ? ` · ${waiting} on the way` : ""}${project.autoChecks ? "" : " · weekly check off"}`}
      >
        {admin && <DfsButtons />}
      </PageToolbar>
      {!(dfs.budgetUsd > 0) && (
        // a saved login with no budget skips every weekly check without a word (production, 2026-12-06)
        <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> The monthly budget is $0, so the weekly ranking check does not run. An admin sets it in SEO › Settings › DataForSEO ({tracked} tracked keywords cost about ${(tracked * ESTIMATE_USD.serp).toFixed(2)} a week).
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <ViewChips
          path={path}
          current={v}
          keep={{ market }}
          views={[
            { key: "positions", label: "Our positions", count: rows.length },
            { key: "sites", label: "Who ranks above us", count: share.length },
            { key: "questions", label: "People also ask", count: questions.length },
          ]}
        />
        <MarketChips markets={markets} current={market} path={path} params={{ view: v === "positions" ? "" : v }} />
        <span className="text-xs text-muted-foreground">
          {rows.filter((r) => r.position !== null && r.position <= 10).length} on page one · {rows.filter((r) => r.position !== null).length} of {rows.length} in the top 30
          {ai.length ? ` · AI Overview on ${ai.length}, linking to us on ${ai.filter((r) => r.aiOverview?.cited).length}` : ""}
        </span>
      </div>
      {v === "positions" && (
        <ListCard path={path} title="Our positions" hint="Google's top 30 for each tracked keyword. The eye in Keywords puts a keyword in or out of the weekly check." empty={`No results yet. ${project.autoChecks ? "The check runs once a week" : "The weekly check is off (project settings)"}${admin ? "; or press Check rankings now" : ""}.`} total={rows.length} page={page} params={sp}>
          <ul className="divide-y text-sm">
            {pageOf(rows, page).map((r) => (
              <li key={r.keywordId} className="flex items-center gap-3 px-3 py-1.5">
                <span className="w-12 shrink-0 font-semibold tabular-nums">{r.position === null ? "—" : `#${r.position}`}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {r.keyword}
                    {r.market !== project.market && <span className="ml-1.5 rounded border px-1 text-[10px] font-normal text-muted-foreground">{r.market}</span>}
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
        <ListCard path={path} title="Who ranks above us" hint="How often each site is in the top ten of these searches." empty="Shows after the first check." total={share.length} page={page} params={sp}>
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
        <ListCard path={path} title="People also ask" hint="Questions Google shows with these searches, and the site it quotes. Answer them in a guide or a page's FAQ: 40-60 words, the answer first." empty="Shows after the next check." total={questions.length} page={page} params={sp}>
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

