import { ChevronRight, CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { ListSearch } from "@/components/list-search";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { pageTitles } from "@/lib/website/analytics";
import { getDfs } from "@/lib/website/dataforseo";
import { monthOf, spentIn } from "@/lib/website/dataforseo-core";
import { aiOverview } from "@/lib/website/dataforseo-tools";
import { getGsc, pageStats, queryPages, queryStats, searchOverview } from "@/lib/website/gsc";
import { indexOverview } from "@/lib/website/index-check";
import type { KeywordView } from "@/lib/website/keywords";
import { auditOverview, emptyCategories } from "@/lib/website/seo-audit";
import { competingPages, CRAWL_ISSUES, findings, hasError, issueCounts, looksAutomated, type Severity } from "@/lib/website/seo-audit-core";
import { dubaiDay } from "@/lib/website/traffic";
import { AddSearch, CrawlButton, ProfileCheck, SpeedButton } from "./seo-controls";
import { chip, dayLabel, ListCard, NeedsSetup, pageOf, Stat, ViewChips, type Params } from "./seo-parts";

/**
 * Website › SEO tabs built on real Google numbers and the site check: Overview (where we stand and what to do next),
 * Searches (what people typed, which pages Google shows, which pages are in Google), Opportunities and Site check.
 */

const SEVERITY: Record<Severity, { icon: typeof Info; tone: string; label: string }> = {
  error: { icon: CircleAlert, tone: "text-red-600 dark:text-red-400", label: "Fix first" },
  warning: { icon: TriangleAlert, tone: "text-amber-600 dark:text-amber-400", label: "Improve" },
  notice: { icon: Info, tone: "text-sky-600 dark:text-sky-400", label: "Note" },
};

const n = (v: number) => v.toLocaleString("en-US");
const daysAgo = (d: number) => dubaiDay(new Date(Date.now() - d * 86400_000));
const isNear = (q: { position: number; impressions: number }) => q.position >= 8 && q.position <= 30 && q.impressions >= 10;

function SitePath({ path, title }: { path: string; title?: string }) {
  return (
    <a href={`${process.env.SITE_PUBLIC_URL ?? ""}${path}`} target="_blank" rel="noreferrer" className="block truncate hover:underline" title={path}>
      {title ?? path}
    </a>
  );
}

const NeedsGsc = () => (
  <NeedsSetup title="Needs Google Search Console">
    Connect it in Website › Settings. Then this shows the searches Google really shows us for, with positions and clicks, and which pages are in Google.
  </NeedsSetup>
);

// ---------- Overview ----------

export async function OverviewTab() {
  const [dfs, gsc, audit, empty, index, ai, queries, pairs, now, before] = await Promise.all([
    getDfs(),
    getGsc(),
    auditOverview(),
    emptyCategories(),
    indexOverview(),
    aiOverview(),
    queryStats(),
    queryPages(),
    searchOverview(daysAgo(28), daysAgo(0)),
    searchOverview(daysAgo(56), daysAgo(29)),
  ]);
  const impressions = queries.reduce((s, q) => s + q.impressions, 0);
  const asked = index.rows.filter((r) => r.indexed !== null);
  const inGoogle = asked.filter((r) => r.indexed).length;
  const answers = ai.byEngine.reduce((s, e) => s + e.answers, 0);
  const named = ai.byEngine.reduce((s, e) => s + e.mentioned, 0);
  const list = findings({
    connected: Boolean(dfs?.login),
    budgetUsd: dfs?.budgetUsd ?? 0,
    lastError: dfs?.lastError ?? "",
    aiAnswers: answers,
    aiFailed: ai.failed,
    aiNamed: named,
    gsc: Boolean(gsc?.credentials),
    impressions,
    automated: queries.filter(looksAutomated).reduce((s, q) => s + q.impressions, 0),
    nearPageOne: queries.filter(isNear).length,
    competing: competingPages(pairs).length,
    indexChecked: asked.length,
    notIndexed: asked.length - inGoogle,
    emptyCategories: empty,
    crawlErrors: audit.crawl ? audit.crawl.pages.filter(hasError).length : null,
    linkingSites: audit.links?.result.sites ?? null,
    slowPages: audit.speed.filter((s) => (s.result.lcp ?? 0) > 2.5).length,
    profileTodo: audit.profile?.result.todo ?? [],
  });
  const was = (v: number) => `${n(v)} the 28 days before`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Clicks from Google, 28 days" value={n(now.totals.clicks)} hint={was(before.totals.clicks)} />
        <Stat label="Times shown in Google" value={n(now.totals.impressions)} hint={was(before.totals.impressions)} />
        <Stat label="Searches on page one" value={n(queries.filter((q) => q.position <= 10).length)} hint={`of ${n(queries.length)} we show up for`} />
        <Stat label="Pages in Google" value={asked.length ? n(inGoogle) : "—"} hint={asked.length ? `${n(asked.length)} of ${n(index.rows.length)} asked` : `${n(index.rows.length)} in the sitemap, not asked yet`} />
        <Stat label="Site check score" value={audit.crawl?.score ?? "—"} hint={audit.crawl ? `${n(audit.crawl.pages.length)} pages, ${dayLabel(audit.crawl.at)}` : "not crawled yet"} />
        <Stat label="Sites linking to us" value={audit.links ? n(audit.links.result.sites) : "—"} hint={audit.links ? (audit.links.before ? `${n(audit.links.before.sites)} last time` : dayLabel(audit.links.at)) : "not checked yet"} />
      </div>
      <section className="min-w-0 rounded-lg border bg-card">
        <header className="border-b px-3 py-2">
          <h2 className="text-sm font-semibold">What to do next</h2>
          <p className="text-xs text-muted-foreground">
            Worked out from Search Console, the catalogue and the last checks, most serious first.
            {dfs?.login ? ` DataForSEO: $${spentIn(dfs, monthOf(dubaiDay())).toFixed(2)} of $${dfs.budgetUsd} used this month.` : ""}
          </p>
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
  );
}

