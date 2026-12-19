import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { pageParam } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { getDfs } from "@/lib/website/dataforseo";
import { marketName } from "@/lib/website/dataforseo-core";
import { listKeywords } from "@/lib/website/keywords";
import { fitsProject, seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { AddGapIdea, GapButton } from "../../_ui/controls";
import { dayLabel, ListCard, NeedsDfs, pageOf, ProjectTitle, type Params } from "../../_ui/parts";

export const metadata = { title: "Competitors" };

/** Searches about what this website sells where competitors are in Google's top 20 and we are not. */
export default async function CompetitorsPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project, admin }, sp] = await Promise.all([openProject(params), searchParams]);
  const page = pageParam(sp.page);
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs admin={admin}>Then this lists the searches competitors rank for and we do not.</NeedsDfs>;
  const planned = new Set((await listKeywords(project)).map((k) => k.keyword.toLowerCase()));
  const gap = project.gap;
  const rows = (gap?.rows ?? []).filter((r) => fitsProject(project, r.keyword) && !planned.has(r.keyword));
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Competitors" />} meta={project.competitors.length ? `${project.competitors.length} tracked` : "None yet"}>
        {admin && project.competitors.length > 0 && <GapButton />}
      </PageToolbar>
      <p className="text-xs text-muted-foreground">
        {project.competitors.length ? project.competitors.join(" · ") : "No competitors yet."}
        {admin && (
          <>
            {" "}
            <Link href={seoPath(project.domain, "settings")} className="text-primary hover:underline">
              {project.competitors.length ? "Change" : "Add them"}
            </Link>
          </>
        )}
      </p>
      <ListCard
        path={seoPath(project.domain, "competitors")}
        title="Competitor gap"
        hint={`Searches where a competitor is in the top 20 of Google in ${marketName(project.market)} and we are not, most searched first.${project.store ? " Phones, consoles and furniture are left out." : ""}${gap ? ` Found ${dayLabel(new Date(gap.at))}.` : ""}`}
        empty={gap ? "Nothing left: press Find competitor gap for a fresh list." : admin ? "Press Find competitor gap." : "Not run yet."}
        total={rows.length}
        page={page}
        params={sp}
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
