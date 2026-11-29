import { CircleAlert, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Pager, PAGE_SIZE } from "@/components/pager";
import { PhoneCards } from "@/components/phone-cards";
import { cn } from "@/lib/utils";
import { getDfs } from "@/lib/website/dataforseo";
import { marketName, MARKETS } from "@/lib/website/dataforseo-core";
import { AI_ENGINE_NAMES, AI_ENGINES } from "@/lib/website/dataforseo-extra";
import { aiOverview, listIdeas, listLinkProspects, type IdeaView, type LinkStatus } from "@/lib/website/dataforseo-tools";
import { AiRunButton, AnswerCell, IdeaActions, IdeaFinder, LinkGapButton, LinkProspectEdit, PromptAdd, PromptControls } from "./seo-tools-controls";

/**
 * The lead tools on Website › SEO (lib/website/dataforseo-tools.ts): Keyword ideas per country, Links (sites that
 * link to competitors and not to us), and AI answers (do ChatGPT, Perplexity, Gemini and Claude name us).
 */

const chip = (on: boolean) => cn("rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap", on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted");
const usd = (v: number | null) => (v === null || v === undefined ? "—" : `$${v.toFixed(2)}`);
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function NeedsDfs({ what }: { what: string }) {
  return (
    <section className="rounded-lg border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <CircleAlert className="size-4 text-amber-600" aria-hidden /> Needs DataForSEO
      </p>
      <p className="mt-1 text-muted-foreground">Connect it in Website › Settings (API login and a monthly budget). {what}</p>
    </section>
  );
}

/** A 12-month bar strip (oldest left), drawn in CSS so the table stays light. */
function Trend({ values }: { values: number[] }) {
  if (values.length < 3) return null;
  const max = Math.max(...values, 1);
  return (
    <span className="inline-flex h-4 items-end gap-px" aria-hidden>
      {values.map((v, i) => (
        <span key={i} className="w-1 rounded-sm bg-primary/60" style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />
      ))}
    </span>
  );
}

const SIGNAL: Record<IdeaView["signal"], { label: string; tone: string } | null> = {
  buyer: { label: "Buyer", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  research: { label: "Research", tone: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  "": null,
};

type Params = Record<string, string | string[] | undefined>;

export async function IdeasTab({ admin, market, status, signal, page, params }: { admin: boolean; market: string; status: string; signal: string; page: number; params: Params }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs what="Then Find keywords lists what people in each country search around our products, with monthly searches and what advertisers pay per click." />;
  const st = (["new", "added", "dismissed", "all"] as const).find((s) => s === status) ?? "new";
  const { rows, total, markets } = await listIdeas({ market: market || undefined, status: st, buyerOnly: signal === "buyer", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const buyerNew = rows.filter((r) => r.signal === "buyer" && r.status === "new");
  const href = (p: Record<string, string>) => {
    const q = new URLSearchParams({ tab: "ideas", ...(market ? { market } : {}), ...(st !== "new" ? { status: st } : {}), ...(signal ? { signal } : {}), ...p });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    return `/website/seo?${q}`;
  };
  return (
    <div className="grid gap-3">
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
          {admin && <IdeaFinder market={MARKETS.find((m) => m.code === market)?.code ?? "KE"} />}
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
                          {SIGNAL[r.signal] && <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium", SIGNAL[r.signal]!.tone)}>{SIGNAL[r.signal]!.label}</span>}
                          {!market && <span className="rounded border px-1 text-[10px] text-muted-foreground">{r.market}</span>}
                        </div>
                      </td>
                      <td className="w-px px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{r.volume?.toLocaleString("en-US") ?? "—"}</td>
                      <td className="w-px px-2 py-1.5 whitespace-nowrap">
                        <span className="flex items-center gap-1.5">
                          <Trend values={r.trend} />
                          {r.change !== null && <span className={cn("text-[11px] tabular-nums", r.change > 0 ? "text-emerald-700 dark:text-emerald-400" : r.change < 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>{r.change > 0 ? `+${r.change}` : r.change}%</span>}
                        </span>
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
      <Pager path="/website/seo" params={params} page={page} total={total} />
    </div>
  );
}

const LINK_TABS: { key: LinkStatus | "all"; label: string }[] = [
  { key: "new", label: "To contact" },
  { key: "contacted", label: "Contacted" },
  { key: "listed", label: "Listed" },
  { key: "skipped", label: "Skipped" },
  { key: "all", label: "All" },
];

export async function LinksTab({ admin, status, page, params }: { admin: boolean; status: string; page: number; params: Params }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs what="Then Find link gap lists the directories, trade portals and blogs that link to your competitors but not to zeronixtech.com." />;
  const st = LINK_TABS.find((t) => t.key === status)?.key ?? "new";
  const { rows, counts, total } = await listLinkProspects(st, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Show">
          {LINK_TABS.map((t) => (
            <Link key={t.key} href={t.key === "new" ? "/website/seo?tab=links" : `/website/seo?tab=links&status=${t.key}`} className={chip(st === t.key)}>
              {t.label}
              {t.key !== "all" && counts[t.key] ? <span className="ml-1 tabular-nums opacity-70">{counts[t.key]}</span> : null}
            </Link>
          ))}
        </nav>
        <span className="text-xs text-muted-foreground">
          {dfs.competitors.length} competitors in Settings{dfs.linksAt ? ` · last read ${new Date(dfs.linksAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
        </span>
        {admin && (
          <div className="ml-auto">
            <LinkGapButton />
          </div>
        )}
      </div>
      <section className="min-w-0 rounded-lg border bg-card">
        <header className="border-b px-3 py-2">
          <h2 className="text-sm font-semibold">Link prospects</h2>
          <p className="text-xs text-muted-foreground">
            Sites that link to two or more competitors and not to us, strongest first. Get listed or mentioned on them (directory listing, supplier page, guest article): links from other sites are what the site lacks most. Spammy sites are left out.
          </p>
        </header>
        {rows.length ? (
          <div className="overflow-x-auto">
            <PhoneCards>
              <table className="w-full min-w-[820px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-1.5 font-medium">Site</th>
                    <th className="px-2 py-1.5 text-right font-medium" title="DataForSEO rank, 0-1000">Strength</th>
                    <th className="px-2 py-1.5 font-medium">Links to</th>
                    <th className="px-2 py-1.5" />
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
                      <td className="w-px px-2 py-1.5 text-right tabular-nums">{r.rank}</td>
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
        ) : (
          <p className="px-3 py-3 text-sm text-muted-foreground">{st === "new" ? (admin ? "No prospects to contact. Press Find link gap." : "No prospects yet.") : "Nothing here."}</p>
        )}
      </section>
      <Pager path="/website/seo" params={params} page={page} total={total} />
    </div>
  );
}

export async function AiTab({ admin }: { admin: boolean }) {
  const dfs = await getDfs();
  if (!dfs?.login) return <NeedsDfs what="Then AI answers asks ChatGPT, Perplexity, Gemini and Claude the questions buyers ask, every month, and shows whether they name Zeronix and which sites they rely on." />;
  const o = await aiOverview();
  const any = o.prompts.length > 0;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {o.prompts.filter((p) => p.active).length} active questions × 4 engines · {o.lastDay ? `last asked ${dayLabel(o.lastDay)} (USD ${o.lastRunUsd.toFixed(2)})` : "not asked yet"} · runs on the 1st of each month
        </span>
        <div className="ml-auto flex gap-2">
          <PromptAdd empty={!any} />
          {admin && any && <AiRunButton />}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {o.byEngine.map((e) => (
          <section key={e.engine} className="rounded-lg border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{AI_ENGINE_NAMES[e.engine]}</p>
            <p className="text-lg font-semibold tabular-nums">
              {e.mentioned}
              <span className="text-sm font-normal text-muted-foreground"> / {e.answers} name us</span>
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">{e.cited} link to our site</p>
          </section>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-lg border bg-card">
          <header className="border-b px-3 py-2">
            <h2 className="text-sm font-semibold">Questions buyers ask</h2>
            <p className="text-xs text-muted-foreground">Click a result to read the answer and the sites it cites. Cited = links to our site; Named = mentions Zeronix; ↓ = named last time, not now.</p>
          </header>
          {any ? (
            <div className="overflow-x-auto">
              <PhoneCards>
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-3 py-1.5 font-medium">Question</th>
                      {AI_ENGINES.map((e) => (
                        <th key={e} className="px-2 py-1.5 font-medium">
                          {AI_ENGINE_NAMES[e]}
                        </th>
                      ))}
                      <th className="px-2 py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {o.prompts.map((p) => (
                      <tr key={p.id} className={cn(!p.active && "opacity-60")}>
                        <td className="px-3 py-1.5">
                          <div>{p.prompt}</div>
                          <div className="text-xs text-muted-foreground">{marketName(p.market)}</div>
                        </td>
                        {AI_ENGINES.map((e) => {
                          const c = p.checks[e];
                          return (
                            <td key={e} className="w-px px-2 py-1.5 whitespace-nowrap">
                              <AnswerCell data={c ? { ...c, engineName: AI_ENGINE_NAMES[e] } : null} ourHost={o.ourHost} />
                            </td>
                          );
                        })}
                        <td className="w-px py-1.5 pr-2">
                          <PromptControls id={p.id} active={p.active} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </PhoneCards>
            </div>
          ) : (
            <p className="px-3 py-3 text-sm text-muted-foreground">No questions yet. Add the starter questions (bulk laptops, MikroTik and Ubiquiti, export to Kenya, Nigeria, Ethiopia and Iraq) or your own.</p>
          )}
        </section>
        <section className="min-w-0 rounded-lg border bg-card">
          <header className="border-b px-3 py-2">
            <h2 className="text-sm font-semibold">Sites AI relies on</h2>
            <p className="text-xs text-muted-foreground">How many answers cite each site. Getting listed or mentioned on these helps AI name us.</p>
          </header>
          {o.sources.length ? (
            <ul className="divide-y text-sm">
              {o.sources.map((s) => (
                <li key={s.domain} className="flex items-center gap-2 px-3 py-1.5">
                  <span className={cn("min-w-0 flex-1 truncate", s.domain.endsWith("(us)") && "font-semibold text-emerald-700 dark:text-emerald-400")}>{s.domain}</span>
                  <span className="text-xs tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-3 text-sm text-muted-foreground">Shows after the first check.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** Country chips for the Rankings tab. */
export function MarketChips({ markets, current, tab }: { markets: string[]; current: string; tab: string }) {
  if (markets.length < 2) return null;
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Country">
      <Link href={`/website/seo?tab=${tab}`} className={chip(!current)}>
        All countries
      </Link>
      {MARKETS.filter((m) => markets.includes(m.code)).map((m) => (
        <Link key={m.code} href={`/website/seo?tab=${tab}&market=${m.code}`} className={chip(current === m.code)}>
          {m.name}
        </Link>
      ))}
    </nav>
  );
}
