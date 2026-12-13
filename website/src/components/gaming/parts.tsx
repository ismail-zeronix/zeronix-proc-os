import type { Icon } from "@phosphor-icons/react";
import { DesktopTower, GameController, GraphicsCard, Headset, Laptop, Monitor } from "@phosphor-icons/react/dist/ssr";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { GAMING_CATEGORIES, type Game, gamePath, DEMAND_WORDS } from "@/lib/gaming";
import { cn } from "@/lib/utils";

/**
 * The Gaming look (owner 2026-11-22, second pass): a WHITE stage that still reads as gaming. Purple-black ink (#12043f),
 * Royal Violet on white and Electric Lime on the purple-black, flat colours, no glow (brand 2026-11-29). Game-UI cues come from shape, not colour: HUD
 * corner brackets (.gx-frame), cut corners (.gx-cut), segmented meters, numbered tiers, a faint grid behind the hero
 * (.gx-grid). Used on /gaming and its game pages.
 */
export const G = {
  page: "bg-panel text-ink",
  ink: "text-[#12043f]",
  panel: "rounded-card border border-line bg-panel",
  panelHover: "transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#12043f]/25 hover:shadow-lift",
  muted: "text-muted-ink",
  accentText: "text-brand-900",
  accentBg: "bg-cta",
  track: "bg-[#ece9f8]",
  /** small uppercase HUD label */
  label: "text-[0.625rem] font-bold tracking-[0.16em] uppercase sm:text-[0.6875rem]",
  /** black cut-corner button / chip */
  dark: "gx-cut bg-[#12043f] text-white",
} as const;

export const GLYPHS: Record<(typeof GAMING_CATEGORIES)[number]["glyph"] | "controller", Icon> = {
  desktop: DesktopTower,
  laptop: Laptop,
  monitor: Monitor,
  gpu: GraphicsCard,
  headset: Headset,
  controller: GameController,
};

/** Section title: a HUD kicker with a green tick, a bold heading, an optional lead and a link on the right. */
export function GHeading({ kicker, title, lead, href, linkLabel, as: H = "h2" }: { kicker?: string; title: string; lead?: string; href?: string; linkLabel?: string; as?: "h1" | "h2" }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4 sm:mb-5">
      <div className="min-w-0">
        {kicker && (
          <p className={cn("mb-1 flex items-center gap-2", G.label, G.accentText)}>
            <span aria-hidden className="gx-cut-sm h-2.5 w-4 bg-cta" />
            {kicker}
          </p>
        )}
        <H className={cn("font-bold tracking-tight", G.ink, H === "h1" ? "text-display" : "text-h2")}>{title}</H>
        {lead && <p className={cn("mt-1 max-w-2xl text-[0.8125rem] sm:text-sm", G.muted)}>{lead}</p>}
      </div>
      {href && linkLabel && (
        <Link href={href} className={cn("group inline-flex shrink-0 items-center gap-1 text-xs font-bold tracking-wide uppercase sm:text-[0.8125rem]", G.accentText)}>
          {linkLabel} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
        </Link>
      )}
    </div>
  );
}

/** "High" with five steps, for how hard a game pushes a part. */
export function DemandRow({ label, level, detail }: { label: string; level: number; detail: string }) {
  const fill = level >= 5 ? "bg-[#e5484d]" : level >= 4 ? "bg-[#e8a23a]" : "bg-cta";
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
        <span className={cn("font-semibold", G.ink)}>{label}</span>
        <span className={cn("truncate text-xs", G.muted)}>
          <span className={cn("font-bold", G.ink)}>{DEMAND_WORDS[level]}</span> · {detail}
        </span>
      </div>
      <span className="grid grid-cols-5 gap-1" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={cn("gx-cut-sm h-2", i <= level ? fill : G.track)} />
        ))}
      </span>
    </div>
  );
}

/** A game tile: the game's colour as a stripe, title, genre, PC status; links to its page. No cover art (publisher copyright). */
export function GameTile({ game, active, onClick }: { game: Game; active?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span aria-hidden className={cn("absolute inset-y-0 left-0 rounded-l-card transition-[width] duration-200", active ? "w-1.5" : "w-1 group-hover:w-1.5")} style={{ background: game.accent }} />
      <span className="grid min-w-0 gap-0.5 pl-1.5 text-left">
        <span className={cn("truncate text-[0.8125rem] font-bold sm:text-sm", active ? "text-white" : G.ink)}>{game.title}</span>
        <span className={cn("truncate text-[0.6875rem]", active ? "text-white/65" : G.muted)}>
          {game.genre} · <span className={game.predicted ? (active ? "text-[#f2b84b]" : "text-amber-700") : ""}>{game.pcStatus}</span>
        </span>
      </span>
    </>
  );
  const cls = cn(
    "group relative flex min-h-14 items-center overflow-hidden px-3 py-2.5",
    active ? "rounded-card border border-[#12043f] bg-[#12043f] shadow-lift" : cn(G.panel, G.panelHover),
  );
  return onClick ? (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn(cls, "w-full")}>
      {body}
    </button>
  ) : (
    <Link href={gamePath(game)} className={cls}>
      {body}
    </Link>
  );
}

/** Gaming category tiles: cut-corner icon blocks that turn purple-black with a lime icon on hover. */
export function GamingCategoryStrip({ counts }: { counts: Record<string, number> }) {
  return (
    <ul aria-label="Gaming categories" className="-mx-3 grid auto-cols-[calc((100%-4*0.5rem)/4.4)] grid-flow-col gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:auto-cols-fr sm:gap-3 sm:px-0 [&::-webkit-scrollbar]:hidden">
      {GAMING_CATEGORIES.map((c) => {
        const Glyph = GLYPHS[c.glyph];
        const n = counts[c.slug] ?? 0;
        return (
          <li key={c.slug}>
            <Link href={`/products/${c.slug}`} className={cn("gx-frame group flex h-full flex-col items-center gap-1.5 px-1.5 py-3 text-center sm:gap-2 sm:py-5", G.panel, G.panelHover)}>
              <span className="gx-cut grid size-11 place-items-center bg-surface text-brand-900 transition-colors duration-200 group-hover:bg-[#12043f] group-hover:text-[#c8ff00] sm:size-14">
                <Glyph weight="duotone" className="size-6 transition-transform duration-300 group-hover:scale-110 sm:size-8" />
              </span>
              <span className={cn("line-clamp-2 text-[0.6875rem] leading-tight font-bold sm:text-sm", G.ink)}>{c.name}</span>
              <span className={cn("hidden font-mono text-[0.625rem] tracking-wider uppercase sm:block", G.muted)}>{n ? `${n} model${n === 1 ? "" : "s"}` : "On request"}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
