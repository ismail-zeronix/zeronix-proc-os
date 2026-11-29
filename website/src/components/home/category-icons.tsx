import type { Icon } from "@phosphor-icons/react";
import { ClipboardText, Cpu, Desktop, GameController, HardDrives, Key, Keyboard, Laptop, Monitor, Package, SquaresFour, Wrench } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { isGamingCategory } from "@/lib/gaming";
import { cn } from "@/lib/utils";

/** One category entry for the home page (a category, or a brand within a category, "Dell desktops"). */
export interface CategoryCardData {
  href: string;
  title: string;
  /** Live product count; 0 means on request. */
  count: number;
  /** A real product picture from that category (not shown on the home strip, which uses icons). */
  image?: string;
  /** The category site icon name. */
  icon: string;
  kind: "category" | "brand";
}

/** Phosphor duotone icons for the category icon names the portal uses. */
const ICONS: Record<string, Icon> = {
  laptop: Laptop,
  monitor: Desktop,
  cpu: Cpu,
  server: HardDrives,
  presentation: Monitor,
  keyboard: Keyboard,
  "key-round": Key,
};

/** A category icon by the portal icon name (Phosphor duotone), for icon tiles elsewhere on the site. */
export function CategoryGlyph({ icon, className }: { icon: string; className?: string }) {
  const Glyph = ICONS[icon] ?? Package;
  return <Glyph weight="duotone" className={className} />;
}

interface Tile {
  href: string;
  label: string;
  Glyph: Icon;
  /** The Gaming tile: dark circle, lime icon (stands for all the gaming categories). */
  highlight?: boolean;
}

/**
 * "Shop by category" as icon tiles (no photos). Phones: two rows of five, swipe for more. Desktop (owner 2026-11-29):
 * two even rows filled left to right, Soft Violet tiles with Royal Violet icons that fill violet on hover; Gaming is
 * the Deep Purple tile with a lime icon. After the categories come "All products", "IT services" and "Bulk quote".
 */
export function CategoryIcons({ cards, ctaLabel }: { cards: CategoryCardData[]; ctaLabel: string }) {
  const cats = cards.filter((c) => c.kind === "category");
  const gaming = cats.some((c) => isGamingCategory(c.href.split("/").pop() ?? ""));
  const tiles: Tile[] = [
    ...(gaming ? [{ href: "/gaming", label: "Gaming", Glyph: GameController, highlight: true }] : []),
    ...cats.filter((c) => !isGamingCategory(c.href.split("/").pop() ?? "")).map((c) => ({ href: c.href, label: c.title, Glyph: ICONS[c.icon] ?? Package })),
    { href: "/products", label: "All products", Glyph: SquaresFour },
    { href: "/services", label: "IT services", Glyph: Wrench },
    { href: "/quote", label: ctaLabel.length > 14 ? "Bulk quote" : ctaLabel, Glyph: ClipboardText },
  ];
  return (
    <ul
      aria-label="Product categories"
      style={{ "--cols": Math.ceil(tiles.length / 2) } as React.CSSProperties}
      className="-mx-3 grid auto-cols-[calc((100%-4*0.25rem)/5)] grid-flow-col grid-rows-2 gap-x-1 gap-y-2.5 overflow-x-auto px-3 [scrollbar-width:none] sm:-mx-5 sm:auto-cols-[5.5rem] sm:px-5 lg:mx-0 lg:grid-flow-row lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))] lg:grid-rows-none lg:gap-x-3 lg:gap-y-5 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {tiles.map((t) => (
        <li key={t.href}>
          <Link href={t.href} className="group flex flex-col items-center gap-1 text-center lg:gap-2" data-track="home-category">
            <span className={cn("grid size-12 place-items-center rounded-full transition-[background-color,color,transform,box-shadow] duration-200 sm:size-16 lg:size-16 lg:rounded-2xl lg:group-hover:-translate-y-0.5 lg:group-hover:shadow-lift xl:size-[4.5rem]", t.highlight ? "bg-brand-950 text-highlight group-hover:bg-band-soft" : "bg-surface text-brand-900 group-hover:bg-brand-900 group-hover:text-on-brand")}>
              <t.Glyph weight="duotone" className="size-6 sm:size-8 lg:size-8 xl:size-9" />
            </span>
            <span className="line-clamp-2 text-[0.625rem] leading-tight font-medium text-ink group-hover:text-brand-900 sm:text-xs lg:min-h-[2.5em] lg:text-[0.8125rem] lg:font-semibold">{t.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
