import Link from "next/link";
import { Pager, PAGE_SIZE } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { getDfs } from "@/lib/website/dataforseo";
import { marketName, marketOf } from "@/lib/website/dataforseo-core";
import { listIdeas } from "@/lib/website/dataforseo-tools";
import type { SeoProject } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";
import { chip, NeedsDfs, Signal, Trend, type Params } from "./parts";
import { IdeaActions, IdeaFinder } from "./tools-controls";

const usd = (v: number | null) => (v === null || v === undefined ? "—" : `$${v.toFixed(2)}`);

/** SEO › Keywords › Ideas: what people in each country search around our products, to add to the plan or dismiss. */
export async function Ideas({ project, admin, market, status, signal, page, params }: { project: SeoProject; admin: boolean; market: string; status: string; signal: string; page: number; params: Params }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs admin={admin}>Then Find keywords lists what people in each country search around our products, with monthly searches and what advertisers pay per click.</NeedsDfs>;
  const st = (["new", "added", "dismissed", "all"] as const).find((s) => s === status) ?? "new";
  const { rows, total, markets } = await listIdeas(project, { market: market || undefined, status: st, buyerOnly: signal === "buyer", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const buyerNew = rows.filter((r) => r.signal === "buyer" && r.status === "new");
  const href = (p: Record<string, string>) => {
    const now = { market, status: st === "new" ? "" : st, signal };
    return seoPath(project.domain, "keywords", { view: "ideas", ...now, ...p });
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Country">
          <Link href={href({ market: "" })} className={chip(!market)}>
            All countries
          </Link>
          {markets.map((m) => (
            <Link key={m.market} href={href({ market: m.market })} className={chip(market === m.market)}>
              {marketName(m.market)} <span className="tabular-nums opacity-70">{m.count}</span>
            </Link>
          ))}
          {market && !markets.some((m) => m.market === market) && <span className={chip(true)}>{marketName(market)}</span>}
        </nav>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        <nav className="flex gap-1" aria-label="Show">
          {(["new", "added", "dismissed"] as const).map((s) => (
            <Link key={s} href={href({ status: s === "new" ? "" : s })} className={chip(st === s)}>
              {s === "new" ? "To review" : s === "added" ? "In plan" : "Dismissed"}
            </Link>
          ))}
          <Link href={href({ signal: signal === "buyer" ? "" : "buyer" })} className={chip(signal === "buyer")} title="Searches with buy, price, wholesale, supplier, import…">
            Buyer searches only
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {buyerNew.length > 1 && <IdeaActions ids={buyerNew.slice(0, 300).map((r) => r.id)} status="new" compact={false} />}
          {admin && <IdeaFinder market={marketOf(market || project.market).code} />}
        </div>
      </div>
      <section className="min-w-0 rounded-lg border bg-card">
        <header className="border-b px-3 py-2">
          <h2 className="text-sm font-semibold">Keyword ideas{market ? ` · ${marketName(market)}` : ""}</h2>
          <p className="text-xs text-muted-foreground">
            Google searches around the seed terms, most searched first. <b>CPC</b> is what advertisers pay per click in USD: a high price means buyers search it. Add the good ones to the plan; each then gets volumes and a Monday rank check in its own country.
          </p>
        </header>
        {rows.length ? (
          <div className="overflow-x-auto">
            <PhoneCards>
              <table className="w-full min-w-[820px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-1.5 font-medium">Search</th>
                    <th className="px-2 py-1.5 text-right font-medium">Searches/mo</th>
                    <th className="px-2 py-1.5 font-medium">12 months</th>
                    <th className="px-2 py-1.5 text-right font-medium">CPC</th>
                    <th className="px-2 py-1.5 font-medium">Ads competition</th>
                    <th className="px-2 py-1.5 font-medium">From</th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{r.keyword}</span>
                          <Signal of={r.signal} />
                          {!market && <span className="rounded border px-1 text-[10px] text-muted-foreground">{r.market}</span>}
                        </div>
                      </td>
                      <td className="w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{r.volume?.toLocaleString("en-US") ?? "—"}</td>
                      <td className="w-px px-2 py-1.5 whitespace-nowrap">
                        <Trend values={r.trend} />
                      </td>
                      <td className="w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{usd(r.cpcUsd)}</td>
                      <td className="w-px px-2 py-1.5 text-xs whitespace-nowrap capitalize">{r.competition?.toLowerCase() ?? "—"}</td>
                      <td className="max-w-0 px-2 py-1.5 text-xs text-muted-foreground">
                        <span className="block truncate" title={`${r.cluster} · ${r.seed}`}>
                          {r.cluster}
                        </span>
                      </td>
                      <td className="w-px py-1.5 pr-2">
                        <IdeaActions ids={[r.id]} status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </PhoneCards>
          </div>
        ) : (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            {st === "new" ? (admin ? "No ideas to review. Press Find keywords, enter a few seed terms (e.g. mikrotik router, laptop wholesale) and pick a country." : "No ideas to review yet.") : "Nothing here."}
          </p>
        )}
      </section>
      <Pager path={seoPath(project.domain, "keywords")} params={params} page={page} total={total} showSingle />
    </div>
  );
}

