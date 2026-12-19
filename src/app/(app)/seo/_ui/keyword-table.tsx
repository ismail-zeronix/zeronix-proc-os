import Link from "next/link";
import { PhoneCards } from "@/components/phone-cards";
import { buyerSignal } from "@/lib/website/dataforseo-extra";
import type { KeywordInfo } from "@/lib/website/seo-lookup-core";
import { seoPath } from "@/lib/website/seo-projects-core";
import { Difficulty, ListCard, pageOf, Signal, Trend, type Params } from "./parts";
import { Pick, PickAdd, PickAll, Picks } from "./research-controls";

export type KeywordLine = KeywordInfo & {
  /** Of a looked-up site: its position, its page and the visits it gets. */
  position?: number;
  url?: string;
  visits?: number;
};

const th = "px-2 py-1.5 font-medium";
const thNum = `${th} text-right`;
const td = "w-px px-2 py-1.5 text-right text-xs whitespace-nowrap tabular-nums";
const n = (v: number | null | undefined) => v?.toLocaleString("en-US") ?? "—";

/**
 * The keyword list of Keyword research and Look up a site: numbers, our own position in Google, and ticks to put searches
 * into the plan. `rows` is the whole list; it pages itself.
 */
export function KeywordTable({
  site,
  market,
  lookup,
  rows,
  planned,
  ours,
  theirs,
  ...card
}: {
  /** The project's domain. */
  site: string;
  market: string;
  /** The saved lookup the searches come from. */
  lookup: number;
  rows: KeywordLine[];
  planned: Set<string>;
  /** Our position by search, from Search Console; null = not connected. */
  ours: Map<string, number> | null;
  /** A looked-up site: show its position, page and visits. */
  theirs?: string;
  path: string;
  title: string;
  hint: React.ReactNode;
  empty: string;
  page: number;
  params: Params;
}) {
  const shown = pageOf(rows, card.page);
  return (
    <Picks key={`${lookup}|${card.title}|${card.page}|${shown[0]?.keyword}`} all={shown.map((r) => r.keyword).filter((k) => !planned.has(k))}>
      <ListCard {...card} total={rows.length} action={<PickAdd lookup={lookup} />}>
        <div className="overflow-x-auto">
          <PhoneCards>
            <table className={`w-full text-sm ${theirs ? "min-w-[940px]" : "min-w-[640px]"}`}>
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="w-px py-1.5 pl-3">
                    <PickAll />
                  </th>
                  <th className={th}>Search</th>
                  <th className={thNum}>Searches/mo</th>
                  <th className={th}>12 months</th>
                  <th className={th} title="How hard page one is, 0-100">
                    Difficulty
                  </th>
                  <th className={thNum} title="What advertisers pay per click, USD">
                    CPC
                  </th>
                  {theirs && (
                    <>
                      <th className={thNum} title={`Where ${theirs} ranks in Google`}>
                        Their position
                      </th>
                      <th className={thNum} title="Visits a month this search brings them, estimated">
                        Their visits
                      </th>
                    </>
                  )}
                  {ours && (
                    <th className={thNum} title="Our average position in the last 28 days (Search Console)">
                      Us
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((r) => {
                  const us = ours?.get(r.keyword);
                  return (
                    <tr key={r.keyword}>
                      <td className="w-px py-1.5 pl-3">
                        <Pick keyword={r.keyword} planned={planned.has(r.keyword)} />
                      </td>
                      <td className="max-w-0 px-2 py-1.5">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Link href={seoPath(site, "research", { k: r.keyword, m: market })} className="truncate font-medium hover:underline" title={`Research “${r.keyword}”`}>
                            {r.keyword}
                          </Link>
                          <Signal of={buyerSignal(r.keyword)} />
                        </span>
                        {r.url && (
                          <a href={r.url} target="_blank" rel="noreferrer nofollow" className="block truncate text-xs text-muted-foreground hover:underline" title={r.url}>
                            {r.url.replace(/^https?:\/\/[^/]+/, "") || "/"}
                          </a>
                        )}
                      </td>
                      <td className={`${td} text-sm`}>{n(r.volume)}</td>
                      <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                        <Trend values={r.trend.map((t) => t.volume)} />
                      </td>
                      <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap">
                        <Difficulty value={r.difficulty} />
                      </td>
                      <td className={td}>{r.cpcUsd === null ? "—" : `$${r.cpcUsd.toFixed(2)}`}</td>
                      {theirs && (
                        <>
                          <td className={td}>#{r.position}</td>
                          <td className={td}>{n(r.visits)}</td>
                        </>
                      )}
                      {ours && <td className={`${td} ${us && us <= 10 ? "font-medium text-emerald-700 dark:text-emerald-400" : ""}`}>{us ? `#${Math.round(us)}` : "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </PhoneCards>
        </div>
      </ListCard>
    </Picks>
  );
}
