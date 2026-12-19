import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { getDfs } from "@/lib/website/dataforseo";
import { auditOverview } from "@/lib/website/seo-audit";
import { CRAWL_ISSUES, issueCounts } from "@/lib/website/seo-audit-core";
import { siteUrl } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { CrawlButton, ProfileCheck, SpeedButton } from "../../_ui/controls";
import { chip, dayLabel, ListCard, NeedsDfs, pageOf, SEVERITY, SitePath, ViewChips, ProjectTitle, type Params } from "../../_ui/parts";

export const metadata = { title: "Site check" };

const n = (v: number) => v.toLocaleString("en-US");
const th = "px-2 py-1.5 font-medium";
const tdNum = "w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums";
const good = (v: number | null, ok: number, bad: number, lower = true) => (v === null ? "" : (lower ? v <= ok : v >= ok) ? "text-emerald-700 dark:text-emerald-400" : (lower ? v <= bad : v >= bad) ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400");

/** A crawl of the whole site with its problems, the phone speed of its main pages, and the Google Business Profile. */
export default async function SiteCheckPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const view = one("view");
  const issue = one("issue");
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "site-check");
  const site = siteUrl(project);
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs admin={admin}>Then Crawl the site reads every page and lists broken links, copied titles, missing descriptions and slow pages.</NeedsDfs>;
  const a = await auditOverview(project);
  const v = view === "speed" || view === "profile" ? view : "pages";
  const pages = a.crawl?.pages ?? [];
  const counts = issueCounts(pages);
  const open = CRAWL_ISSUES[issue] ? issue : "";
  const rows = pages.filter((p) => (open ? p.issues.includes(open) : p.issues.length > 0));
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar
        title={<ProjectTitle site={project.domain} page="Site check" />}
        meta={a.crawling !== null ? `Crawling now: ${a.crawling} pages read` : v === "speed" && a.speedRunning ? `${a.speedRunning} tests running` : project.autoChecks ? "Crawl and speed also run once a month" : "Runs when an admin presses the button"}
      >
        {admin && (v === "pages" ? <CrawlButton busy={a.crawling !== null} /> : v === "speed" ? <SpeedButton busy={a.speedRunning > 0} /> : <ProfileCheck name={a.profile?.name ?? (project.store ? "Zeronix Tech Dubai" : project.name)} />)}
      </PageToolbar>
        <ViewChips
          path={path}
          current={v}
          views={[
            { key: "pages", label: "Pages" },
            { key: "speed", label: "Phone speed" },
            { key: "profile", label: "Google Business Profile" },
          ]}
        />
      {a.failed && <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">The last {a.failed.kind === "speed" ? "speed test" : "crawl"} failed: {a.failed.error}</p>}
      {v === "pages" && (
        <>
          {counts.length > 0 && (
            <nav className="flex flex-wrap gap-1" aria-label="Problem">
              <Link href={path} className={chip(!open)}>
                All problems
              </Link>
              {counts.map((c) => (
                <Link key={c.key} href={`${path}?issue=${c.key}`} className={chip(open === c.key)} title={c.fix}>
                  {c.label} <span className="tabular-nums opacity-70">{c.count}</span>
                </Link>
              ))}
            </nav>
          )}
          <ListCard
            path={path}
            title={open ? CRAWL_ISSUES[open].label : "Pages with problems"}
            hint={a.crawl ? (open ? CRAWL_ISSUES[open].fix : `${n(pages.length)} pages read on ${dayLabel(a.crawl.at)}${a.crawl.score === null ? "" : `, score ${a.crawl.score} of 100`}. Worst first.`) : "Reads every page like Google does."}
            empty={a.crawl ? "No problems found." : admin ? "Not crawled yet. Press Crawl the site." : "Not crawled yet."}
            total={rows.length}
            page={page}
            params={sp}
          >
            <ul className="divide-y text-sm">
              {pageOf(rows, page).map((p) => (
                <li key={p.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                  <span className="grid min-w-0 flex-1 basis-60 grid-cols-[minmax(0,1fr)]">
                    <span className="font-medium">
                      <SitePath site={site} path={p.path} title={p.title || p.path} />
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {p.path} · {p.status} · {n(p.words)} words
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {p.issues.map((i) => (
                      <span key={i} title={CRAWL_ISSUES[i]?.fix} className={cn("rounded-full border px-1.5 py-px text-[11px]", SEVERITY[CRAWL_ISSUES[i]?.severity ?? "notice"].tone)}>
                        {CRAWL_ISSUES[i]?.label ?? i}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </ListCard>
        </>
      )}
      {v === "speed" && (
        <ListCard path={path} title="Speed on a phone" hint="Google's Lighthouse test on a slow phone connection, for the pages Google shows most. Main content within 2.5 s and a score of 90+ are good." empty={admin ? "Not tested yet. Press Test speed." : "Not tested yet."} total={a.speed.length} page={page} params={sp}>
          <div className="overflow-x-auto">
            <PhoneCards>
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-1.5 font-medium">Page</th>
                    {["Score", "SEO", "Main content", "Layout jump", "Frozen", "Server answer", "Tested"].map((h) => (
                      <th key={h} className={cn(th, "text-right")}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pageOf(a.speed, page).map(({ path, at, result: r }) => (
                    <tr key={path}>
                      <td className="max-w-0 px-3 py-1.5 font-medium">
                        <SitePath site={site} path={path} />
                      </td>
                      <td className={cn(tdNum, "font-semibold", good(r.performance, 90, 50, false))}>{r.performance ?? "—"}</td>
                      <td className={cn(tdNum, good(r.seo, 90, 50, false))}>{r.seo ?? "—"}</td>
                      <td className={cn(tdNum, good(r.lcp, 2.5, 4))}>{r.lcp === null ? "—" : `${r.lcp.toFixed(1)} s`}</td>
                      <td className={cn(tdNum, good(r.cls, 0.1, 0.25))}>{r.cls ?? "—"}</td>
                      <td className={cn(tdNum, good(r.tbt, 200, 600))}>{r.tbt === null ? "—" : `${n(r.tbt)} ms`}</td>
                      <td className={cn(tdNum, good(r.ttfb, 600, 1500))}>{r.ttfb === null ? "—" : `${n(r.ttfb)} ms`}</td>
                      <td className={cn(tdNum, "text-xs text-muted-foreground")}>{dayLabel(at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </PhoneCards>
          </div>
        </ListCard>
      )}
      {v === "profile" && (
        <section className="min-w-0 rounded-lg border bg-card">
          <header className="border-b px-3 py-2">
            <h2 className="text-sm font-semibold">Google Business Profile</h2>
            <p className="text-xs text-muted-foreground">What Google Maps shows for the business. It decides who appears for &quot;computer shop near me&quot;.{a.profile ? ` Looked up "${a.profile.name}" on ${dayLabel(a.profile.at)}.` : ""}</p>
          </header>
          {a.profile ? (
            <div className="grid gap-3 p-3 text-sm sm:grid-cols-2">
              {a.profile.result.found && (
                <div className="grid content-start gap-0.5">
                  <p className="font-medium">{a.profile.result.name}</p>
                  <p className="text-xs text-muted-foreground">{[a.profile.result.category, a.profile.result.address, a.profile.result.phone, a.profile.result.url].filter(Boolean).join(" · ")}</p>
                  <p className="tabular-nums">
                    {a.profile.result.rating === null ? "No rating yet" : `${a.profile.result.rating.toFixed(1)} of 5`} · {a.profile.result.reviews} reviews · {a.profile.result.claimed ? "claimed" : "not claimed"}
                  </p>
                </div>
              )}
              {a.profile.result.todo.length ? (
                <ul className="grid content-start gap-1">
                  {a.profile.result.todo.map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden /> {t}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <CircleCheck className="size-4 text-emerald-600" aria-hidden /> The profile is complete.
                </p>
              )}
            </div>
          ) : (
            <p className="px-3 py-3 text-sm text-muted-foreground">{admin ? "Not looked up yet. Press Look up and enter the name as it is on Google Maps." : "Not looked up yet."}</p>
          )}
        </section>
      )}
    </div>
  );
}
