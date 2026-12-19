import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { PAGE_SIZE } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { CHANGE_DAYS, linkAnchors, linkedPages, linkingSites, listLinks, type LinkQuery } from "@/lib/website/backlinks";
import { SPAM_FROM } from "@/lib/website/seo-links-core";
import { siteUrl, type SeoProject } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { dateLabel, ListCard, Strength, Tag, type Params } from "./parts";

/** SEO › Backlinks: the lists of links, linking sites, link texts and linked pages. */

const n = (v: number) => v.toLocaleString("en-US");
const HEAD = "text-left text-xs text-muted-foreground";
const th = "px-2 py-1.5 font-medium";
const thNum = `${th} text-right`;
const td = "w-px px-2 py-1.5 text-right text-xs whitespace-nowrap tabular-nums";

interface ListProps {
  project: SeoProject;
  query: LinkQuery;
  page: number;
  params: Params;
}
const rowsOf = (page: number) => ({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
const card = ({ project, page, params }: ListProps) => ({ path: seoPath(project.domain, "backlinks"), page, params, empty: "No links match. Clear the search or the filters." });

/** A number that opens the links behind it. */
const Count = ({ project, filter, value, title }: { project: SeoProject; filter: Record<string, string>; value: number; title: string }) => (
  <Link href={seoPath(project.domain, "backlinks", filter)} className="text-sm text-primary hover:underline" title={title}>
    {n(value)}
  </Link>
);

export const SpamTag = ({ spam }: { spam: number | null }) =>
  spam !== null && spam >= SPAM_FROM ? (
    <Tag tone="warn" title={`Spam score ${spam} of 100`}>
      Spam {spam}
    </Tag>
  ) : null;

const KIND: Record<string, string> = { image: "picture", redirect: "redirect", canonical: "canonical", alternate: "alternate", meta: "meta" };
/** Dofollow or not, and what else there is to say about the link. */
export function LinkKind({ dofollow, rel, type = "" }: { dofollow: boolean | null; rel: string; type?: string }) {
  const extra = [KIND[type], ...rel.split(" ").filter((x) => x && x !== "nofollow")].filter(Boolean).join(", ");
  return (
    <span className="inline-flex items-center gap-1.5">
      {dofollow === null ? <span className="text-muted-foreground">—</span> : <Tag tone={dofollow ? "good" : "plain"}>{dofollow ? "Dofollow" : "Nofollow"}</Tag>}
      {extra && <span className="text-muted-foreground">{extra}</span>}
    </span>
  );
}

const BrokenTag = () => (
  <Tag tone="bad" title="Our page answers with an error: bring it back or redirect it">
    Broken
  </Tag>
);

/** Every link, or with `changes` the ones that came or went. */
export async function Links({ changes = false, ...p }: ListProps & { changes?: boolean }) {
  const { rows, total } = await listLinks(p.project, p.query, rowsOf(p.page));
  const go = (filter: Record<string, string>) => seoPath(p.project.domain, "backlinks", filter);
  const base = card(p);
  return (
    <ListCard
      {...base}
      title={changes ? "Links that came or went" : "Links"}
      hint={changes ? `In the last ${CHANGE_DAYS} days, the latest first. A good site that dropped its link is worth an email.` : "Every page on another website that links to ours."}
      empty={changes && !p.query.q ? `Nothing changed in the last ${CHANGE_DAYS} days.` : base.empty}
      total={total}
    >
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[860px] text-sm">
            <thead className={HEAD}>
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Linking page</th>
                <th className={th} title="How strong the linking site is, 0-100">
                  Strength
                </th>
                <th className={th}>Text and our page</th>
                <th className={th}>Link</th>
                <th className={thNum}>{changes ? "When" : "First seen"}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="w-[40%] max-w-0 px-3 py-1.5">
                    <a href={r.urlFrom} target="_blank" rel="noreferrer nofollow" className="block truncate font-medium hover:underline" title={`${r.title}\n${r.urlFrom}`.trim()}>
                      {r.title || r.urlFrom.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <Link href={go({ from: r.domainFrom })} className="truncate hover:underline" title={`Every link from ${r.domainFrom}`}>
                        {r.domainFrom}
                      </Link>
                      {r.country && <span>{r.country}</span>}
                      <SpamTag spam={r.spam} />
                    </span>
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <Strength value={r.domainRank} />
                  </td>
                  <td className="max-w-0 px-2 py-1.5">
                    <span className="block truncate" title={r.anchor}>
                      {r.anchor || <span className="text-muted-foreground">{r.urlTo ? "No text" : "Not known"}</span>}
                    </span>
                    {r.pathTo && (
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <Link href={go({ to: r.pathTo })} className="truncate hover:underline" title={`Every link to ${r.pathTo}`}>
                          {r.pathTo}
                        </Link>
                        {r.broken && <BrokenTag />}
                      </span>
                    )}
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <LinkKind dofollow={r.dofollow} rel={r.rel} type={r.type} />
                  </td>
                  <td className={`${td} text-muted-foreground`}>
                    {changes ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Tag tone={r.lostOn ? "bad" : "good"}>{r.lostOn ? "Lost" : "New"}</Tag> {dateLabel(r.lostOn ?? r.firstSeen)}
                      </span>
                    ) : (
                      dateLabel(r.firstSeen)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

export async function LinkingSites(p: ListProps) {
  const { rows, total } = await linkingSites(p.project, p.query, rowsOf(p.page));
  return (
    <ListCard {...card(p)} title="Linking sites" hint="The websites with a live link to us. Click the number of links to see them." total={total}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[720px] text-sm">
            <thead className={HEAD}>
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Site</th>
                <th className={th} title="How strong the site is, 0-100">
                  Strength
                </th>
                <th className={thNum}>Links</th>
                <th className={thNum}>Dofollow</th>
                <th className={thNum}>Our pages</th>
                <th className={thNum}>First seen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.domain}>
                  <td className="px-3 py-1.5">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <a href={`https://${r.domain}`} target="_blank" rel="noreferrer nofollow" className="inline-flex min-w-0 items-center gap-1 font-medium hover:underline">
                        <span className="truncate">{r.domain}</span> <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                      </a>
                      {r.country && <span className="text-[11px] text-muted-foreground">{r.country}</span>}
                      <SpamTag spam={r.spam} />
                    </span>
                  </td>
                  <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                    <Strength value={r.rank} />
                  </td>
                  <td className={td}>
                    <Count project={p.project} filter={{ from: r.domain }} value={r.links} title={`Show the links from ${r.domain}`} />
                  </td>
                  <td className={td}>{n(r.dofollow)}</td>
                  <td className={td}>{r.pages ? n(r.pages) : "—"}</td>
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

export async function LinkTexts(p: ListProps) {
  const { rows, total } = await linkAnchors(p.project, p.query, rowsOf(p.page));
  return (
    <ListCard {...card(p)} title="Link texts" hint="The words other sites link with, the most used first. Mostly your brand name is healthy; many odd or foreign words usually mean spam." total={total}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[560px] text-sm">
            <thead className={HEAD}>
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Text</th>
                <th className={thNum}>Sites</th>
                <th className={thNum}>Links</th>
                <th className={thNum}>Dofollow</th>
                <th className={thNum}>Likely spam</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.anchor}>
                  <td className="max-w-0 px-3 py-1.5 font-medium">
                    <span className="block truncate" title={r.shown}>
                      {r.shown || <span className="font-normal text-muted-foreground">No text (a picture or a redirect)</span>}
                    </span>
                  </td>
                  <td className={td}>{n(r.sites)}</td>
                  <td className={td}>
                    {/* a space stands for "no text": an empty value would leave the filter out of the address */}
                    <Count project={p.project} filter={{ anchor: r.anchor || " " }} value={r.links} title="Show these links" />
                  </td>
                  <td className={td}>{n(r.dofollow)}</td>
                  <td className={td}>{r.spam ? n(r.spam) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}

export async function LinkedPages(p: ListProps) {
  const { rows, total } = await linkedPages(p.project, p.query, rowsOf(p.page));
  const site = siteUrl(p.project);
  return (
    <ListCard {...card(p)} title="Our linked pages" hint="The pages with links from the most sites first. Link from them to the pages you want to push: they pass strength on." total={total}>
      <div className="overflow-x-auto">
        <PhoneCards>
          <table className="w-full min-w-[560px] text-sm">
            <thead className={HEAD}>
              <tr className="border-b">
                <th className="px-3 py-1.5 font-medium">Our page</th>
                <th className={thNum}>Sites</th>
                <th className={thNum}>Links</th>
                <th className={thNum}>Dofollow</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.path}>
                  <td className="max-w-0 px-3 py-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <a href={r.path.startsWith("/") ? `${site}${r.path}` : `https://${r.path}`} target="_blank" rel="noreferrer" className="truncate font-medium hover:underline" title={r.path}>
                        {r.path === "/" ? "Home page" : r.path}
                      </a>
                      {r.broken && <BrokenTag />}
                    </span>
                  </td>
                  <td className={td}>{n(r.sites)}</td>
                  <td className={td}>
                    <Count project={p.project} filter={{ to: r.path }} value={r.links} title="Show these links" />
                  </td>
                  <td className={td}>{n(r.dofollow)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneCards>
      </div>
    </ListCard>
  );
}
