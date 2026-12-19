import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { aiVisits, googleAi } from "@/lib/website/ai-search";
import { getDfs } from "@/lib/website/dataforseo";
import { marketName, marketOf } from "@/lib/website/dataforseo-core";
import { AI_ENGINE_NAMES, AI_ENGINES } from "@/lib/website/dataforseo-extra";
import { aiOverview } from "@/lib/website/dataforseo-tools";
import { googleReady } from "@/lib/website/gsc";
import { siteUrl } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { AiVisits, GoogleAi } from "../../_ui/ai-free";
import { dayLabel, ListCard, NeedsDfs, NeedsGsc, pageOf, Stat, ViewChips, ProjectTitle, type Params } from "../../_ui/parts";
import { AiRunButton, AnswerCell, PromptAdd, PromptControls } from "../../_ui/tools-controls";

export const metadata = { title: "AI answers" };

/** Questions per page: each row holds four answers. */
const AI_PER_PAGE = 20;

/**
 * How AI treats this website. Free: how often Google's AI shows it (Search Console), and the visits AI assistants send (the
 * shop's own tracker). With DataForSEO: do ChatGPT, Perplexity, Gemini and Claude name it, and which sites do they rely on?
 */
export default async function AiAnswersPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "ai-answers");
  const brand = project.brandWords[0] ?? project.name;
  const VIEWS = ["google", ...(project.store ? (["visits"] as const) : []), "questions", "sites"] as const;
  const v = VIEWS.find((x) => x === sp.view) ?? "google";
  const [dfs, o, ready, shown, visits] = await Promise.all([getDfs(), aiOverview(project), googleReady(project), googleAi(project), project.store ? aiVisits() : null]);
  const any = o.prompts.length > 0;
  const asking = v === "questions" || v === "sites";
  const card = { site: siteUrl(project), path, page, params: sp };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar
        title={<ProjectTitle site={project.domain} page="AI answers" />}
        meta={!asking ? (v === "google" ? (project.aiSearchAt ? `From Search Console, read ${dayLabel(project.aiSearchAt)} · again every day` : "From Search Console") : "Last 28 days") : `${o.prompts.filter((p) => p.active).length} active questions × 4 engines · ${o.lastDay ? `last asked ${dayLabel(o.lastDay)} (USD ${o.lastRunUsd.toFixed(2)})` : "not asked yet"}${project.autoChecks ? " · asked on the 1st of each month" : ""}`}
      >
        {v === "questions" && (
          <>
            <PromptAdd starter={project.store && !any} market={marketOf(project.market).code} />
            {admin && any && dfs?.login && <AiRunButton />}
          </>
        )}
      </PageToolbar>
      <ViewChips
        path={path}
        current={v}
        views={[
          { key: "google", label: "In Google's AI", count: shown.pages.length || undefined, title: "How often AI Overviews and AI Mode show our pages" },
          ...(visits ? [{ key: "visits", label: "Visits from AI", count: visits.visits || undefined, title: "Visitors ChatGPT, Perplexity and others send" }] : []),
          { key: "questions", label: "Do they name us", count: o.prompts.length || undefined, title: "Questions buyers ask, and whether the assistants name us" },
          { key: "sites", label: "Sites AI relies on", count: o.sources.length || undefined, title: "The sites their answers cite" },
        ]}
      />
      {v === "google" ? (
        ready || shown.daily.length ? <GoogleAi d={shown} read={project.aiSearchAt !== null} {...card} /> : <NeedsGsc domain={project.domain} admin={admin} />
      ) : v === "visits" && visits ? (
        <AiVisits d={visits} {...card} />
      ) : !dfs?.login && !any ? (
        <NeedsDfs admin={admin}>Then this asks ChatGPT, Perplexity, Gemini and Claude the questions buyers ask, and shows whether they name {brand} and which sites they rely on.</NeedsDfs>
      ) : (
        <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {o.byEngine.map((e) => (
            <Stat
              key={e.engine}
              label={AI_ENGINE_NAMES[e.engine]}
              value={
                <>
                  {e.mentioned}
                  <span className="text-sm font-normal text-muted-foreground"> / {e.answers} name us</span>
                </>
              }
              hint={`${e.cited} link to our site`}
            />
          ))}
        </div>
        {v === "questions" ? (
          <ListCard
            path={path}
            title="Questions buyers ask"
            hint={`Click a result to read the answer and the sites it cites. Cited = links to our site; Named = mentions ${brand}; ↓ = named last time, not now.`}
            empty={project.store ? "No questions yet. Add the starter questions (bulk laptops, MikroTik and Ubiquiti, export to Kenya, Nigeria, Ethiopia and Iraq) or your own." : "No questions yet. Add the ones a buyer would ask an AI assistant."}
            total={o.prompts.length}
            page={page}
            params={sp}
            pageSize={AI_PER_PAGE}
          >
            <div className="overflow-x-auto">
              <PhoneCards>
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-3 py-1.5 font-medium">Question</th>
                      {AI_ENGINES.map((e) => (
                        <th key={e} className="px-2 py-1.5 font-medium">
                          {AI_ENGINE_NAMES[e]}
                        </th>
                      ))}
                      <th className="px-2 py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pageOf(o.prompts, page, AI_PER_PAGE).map((p) => (
                      <tr key={p.id} className={cn(!p.active && "opacity-60")}>
                        <td className="px-3 py-1.5">
                          <div>{p.prompt}</div>
                          <div className="text-xs text-muted-foreground">{marketName(p.market)}</div>
                        </td>
                        {AI_ENGINES.map((e) => {
                          const c = p.checks[e];
                          return (
                            <td key={e} className="w-px px-2 py-1.5 whitespace-nowrap">
                              <AnswerCell data={c ? { ...c, engineName: AI_ENGINE_NAMES[e] } : null} ourHost={o.ourHost} />
                            </td>
                          );
                        })}
                        <td className="w-px py-1.5 pr-2">
                          <PromptControls id={p.id} active={p.active} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </PhoneCards>
            </div>
          </ListCard>
        ) : (
          <ListCard path={path} title="Sites AI relies on" hint="How many answers cite each site. Getting listed or mentioned on these helps AI name us." empty="Shows after the first check that works." total={o.sources.length} page={page} params={sp}>
            <ul className="divide-y text-sm">
              {pageOf(o.sources, page).map((s) => (
                <li key={s.domain} className="flex items-center gap-2 px-3 py-1.5">
                  <span className={cn("min-w-0 flex-1 truncate", s.domain.endsWith("(us)") && "font-semibold text-emerald-700 dark:text-emerald-400")}>{s.domain}</span>
                  <span className="text-xs tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          </ListCard>
        )}
        </>
      )}
    </div>
  );
}

