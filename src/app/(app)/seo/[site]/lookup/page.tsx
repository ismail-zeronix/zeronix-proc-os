import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { Segmented } from "@/components/segmented";
import { linksFrom } from "@/lib/website/backlinks";
import { getDfs } from "@/lib/website/dataforseo";
import { marketName, marketOf } from "@/lib/website/dataforseo-core";
import { googleReady, queryStats } from "@/lib/website/gsc";
import { plannedIn, recentLookups, savedLookup, type LinksLookup } from "@/lib/website/seo-lookup";
import type { SitePage } from "@/lib/website/seo-lookup-core";
import { cleanDomain, seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { KeywordTable } from "../../_ui/keyword-table";
import { LinkKind, SpamTag } from "../../_ui/link-lists";
import { chip, dateLabel, dayLabel, ListCard, NeedsDfs, pageOf, ProjectTitle, Stat, Strength, Tag, ViewChips, type Params } from "../../_ui/parts";
import { AddCompetitor, ExportList, LookupAgain, LookupForm } from "../../_ui/research-controls";

export const metadata = { title: "Look up a site" };

const n = (v: number) => v.toLocaleString("en-US");
const VIEWS = ["keywords", "pages", "sites", "links"] as const;

/** What any website gets from Google in one country, which searches and pages bring it, and who links to it. */
export default async function LookupPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const domain = cleanDomain(one("d")) ?? "";
  // only the countries DataForSEO Labs covers
  const asked = marketOf(one("m") || project.market);
  const market = asked.labs ? asked.code : "AE";
  const view = VIEWS.find((v) => v === one("view")) ?? "keywords";
  const page = pageParam(sp.page);
  const path = seoPath(project.domain, "lookup");
  const [dfs, site, links, recent] = await Promise.all([getDfs(), domain ? savedLookup("site", domain, market) : null, domain ? savedLookup("links", domain) : null, recentLookups("site")]);
  if (!dfs?.login && !recent.length) return <NeedsDfs admin={admin}>Then you can look up any website: its visits from Google, its best searches and pages, and who links to it.</NeedsDfs>;

  const open = (d: string, m: string = market) => seoPath(project.domain, "lookup", { d, m });
  const chips = [
    { label: "Us", list: [{ target: project.domain, market }] },
    { label: "Competitors", list: project.competitors.map((target) => ({ target, market })) },
    { label: "Recent", list: recent.filter((r) => r.target !== project.domain && !project.competitors.includes(r.target)) },
  ].filter((c) => c.list.length);
  const saved = view === "sites" || view === "links" ? links : site;
  const q = one("q").toLowerCase();
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Look up a site" />} meta={saved ? `Looked up ${dayLabel(saved.at)}` : undefined}>
        {saved && <ExportList url={`/api/seo/export?lookup=${saved.id}&view=${view}`} label={`${domain} ${view}`} />}
        {saved && !saved.fresh && admin && <LookupAgain kind={view === "sites" || view === "links" ? "links" : "site"} target={domain} market={market} label="Look up again" />}
      </PageToolbar>
      <section className="grid gap-2.5 rounded-lg border bg-card p-3">
        <LookupForm kind="site" value={domain} market={market} admin={admin} />
        {chips.map((c) => (
          <nav key={c.label} className="flex flex-wrap items-center gap-1" aria-label={c.label}>
            <span className="w-20 shrink-0 text-xs text-muted-foreground max-sm:w-full">{c.label}</span>
            {c.list.map((r) => (
              <Link key={`${r.target}|${r.market}`} href={open(r.target, r.market)} className={chip(r.target === domain && r.market === market)}>
                {r.target}
                {r.market !== project.market && <span className="ml-1 opacity-70">{r.market}</span>}
              </Link>
            ))}
          </nav>
        ))}
      </section>
      {!domain ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Type a website, or pick a competitor: you see its visits from Google, the searches and pages that bring them, and the sites that link to it.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <a href={`https://${domain}`} target="_blank" rel="noreferrer nofollow" className="inline-flex items-center gap-1 text-base font-semibold hover:underline">
              {domain} <ExternalLink className="size-3.5 text-muted-foreground" />
            </a>
            <span className="text-sm text-muted-foreground">in {marketName(market)}</span>
            {domain === project.domain ? <Tag tone="info">Our website</Tag> : project.competitors.includes(domain) ? <Tag tone="warn">Competitor</Tag> : admin && <AddCompetitor domain={domain} />}
          </div>
          {!site && (
            <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm">
              <p className="min-w-0 flex-1 text-muted-foreground">
                {domain} has not been looked up in {marketName(market)} yet.
              </p>
              {admin && <LookupAgain kind="site" target={domain} market={market} label="Look up (about USD 0.07)" primary />}
            </section>
          )}
          {(site || links) && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <Stat label="Visits from Google a month" value={site ? n(site.data.numbers.visits) : "—"} hint="estimated" />
              <Stat label="Searches it ranks for" value={site ? n(site.data.numbers.keywords) : "—"} hint={site ? `${n(site.data.numbers.top10)} on page one, ${n(site.data.numbers.top3)} in the top 3` : undefined} />
              <Stat label="The same visits as ads" value={site ? `$${n(site.data.numbers.worthUsd)}` : "—"} hint="a month" />
              <Stat label="Searches won and lost" value={site ? `+${n(site.data.numbers.fresh)} / −${n(site.data.numbers.lost)}` : "—"} hint={site ? `lately; ${n(site.data.numbers.up)} up, ${n(site.data.numbers.down)} down` : undefined} />
              <Stat label="Linking sites" value={links ? n(links.data.summary.sites) : "—"} hint={links ? `${n(links.data.summary.backlinks)} links` : "not read yet"} />
              <Stat label="Strength" value={links ? links.data.summary.rank : "—"} hint="0 to 100" />
            </div>
          )}
          {(site || links) && (
            <ViewChips
              path={path}
              current={view}
              keep={{ d: domain, m: market }}
              views={[
                { key: "keywords", label: "Searches", count: site?.data.keywords.length, title: "The searches that bring it the most visits" },
                { key: "pages", label: "Pages", count: site?.data.pages.length, title: "Its pages with the most visits from Google" },
                { key: "sites", label: "Linking sites", count: links?.data.sites.length, title: "The strongest sites linking to it" },
                { key: "links", label: "Links", count: links?.data.links.length, title: "The best link of each site" },
              ]}
            />
          )}
          {(view === "sites" || view === "links") && !links && site && (
            <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm">
              <p className="min-w-0 flex-1 text-muted-foreground">Who links to {domain} has not been read yet. It shows its 100 strongest linking sites, and which of them link to us too.</p>
              {admin && <LookupAgain kind="links" target={domain} market={market} label="Read its links (about USD 0.08)" primary />}
            </section>
          )}
          {site && view === "keywords" && <SiteSearches project={project} saved={site} market={market} q={q} gap={one("gap") === "1"} page={page} params={sp} />}
          {site && view === "pages" && <SitePages rows={site.data.pages} path={path} page={page} params={sp} />}
          {links && view === "sites" && <TheirSites ours={await linksFrom(project, links.data.sites.map((s) => s.domain))} data={links.data} domain={domain} site={project.domain} path={path} page={page} params={sp} />}
          {links && view === "links" && <TheirLinks data={links.data} path={path} page={page} params={sp} />}
        </>
      )}
    </div>
  );
}

