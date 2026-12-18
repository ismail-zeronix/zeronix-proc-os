import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { AppIcon } from "@/components/app/app-icon";

export interface StripTile {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** The colour pair: `--app-‹tint›`. */
  tint: string;
  /** A count on the icon's corner; nothing when 0 or missing. */
  count?: number;
  /** A short word in place of a count ("In", "VAT"). */
  text?: string;
  /** alert = something is late, good = all well, plain = a simple count. */
  tone?: "alert" | "good" | "plain";
  /** Hover words for the badge. */
  hint?: string;
}

const TONE = { alert: "bg-danger-subtle text-danger-fg", good: "bg-success-subtle text-success-fg", plain: "bg-muted text-heading" };

/**
 * The apps this person has, as a row of app icons under the greeting, each with the one number that matters on its
 * corner. Up to a dozen fit one row on a laptop; on a phone the row scrolls sideways, so it never pushes the page down.
 */
export function AppStrip({ tiles }: { tiles: StripTile[] }) {
  if (!tiles.length) return null;
  return (
    <nav aria-label="Your apps" className="rounded-lg border bg-card p-1">
      <ul className="flex snap-x gap-0.5 overflow-x-auto sm:grid sm:grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] sm:overflow-visible">
        {tiles.map((t) => {
          const badge = t.text ?? (t.count ? (t.count > 99 ? "99+" : String(t.count)) : "");
          return (
            <li key={t.key} className="shrink-0 snap-start max-sm:w-[4.75rem]">
              <Link
                href={t.href}
                title={t.hint ? `${t.label}: ${t.hint}` : t.label}
                className="flex flex-col items-center gap-1 rounded-md px-1 pt-2 pb-1.5 outline-none transition-colors hover:bg-surface-sunken focus-visible:bg-surface-sunken"
              >
                <AppIcon tint={t.tint} icon={t.icon} className="size-9 rounded-xl" iconClassName="size-[1.125rem]">
                  {badge && (
                    <span className={`absolute -end-2.5 -top-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums ring-2 ring-card ${TONE[t.tone ?? "plain"]}`}>
                      {badge}
                    </span>
                  )}
                </AppIcon>
                <span className="w-full truncate text-center text-xs font-medium text-heading">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