// ---------- Searches ----------

export async function SearchesTab({ view, q, page, params }: { view: string; q: string; page: number; params: Params }) {
  const gsc = await getGsc();
  if (!gsc?.credentials) return <NeedsGsc />;
  const v = view === "pages" || view === "index" ? view : "searches";
  const has = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ViewChips
          tab="searches"
          current={v}
          views={[
            { key: "searches", label: "Searches" },
            { key: "pages", label: "Pages" },
            { key: "index", label: "In Google?" },
          ]}
        />
        <div className="ml-auto">
          <ListSearch placeholder={v === "searches" ? "Find a search" : "Find a page"} />
        </div>
      </div>
      {v === "searches" ? <SearchRows has={has} page={page} params={params} /> : v === "pages" ? <PageRows has={has} page={page} params={params} /> : <IndexRows has={has} page={page} params={params} />}
    </div>
  );
}

type RowsProps = { has: (s: string) => boolean; page: number; params: Params };
const th = "px-2 py-1.5 font-medium";
const tdNum = "w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums";

async function SearchRows({ has, page, params }: RowsProps) {
  const rows = (await queryStats()).filter((r) => has(r.query)).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.query.localeCompare(b.query));
  return (
    <ListCard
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
                    <SitePath path={r.page} />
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

async function PageRows({ has, page, params }: RowsProps) {
  const all = await pageStats();
  const titles = await pageTitles(all.map((p) => p.page));
  const rows = all.filter((r) => has(r.page) || has(titles.get(r.page) ?? "")).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.page.localeCompare(b.page));
  return (
    <ListCard title="Pages Google shows" hint="Last 28 days, clicked ones first." empty="No pages found." total={rows.length} page={page} params={params}>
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
                    <SitePath path={r.page} title={titles.get(r.page)} />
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

async function IndexRows({ has, page, params }: RowsProps) {
  const { rows: all, error } = await indexOverview();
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
                <SitePath path={r.path} />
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

// ---------- Opportunities ----------

/** What Search Console says to do next: searches just off page one, pages seen but not clicked, searches nobody planned for, and our own pages competing. */
export async function OpportunitiesTab({ view, page, params, plan }: { view: string; page: number; params: Params; plan: KeywordView[] }) {
  const gsc = await getGsc();
  if (!gsc?.credentials) return <NeedsGsc />;
  const [queries, stats, pairs] = await Promise.all([queryStats(), pageStats(), queryPages()]);
  const planned = new Set(plan.map((k) => k.keyword.toLowerCase()));
  const seen = <T extends { impressions: number }>(a: T, b: T) => b.impressions - a.impressions;
  const close = queries.filter(isNear).sort((a, b) => Number(looksAutomated(a)) - Number(looksAutomated(b)) || seen(a, b));
  const unclicked = stats.filter((p) => p.impressions >= 100 && p.clicks / p.impressions < 0.015).sort(seen);
  const fresh = queries.filter((q) => q.impressions >= 5 && !planned.has(q.query.toLowerCase())).sort((a, b) => Number(looksAutomated(a)) - Number(looksAutomated(b)) || seen(a, b));
  const competing = competingPages(pairs);
  const v = ["clicks", "fresh", "competing"].includes(view) ? view : "close";
  const titles = v === "clicks" ? await pageTitles(unclicked.map((p) => p.page)) : new Map<string, string>();
  const row = "flex items-center gap-3 px-3 py-1.5";
  const auto = <span className="ml-1.5 rounded border px-1 text-[10px] font-normal text-muted-foreground">Automated?</span>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ViewChips
        tab="opportunities"
        current={v}
        views={[
          { key: "close", label: "Almost on page one", count: close.length },
          { key: "clicks", label: "Seen but not clicked", count: unclicked.length },
          { key: "fresh", label: "Not in the plan", count: fresh.length },
          { key: "competing", label: "Our pages compete", count: competing.length },
        ]}
      />
      {v === "close" && (
        <ListCard title="Almost on page one" hint="Positions 8-30 in the last 28 days, likely people first: improve or expand the page, and link to it from others." empty="Nothing between positions 8 and 30 yet." total={close.length} page={page} params={params}>
          <ul className="divide-y text-sm">
            {pageOf(close, page).map((q) => (
              <li key={q.query} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{q.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {q.query}
                    {looksAutomated(q) && auto}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <SitePath path={q.page} />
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
          title="Seen but not clicked"
          hint="Shown 100+ times with under 1.5% clicks. Past position 10 the page has to rank higher first; on page one, a better title and description help."
          empty="No page needs a better title yet."
          total={unclicked.length}
          page={page}
          params={params}
        >
          <ul className="divide-y text-sm">
            {pageOf(unclicked, page).map((p) => (
              <li key={p.page} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{p.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1 font-medium">
                  <SitePath path={p.page} title={titles.get(p.page)} />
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
        <ListCard title="Searches not in the plan" hint="Google already shows us for these (5+ times). Add puts one in the plan, aimed at the page Google shows." empty="Every search we show up for is in the plan." total={fresh.length} page={page} params={params}>
          <ul className="divide-y text-sm">
            {pageOf(fresh, page).map((q) => (
              <li key={q.query} className={row}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">#{q.position.toFixed(0)}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">
                    {q.query}
                    {looksAutomated(q) && auto}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <SitePath path={q.page} />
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
          title="Our own pages compete"
          hint="Google shows several of our pages for the same search and cannot decide. Choose the best one, link the others to it with the search as the link text, and drop the overlap from their titles."
          empty="No search has two of our pages competing."
          total={competing.length}
          page={page}
          params={params}
          pageSize={25}
        >
          <ul className="divide-y text-sm">
            {pageOf(competing, page, 25).map((c) => (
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
                      <SitePath path={p.page} />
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

// ---------- Site check ----------

const good = (v: number | null, ok: number, bad: number, lower = true) => (v === null ? "" : (lower ? v <= ok : v >= ok) ? "text-emerald-700 dark:text-emerald-400" : (lower ? v <= bad : v >= bad) ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400");

export async function CheckTab({ admin, view, issue, page, params }: { admin: boolean; view: string; issue: string; page: number; params: Params }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsSetup title="Needs DataForSEO">Connect it in Website › Settings (API login and a monthly budget). Then Crawl the site reads every page and lists broken links, copied titles, missing descriptions and slow pages.</NeedsSetup>;
  const a = await auditOverview();
  const v = view === "speed" || view === "profile" ? view : "pages";
  const pages = a.crawl?.pages ?? [];
  const counts = issueCounts(pages);
  const open = CRAWL_ISSUES[issue] ? issue : "";
  const rows = pages.filter((p) => (open ? p.issues.includes(open) : p.issues.length > 0));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ViewChips
          tab="check"
          current={v}
          views={[
            { key: "pages", label: "Pages" },
            { key: "speed", label: "Phone speed" },
            { key: "profile", label: "Google Business Profile" },
          ]}
        />
        <span className="text-xs text-muted-foreground">
          {a.crawling !== null ? `Crawling now: ${a.crawling} pages read` : v === "speed" && a.speedRunning ? `${a.speedRunning} tests running` : "Crawl and speed also run once a month"}
        </span>
        {admin && <div className="ml-auto">{v === "pages" ? <CrawlButton busy={a.crawling !== null} /> : v === "speed" ? <SpeedButton busy={a.speedRunning > 0} /> : <ProfileCheck name={a.profile?.name ?? "Zeronix Tech Dubai"} />}</div>}
      </div>
      {a.failed && <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">The last {a.failed.kind === "speed" ? "speed test" : "crawl"} failed: {a.failed.error}</p>}
      {v === "pages" && (
        <>
          {counts.length > 0 && (
            <nav className="flex flex-wrap gap-1" aria-label="Problem">
              <Link href="/website/seo?tab=check" className={chip(!open)}>
                All problems
              </Link>
              {counts.map((c) => (
                <Link key={c.key} href={`/website/seo?tab=check&issue=${c.key}`} className={chip(open === c.key)} title={c.fix}>
                  {c.label} <span className="tabular-nums opacity-70">{c.count}</span>
                </Link>
              ))}
            </nav>
          )}
          <ListCard
            title={open ? CRAWL_ISSUES[open].label : "Pages with problems"}
            hint={a.crawl ? (open ? CRAWL_ISSUES[open].fix : `${n(pages.length)} pages read on ${dayLabel(a.crawl.at)}${a.crawl.score === null ? "" : `, score ${a.crawl.score} of 100`}. Worst first.`) : "Reads every page like Google does."}
            empty={a.crawl ? "No problems found." : admin ? "Not crawled yet. Press Crawl the site." : "Not crawled yet."}
            total={rows.length}
            page={page}
            params={params}
          >
            <ul className="divide-y text-sm">
              {pageOf(rows, page).map((p) => (
                <li key={p.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                  <span className="grid min-w-0 flex-1 basis-60">
                    <span className="font-medium">
                      <SitePath path={p.path} title={p.title || p.path} />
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
        <ListCard title="Speed on a phone" hint="Google's Lighthouse test on a slow phone connection, for the pages Google shows most. Main content within 2.5 s and a score of 90+ are good." empty={admin ? "Not tested yet. Press Test speed." : "Not tested yet."} total={a.speed.length} page={page} params={params}>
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
                        <SitePath path={path} />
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