type Project = Awaited<ReturnType<typeof openProject>>["project"];

async function SiteSearches({ project, saved, market, q, gap, page, params }: { project: Project; saved: NonNullable<Awaited<ReturnType<typeof savedLookup<"site">>>>; market: string; q: string; gap: boolean; page: number; params: Params }) {
  const [planned, google] = await Promise.all([plannedIn(project, market), googleReady(project).then((on) => (on ? queryStats(project) : null))]);
  const ours = google ? new Map(google.map((r) => [r.query.toLowerCase(), r.position])) : null;
  const rows = saved.data.keywords.filter((r) => (!q || r.keyword.includes(q) || r.url.toLowerCase().includes(q)) && (!gap || (!planned.has(r.keyword) && !((ours?.get(r.keyword) ?? 99) <= 20))));
  const href = (g: string) => seoPath(project.domain, "lookup", { d: saved.target, m: market, q, gap: g });
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch placeholder="Search or page" />
        {saved.target !== project.domain && (
          <Segmented
            items={[
              { href: href(""), label: "All", title: "Every search", active: !gap },
              { href: href("1"), label: "New for us", title: "Not in our plan, and we are not in the top 20", active: gap },
            ]}
          />
        )}
      </div>
      <KeywordTable
        site={project.domain}
        market={market}
        lookup={saved.id}
        rows={rows}
        planned={planned}
        ours={ours}
        theirs={saved.target}
        path={seoPath(project.domain, "lookup")}
        title="Searches that bring it visits"
        hint={`Its 200 best in ${marketName(market)}, most visits first. Tick the ones you want to rank for and add them to the plan.`}
        empty={saved.data.keywords.length ? "No searches match." : `DataForSEO finds no search in ${marketName(market)} where ${saved.target} is in Google's top 100.`}
        page={page}
        params={params}
      />
    </>
  );
}

