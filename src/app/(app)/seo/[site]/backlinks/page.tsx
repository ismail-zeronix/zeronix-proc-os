import { X } from "lucide-react";
import Link from "next/link";
import { TrendPanel } from "@/components/charts/trend-panel";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { Segmented } from "@/components/segmented";
import { CHANGE_DAYS, LINK_FILTERS, linkReads, linkTotals, type LinkQuery } from "@/lib/website/backlinks";
import { bingConnected } from "@/lib/website/bing";
import { getDfs } from "@/lib/website/dataforseo";
import { listLinkProspects } from "@/lib/website/dataforseo-tools";
import { SPAM_FROM } from "@/lib/website/seo-links-core";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { LinkedPages, LinkingSites, Links, LinkTexts } from "../../_ui/link-lists";
import { dayLabel, monthLabel, NeedsDfs, ProjectTitle, Stat, ViewChips, type Params } from "../../_ui/parts";
import { Prospects } from "../../_ui/prospects";
import { BingLinks, ExportList, ImportLinks, RefreshLinks } from "../../_ui/research-controls";

export const metadata = { title: "Backlinks" };

const n = (v: number) => v.toLocaleString("en-US");
const VIEWS = ["links", "sites", "anchors", "pages", "changes", "contact"] as const;
const FILTERS: Record<(typeof LINK_FILTERS)[number], { label: string; title: string }> = {
  dofollow: { label: "Dofollow", title: "Links that pass strength on" },
  nofollow: { label: "Nofollow", title: "Links marked nofollow, sponsored or written by users" },
  spam: { label: "Likely spam", title: `A spam score of ${SPAM_FROM} or more` },
  broken: { label: "Broken", title: "They go to a page of ours that answers with an error" },
};

