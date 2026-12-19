import { Globe, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageToolbar } from "@/components/page-toolbar";
import { requireApp } from "@/lib/auth/session";
import { getDfs } from "@/lib/website/dataforseo";
import { monthOf, spentIn } from "@/lib/website/dataforseo-core";
import { linkStanding } from "@/lib/website/backlinks";
import { searchOverview } from "@/lib/website/gsc";
import { listKeywords } from "@/lib/website/keywords";
import { listProjects, type SeoProject } from "@/lib/website/seo-projects";
import { dubaiDay } from "@/lib/website/traffic";
import { RestoreButton } from "./_ui/project-forms";
import { dayLabel } from "./_ui/parts";

export const metadata = { title: "SEO projects" };

const n = (v: number) => v.toLocaleString("en-US");

/** One card per website. With one project the app opens it straight away (?all=1 shows this page all the same). */
export default async function SeoProjectsPage({ searchParams }: PageProps<"/seo">) {
  const { user } = await requireApp("seo");
  const admin = user.role === "admin";
  const projects = await listProjects();
  if (projects.length === 1 && !(await searchParams).all) redirect(`/seo/${projects[0].domain}`);
  const [archived, dfs, cards] = await Promise.all([admin ? listProjects(true) : [], getDfs(), Promise.all(projects.map(cardOf))]);
  const month = monthOf(dubaiDay());
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title="SEO projects" meta={dfs?.login ? `DataForSEO: $${spentIn(dfs, month).toFixed(2)} of $${dfs.budgetUsd} used this month, all projects` : undefined}>
        {admin && (
          <Link href="/seo/new" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Plus className="size-4" /> Add project
          </Link>
        )}
      </PageToolbar>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ p, facts }) => (
          <Link key={p.id} href={`/seo/${p.domain}`} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
            <span className="flex items-center gap-2">
              <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="grid min-w-0 leading-tight">
                <span className="truncate text-sm font-semibold">{p.domain}</span>
                <span className="truncate text-xs text-muted-foreground">{p.name}</span>
              </span>
            </span>
            <dl className="grid grid-cols-2 gap-2">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <span className={`text-xs ${p.gscError ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
              {!p.gscProperty ? "Search Console not connected" : p.gscError ? "The last Google import failed" : p.gscImportedAt ? `Google read ${dayLabel(p.gscImportedAt)}` : "First Google import on its way"}
              {p.spendMonth === month && p.spendUsd > 0 ? ` · $${p.spendUsd.toFixed(2)} this month` : ""}
            </span>
          </Link>
        ))}
      </div>
      {archived.length > 0 && (
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-2 text-sm font-semibold">Archived</h2>
          <ul className="divide-y text-sm">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-4 py-1.5">
                <Link href={`/seo/${p.domain}`} className="min-w-0 flex-1 truncate hover:underline">
                  {p.domain}
                </Link>
                <RestoreButton site={p.domain} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

async function cardOf(p: SeoProject): Promise<{ p: SeoProject; facts: [string, string][] }> {
  const day = (d: number) => dubaiDay(new Date(Date.now() - d * 86400_000));
  const [search, links, keywords] = await Promise.all([searchOverview(p, day(28), day(0)), linkStanding(p), listKeywords(p)]);
  return {
    p,
    facts: [
      ["Clicks, 28 days", p.gscProperty ? n(search.totals.clicks) : "—"],
      ["Shown in Google", p.gscProperty ? n(search.totals.impressions) : "—"],
      ["Keywords", n(keywords.length)],
      ["Sites linking", links ? n(links.sites) : "—"],
    ],
  };
}