const th = "px-2 py-1.5 font-medium";
const td = "w-px px-2 py-1.5 text-right text-xs whitespace-nowrap tabular-nums";

function SitePages({ rows, path, page, params }: { rows: SitePage[]; path: string; page: number; params: Params }) {
  return (
    <ListCard path={path} params={params} page={page} title="Its best pages" hint="Pages with the most visits from Google. What do they cover that ours do not?" empty="No page of it ranks in this country." total={rows.length}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Page</th>
                <th className={`${th} text-right`}>Visits/mo</th>
                <th className={`${th} text-right`}>Searches</th>
                <th className={`${th} text-right`}>On page one</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pageOf(rows, page).map((r) => (
                <tr key={r.url}>
                  <td className="max-w-0 px-3 py-1.5">
                    <a href={r.url} target="_blank" rel="noreferrer nofollow" className="block truncate font-medium hover:underline" title={r.url}>
                      {r.url.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                  </td>
                  <td className={td}>{n(r.visits)}</td>
                  <td className={td}>{n(r.keywords)}</td>
                  <td className={td}>{n(r.top10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

function TheirSites({ data, ours, domain, site, path, page, params }: { data: LinksLookup; ours: Set<string>; domain: string; site: string; path: string; page: number; params: Params }) {
  return (
    <ListCard path={path} params={params} page={page} title="Sites linking to it" hint={site === domain ? "The strongest 100." : "The strongest 100, and which of them link to us as well."} empty="DataForSEO knows no site that links to it." total={data.sites.length}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Site</th>
                <th className={th} title="How strong the site is, 0-100">
                  Strength
                </th>
                <th className={`${th} text-right`}>Links</th>
                {site !== domain && <th className={th}>Links to us</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {pageOf(data.sites, page).map((r) => (
                <tr key={r.domain}>
                  <td className="px-3 py-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <a href={`https://${r.domain}`} target="_blank" rel="noreferrer nofollow" className="truncate font-medium hover:underline">
                        {r.domain}
                      </a>
                      <SpamTag spam={r.spamScore} />
                    </span>
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <Strength value={r.rank} />
                  </td>
                  <td className={td}>{n(r.backlinks)}</td>
                  {site !== domain && <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">{ours.has(r.domain) ? <Tag tone="good">Yes</Tag> : <span className="text-muted-foreground">No</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

function TheirLinks({ data, path, page, params }: { data: LinksLookup; path: string; page: number; params: Params }) {
  return (
    <ListCard path={path} params={params} page={page} title="Its best links" hint="The best link of each of its 100 strongest linking sites: pages that could mention us too." empty="DataForSEO knows no link to it." total={data.links.length}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[820px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Linking page</th>
                <th className={th} title="How strong the linking site is, 0-100">
                  Strength
                </th>
                <th className={th}>Text and its page</th>
                <th className={th}>Link</th>
                <th className={`${th} text-right`}>First seen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pageOf(data.links, page).map((r) => (
                <tr key={`${r.urlFrom} ${r.urlTo}`}>
                  <td className="w-[42%] max-w-0 px-3 py-1.5">
                    <a href={r.urlFrom} target="_blank" rel="noreferrer nofollow" className="block truncate font-medium hover:underline" title={r.urlFrom}>
                      {r.title || r.urlFrom.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="truncate">{r.domainFrom}</span>
                      <SpamTag spam={r.spam} />
                    </span>
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <Strength value={r.domainRank} />
                  </td>
                  <td className="max-w-0 px-2 py-1.5">
                    <span className="block truncate" title={r.anchor}>
                      {r.anchor || <span className="text-muted-foreground">No text</span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground" title={r.urlTo}>
                      {r.urlTo.replace(/^https?:\/\/[^/]+/, "") || "/"}
                    </span>
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <LinkKind dofollow={r.dofollow} rel={r.rel} />
                  </td>
                  <td className={`${td} text-muted-foreground`}>{dateLabel(r.firstSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}