/** Every link from other websites to this one: who links, with which words, to which page, and what came or went. */
export default async function BacklinksPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const page = pageParam(sp.page);
  const view = VIEWS.find((v) => v === one("view")) ?? "links";
  const [dfs, bing, totals, read, prospects] = await Promise.all([getDfs(), bingConnected(), linkTotals(project), linkReads(project), listLinkProspects(project, "new", { limit: 1 })]);
  const connected = Boolean(dfs?.login);
  const any = totals.links > 0 || totals.lost > 0;
  const filter = LINK_FILTERS.find((f) => f === one("f"));
  const show = (["new", "lost"] as const).find((s) => s === one("show"));
  const newest = one("sort") === "new";
  // what stays on when one filter changes
  const on = { view: view === "links" ? "" : view, q: one("q"), f: filter ?? "", from: one("from"), to: one("to"), anchor: one("anchor"), sort: newest ? "new" : "", show: show ?? "" };
  const href = (change: Partial<typeof on>) => seoPath(project.domain, "backlinks", { ...on, ...change });
  const query: LinkQuery = { q: on.q, filter, from: on.from, to: on.to, anchor: on.anchor ? on.anchor.trim() : undefined, newest, state: view === "changes" ? (show ?? "changes") : "live" };
  const file = new URLSearchParams(Object.entries({ ...on, site: project.domain, view }).filter(([, v]) => v));
  const picked = [
    on.from && { label: `From ${on.from}`, off: href({ from: "" }) },
    on.to && { label: `To ${on.to}`, off: href({ to: "" }) },
    on.anchor && { label: on.anchor.trim() ? `Text “${on.anchor}”` : "Without text", off: href({ anchor: "" }) },
  ].filter((x): x is { label: string; off: string } => Boolean(x));
  const list = { project, query, page, params: sp };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Backlinks" />} meta={read ? `Read ${dayLabel(read.at)}${project.autoChecks ? " · again every week" : ""}` : any ? "From a file" : "Not read yet"}>
        {any && view !== "contact" && <ExportList url={`/api/seo/export?${file}`} label={`${project.domain} ${view}`} />}
        <ImportLinks />
        {bing && <BingLinks />}
        {admin && connected && <RefreshLinks />}
      </PageToolbar>
      {bing && project.bingError && <p className="rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Bing: {project.bingError}</p>}
      {(any || read) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label="Links to us" value={n(any ? totals.links : (read?.result.backlinks ?? 0))} hint={any && read && read.result.backlinks > totals.links ? `of ${n(read.result.backlinks)} counted` : any ? `to ${n(totals.pages)} of our pages` : undefined} />
          <Stat label="Linking sites" value={n(any ? totals.sites : (read?.result.sites ?? 0))} hint={any ? `${n(totals.dofollowSites)} with a dofollow link` : undefined} />
          <Stat label="Dofollow links" value={totals.links ? `${Math.round((totals.dofollow / totals.links) * 100)}%` : "—"} hint={totals.links ? `${n(totals.dofollow)} links` : undefined} />
          <Stat label="Strength of our site" value={read ? read.result.rank : "—"} hint="0 to 100" />
          <Stat label={`New and lost, ${CHANGE_DAYS} days`} value={any ? `+${n(totals.fresh)} / −${n(totals.lost)}` : "—"} hint={any ? "links" : undefined} />
          <Stat label="Links to a broken page" value={n(any ? totals.broken : (read?.result.broken ?? 0))} hint={totals.broken ? "bring it back or redirect it" : undefined} />
        </div>
      )}
      <ViewChips
        path={seoPath(project.domain, "backlinks")}
        current={view}
        views={[
          { key: "links", label: "Links", count: totals.links || undefined, title: "Every link, one by one" },
          { key: "sites", label: "Linking sites", count: totals.sites || undefined, title: "The websites that link to us" },
          { key: "anchors", label: "Link texts", count: totals.anchors || undefined, title: "The words they link with" },
          { key: "pages", label: "Our linked pages", count: totals.pages || undefined, title: "Which of our pages get links" },
          { key: "changes", label: "New and lost", count: totals.fresh + totals.lost || undefined, title: `Links that came or went in the last ${CHANGE_DAYS} days` },
          { key: "contact", label: "To contact", count: prospects.counts.new || undefined, title: "Sites that link to competitors and not to us" },
        ]}
      />
      {view === "contact" ? (
        connected || prospects.total ? (
          <Prospects project={project} admin={admin} status={one("status")} page={page} params={sp} />
        ) : (
          <NeedsDfs admin={admin}>Then this finds the directories, trade portals and blogs that link to the competitors but not to {project.domain}.</NeedsDfs>
        )
      ) : !any ? (
        <section className="rounded-lg border bg-card p-6 text-sm">
          <p className="font-medium">No links saved for {project.domain} yet</p>
          <ul className="mt-2 grid max-w-3xl list-disc gap-1 pl-5 text-muted-foreground">
            <li>{connected ? (admin ? "Press Read links: every link DataForSEO knows, about USD 0.15." : "An admin reads them from DataForSEO with one button.") : "DataForSEO is not connected yet, so they cannot be read from there."}</li>
            <li>Or import a file. Ahrefs: Site Explorer › Backlinks › Export. Search Console: Links › Export external links › Latest links.</li>
            <li>{bing ? "Press From Bing: the links Bing knows, free." : admin ? "Free from Bing: connect it in SEO › Settings › Bing." : "An admin can also connect Bing, which gives its links for free."}</li>
            <li>You can use all of them. A link found twice is listed once.</li>
          </ul>
        </section>
      ) : (
        <>
          {view === "changes" && read && read.history.length > 1 && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2">
              <TrendPanel title="Linking sites" hint="At the end of each month" points={read.history.map((h) => ({ label: monthLabel(h.month), sites: h.sites }))} series={[{ key: "sites", label: "Sites", color: "var(--series-1)" }]} />
              <TrendPanel
                title="New and lost links"
                hint="Each month"
                points={read.history.map((h) => ({ label: monthLabel(h.month), fresh: h.fresh, lost: h.lost }))}
                series={[
                  { key: "fresh", label: "New", color: "var(--series-1)" },
                  { key: "lost", label: "Lost", color: "var(--series-2)" },
                ]}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ListSearch placeholder="Site, page or text" />
            {view === "changes" ? (
              <Segmented
                items={[
                  { href: href({ show: "" }), label: "Both", title: "New and lost links", active: !show },
                  { href: href({ show: "new" }), label: "New", title: "New links", active: show === "new" },
                  { href: href({ show: "lost" }), label: "Lost", title: "Lost links", active: show === "lost" },
                ]}
              />
            ) : (
              <Segmented items={[{ href: href({ f: "" }), label: "All", title: "Every link", active: !filter }, ...LINK_FILTERS.map((f) => ({ href: href({ f }), label: FILTERS[f].label, title: FILTERS[f].title, active: filter === f }))]} />
            )}
            {(view === "links" || view === "sites") && (
              <Segmented
                items={[
                  { href: href({ sort: "" }), label: "Strongest", title: "Strongest sites first", active: !newest },
                  { href: href({ sort: "new" }), label: "Newest", title: "Newest links first", active: newest },
                ]}
              />
            )}
            {picked.map((x) => (
              <Link key={x.label} href={x.off} title="Show all again" className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-xs">
                <span className="truncate">{x.label}</span> <X className="size-3 shrink-0" aria-label="Remove" />
              </Link>
            ))}
          </div>
          {view === "sites" ? <LinkingSites {...list} /> : view === "anchors" ? <LinkTexts {...list} /> : view === "pages" ? <LinkedPages {...list} /> : <Links {...list} changes={view === "changes"} />}
        </>
      )}
    </div>
  );
}
