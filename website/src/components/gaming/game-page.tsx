import { Breadcrumbs, CtaStrip, Faq, JsonLd, quoteLink } from "@/components/catalog/page-parts";
import { ProductRail } from "@/components/home/product-rail";
import type { SiteProductSummary } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { GAMES, gamePath, type Game } from "@/lib/gaming";
import { cn } from "@/lib/utils";
import { DemandRow, G, GameTile, GHeading } from "./parts";

export type SpecRow = { tier: string; cpu: string; gpu: string; ram: string; storage: string };

/** The questions every "<game> PC requirements" search asks, answered from the game's own data. */
export function gameFaq(game: Game) {
  const short = game.title.split(":")[0];
  const cores = game.demand.cpu >= 4 ? "an 8-core processor" : "a 6-core processor";
  return [
    { q: `What PC do I need for ${short}?`, a: `${game.predicted ? "Our prediction: " : ""}${cores}, a graphics card with at least ${game.vramGb}GB of memory, ${game.ramGb}GB of RAM and an NVMe SSD. Our gaming PCs on this page are built for it; tell us your screen and we suggest the right one.` },
    { q: `How much RAM does ${short} need?`, a: `${game.ramGb}GB${game.predicted ? " is our prediction" : " is what we recommend"}. Most of our gaming PCs have 32GB.` },
    { q: `How much storage does ${short} take?`, a: `Plan for about ${game.storageGb}GB on an NVMe SSD. Our gaming PCs come with at least a 1TB NVMe SSD.` },
  ];
}

/** What the game asks of each part (no frame-rate tables since 2026-12-13: the builds are the owner's own products). */
function GameNeeds({ game }: { game: Game }) {
  return (
    <div className={cn("gx-frame grid gap-3.5 p-4 sm:p-6 lg:max-w-3xl", G.panel)} data-on="true">
      <p className={cn(G.label, G.muted)}>What it takes{game.predicted && " (predicted)"}</p>
      <DemandRow label="Processor" level={game.demand.cpu} detail={game.demand.cpu >= 4 ? "8 cores recommended" : "6 cores is plenty"} />
      <DemandRow label="Graphics" level={game.demand.gpu} detail={`${game.vramGb}GB+ graphics memory`} />
      <DemandRow label="Memory" level={game.ramGb >= 32 ? 5 : game.ramGb >= 16 ? 3 : 2} detail={`${game.ramGb}GB RAM`} />
      <DemandRow label="Storage" level={game.storageGb >= 150 ? 5 : game.storageGb >= 100 ? 4 : game.storageGb >= 60 ? 3 : 2} detail={`${game.storageGb}GB on NVMe SSD`} />
    </div>
  );
}

/**
 * One game's page (/gaming/games/<slug>, GTA VI at /gaming/gta-6-pc): what it asks of each part, the requirements table
 * when there is one, our gaming PCs (cheapest first) and the questions people search for.
 */
export function GamePageView({ game, pcs, ctaLabel, intro, specs, faq, heading }: { game: Game; pcs: SiteProductSummary[]; ctaLabel: string; intro: string; specs?: SpecRow[]; faq: { q: string; a: string }[]; heading?: string }) {
  const path = gamePath(game);
  const short = game.title.split(":")[0];
  const others = GAMES.filter((g) => g.slug !== game.slug).slice(0, 8);
  return (
    <>
      <div className={G.page}>
        <section className="relative isolate overflow-hidden">
          <div aria-hidden className="gx-grid absolute inset-0 -z-10" />
          <div className="container-site grid gap-3 pt-3 pb-6 sm:gap-4 sm:pt-6 sm:pb-8">
            <Breadcrumbs
              items={[
                { href: "/gaming", label: "Gaming" },
                { href: path, label: `${game.title} PC` },
              ]}
            />
            <div className="relative grid gap-2 pl-3.5">
              <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 rounded-full" style={{ background: game.accent }} />
              <p className={G.label} style={{ color: game.accent }}>
                {game.genre} · {game.pcStatus}
                {game.predicted && " · requirements predicted"}
              </p>
              <h1 className={cn("text-2xl leading-[1.08] font-black tracking-tight uppercase sm:text-4xl xl:text-[2.5rem]", G.ink)}>{heading ?? (game.predicted ? `${game.title} Ready PC` : `${game.title} PC requirements`)}</h1>
              <p className={cn("max-w-3xl text-lead", G.muted)}>{intro}</p>
            </div>
          </div>
        </section>

        <section className="container-site pb-6 sm:pb-10">
          <GameNeeds game={game} />
        </section>

        {specs && (
          <section className="container-site pb-6 sm:pb-10">
            <GHeading kicker={game.predicted ? "Predicted" : "Requirements"} title={`${short} PC requirements`} lead={game.predicted ? "Our prediction until Rockstar publishes the official list. Windows 11 64-bit and an NVMe SSD are a safe bet." : undefined} />
            <div data-on="true" className={cn("gx-frame overflow-x-auto", G.panel)}>
              <table className="w-full min-w-[36rem] text-left text-[0.8125rem]">
                <thead className="bg-[#12043f] font-mono text-[0.6875rem] tracking-wider text-white/70 uppercase">
                  <tr>
                    {["", "Processor", "Graphics", "Memory", "Storage"].map((h) => (
                      <th key={h} className="px-4 py-3 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {specs.map((r) => (
                    <tr key={r.tier} className="border-t border-line">
                      <th className="px-4 py-3 font-extrabold text-ink">{r.tier}</th>
                      <td className="px-4 py-3 text-ink/75">{r.cpu}</td>
                      <td className="px-4 py-3 text-ink/75">{r.gpu}</td>
                      <td className="px-4 py-3 text-ink/75">{r.ram}</td>
                      <td className="px-4 py-3 text-ink/75">{r.storage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {pcs.length > 0 && (
          <section className="container-site pb-6 sm:pb-10">
            <GHeading kicker="Zeronix Custom PCs" title={`Gaming PCs for ${short}`} href="/gaming#pcs" linkLabel="All gaming PCs" />
            <ProductRail products={pcs} label={`Gaming PCs for ${short}`} />
          </section>
        )}

        <section className="container-site pb-8 sm:pb-12">
          <GHeading title="More games" href="/gaming" linkLabel="Gaming PCs" />
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {others.map((g) => (
              <li key={g.slug}>
                <GameTile game={g} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="pt-2">
        <Faq items={faq} title={`${short} PC questions`} />
        <CtaStrip title="Not sure which PC?" text={`Tell us your budget and screen, and we suggest the right PC for ${short}.`} quoteHref={quoteLink({ category: "gaming-pcs" })} label={ctaLabel} />
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: `${game.title} PC requirements`,
          url: `${SITE_URL}${path}`,
          about: { "@type": "VideoGame", name: game.title, genre: game.genre },
        }}
      />
    </>
  );
}
