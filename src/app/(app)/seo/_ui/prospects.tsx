import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { PAGE_SIZE } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { listLinkProspects, type LinkStatus } from "@/lib/website/dataforseo-tools";
import type { SeoProject } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { chip, dayLabel, ListCard, Strength, type Params } from "./parts";
import { LinkGapButton, LinkProspectEdit } from "./tools-controls";

const STATUS: { key: LinkStatus | "all"; label: string }[] = [
  { key: "new", label: "To contact" },
  { key: "contacted", label: "Contacted" },
  { key: "listed", label: "Listed" },
  { key: "skipped", label: "Skipped" },
  { key: "all", label: "All" },
];

/** SEO › Backlinks › To contact: the sites that link to competitors but not to us, worked through by the team. */
export async function Prospects({ project, admin, status, page, params }: { project: SeoProject; admin: boolean; status: string; page: number; params: Params }) {
  const st = STATUS.find((t) => t.key === status)?.key ?? "new";
  const { rows, counts, total } = await listLinkProspects(project, st, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const empty = st !== "new" ? "Nothing here." : !admin ? "Nobody to contact yet." : project.competitors.length ? "Nobody to contact yet. Press Find link gap." : "Add competitors in the project settings first.";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Status">
          {STATUS.map((t) => (
            <Link key={t.key} href={seoPath(project.domain, "backlinks", { view: "contact", status: t.key === "new" ? "" : t.key })} className={chip(st === t.key)}>
              {t.label}
              {t.key !== "all" && counts[t.key] ? <span className="ml-1 tabular-nums opacity-70">{counts[t.key]}</span> : null}
            </Link>
          ))}
        </nav>
        <span className="text-xs text-muted-foreground">
          {project.competitors.length} {project.competitors.length === 1 ? "competitor" : "competitors"}
          {project.linksAt ? ` · last read ${dayLabel(project.linksAt)}` : ""}
        </span>
        {admin && project.competitors.length > 0 && (
          <span className="ml-auto">
            <LinkGapButton />
          </span>
        )}
      </div>
      <ListCard
        path={seoPath(project.domain, "backlinks")}
        params={params}
        page={page}
        title="Sites to contact"
        hint="Sites that link to two or more competitors and not to us, strongest first. Get listed or mentioned on them (directory listing, supplier page, guest article). Spammy sites are left out."
        empty={empty}
        total={total}
      >
        <div className="overflow-x-auto">
          <PhoneCards>
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-1.5 font-medium">Site</th>
                  <th className="px-2 py-1.5 font-medium" title="How strong the site is, 0-100 (DataForSEO rank)">
                    Strength
                  </th>
                  <th className="px-2 py-1.5 font-medium">Links to</th>
                  <th className="px-2 py-1.5 font-medium">Follow up</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-1.5">
                      <a href={`https://${r.domain}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
                        {r.domain} <ExternalLink className="size-3 text-muted-foreground" />
                      </a>
                      {r.linksToUs && <span className="ml-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">links to us now</span>}
                    </td>
                    <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                      <Strength value={r.rank} />
                    </td>
                    <td className="max-w-0 px-2 py-1.5 text-xs text-muted-foreground">
                      <span className="block truncate" title={r.competitors.map((c) => `${c.domain} (${c.backlinks} links)`).join(", ")}>
                        <b className="text-foreground">{r.competitors.length}</b> · {r.competitors.map((c) => c.domain).join(", ")}
                      </span>
                    </td>
                    <td className="w-px py-1.5 pr-2">
                      <LinkProspectEdit id={r.id} status={r.status} notes={r.notes} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PhoneCards>
        </div>
      </ListCard>
    </>
  );
}
