import type { CampaignLayout, CampaignThemeColors } from "@/lib/contract";

/**
 * Campaign section layout (Website › Campaigns › Layout) as fixed classes. The builder only offers named steps, and every
 * class is written out in full here so Tailwind keeps it: no free CSS ever reaches the page.
 */

const MT: Record<CampaignLayout["mt"], string> = { none: "", xs: "mt-1.5 sm:mt-2", sm: "mt-2 sm:mt-3", md: "mt-3 sm:mt-5", lg: "mt-6 sm:mt-10", xl: "mt-10 sm:mt-16" };
const MB: Record<CampaignLayout["mb"], string> = { none: "", xs: "mb-1.5 sm:mb-2", sm: "mb-2 sm:mb-3", md: "mb-3 sm:mb-5", lg: "mb-6 sm:mb-10", xl: "mb-10 sm:mb-16" };
const PAD: Record<CampaignLayout["pad"], string> = { none: "", sm: "p-3 sm:p-4", md: "p-3 sm:p-6", lg: "p-5 sm:p-10", xl: "p-6 sm:p-14" };
const GAP: Record<CampaignLayout["gap"], string> = { sm: "gap-2", md: "gap-2 sm:gap-3", lg: "gap-3 sm:gap-5" };
const COLS_M = ["grid-cols-1", "grid-cols-1", "grid-cols-2", "grid-cols-3"];
const COLS_T = ["sm:grid-cols-1", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"];
const COLS_D = ["lg:grid-cols-1", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4", "lg:grid-cols-5", "lg:grid-cols-6"];
const BG: Record<CampaignLayout["bg"], string> = {
  none: "",
  panel: "bg-[var(--cp-panel)]",
  soft: "bg-[var(--cp-soft)]",
  primary: "bg-[var(--cp-primary)] text-[var(--cp-on-primary)] [--cp-muted:color-mix(in_srgb,var(--cp-on-primary)_80%,transparent)]",
  accent: "bg-[var(--cp-accent)] text-[var(--cp-on-accent)] [--cp-muted:color-mix(in_srgb,var(--cp-on-accent)_80%,transparent)]",
};

/** The outer box: space around it and the page width (or edge to edge). */
export const outerClass = (l: CampaignLayout) => [l.width === "container" ? "container-site" : "w-full", MT[l.mt], MB[l.mb]].filter(Boolean).join(" ");

/** The panel inside: its background, inner space and corners (a page-width panel is rounded; edge to edge is not). */
export const panelClass = (l: CampaignLayout) =>
  [BG[l.bg], PAD[l.pad], l.bg !== "none" && l.width === "container" ? "rounded-2xl" : "", l.width === "full" && l.pad !== "none" ? "px-3 sm:px-[max(1.25rem,calc((100vw_-_1320px)/2_+_1.25rem))]" : "", l.align === "center" ? "text-center" : ""]
    .filter(Boolean)
    .join(" ");

/** A grid with the section's columns on phone, tablet and desktop. */
export const gridClass = (l: CampaignLayout) => ["grid", COLS_M[l.cols.m] ?? COLS_M[2], COLS_T[l.cols.t] ?? COLS_T[3], COLS_D[l.cols.d] ?? COLS_D[5], GAP[l.gap]].join(" ");

/** The theme as CSS variables on the page wrapper; buttons and badges inside take the theme's main colour. */
export function themeVars(c: CampaignThemeColors): React.CSSProperties {
  return {
    "--cp-bg": c.bg,
    "--cp-panel": c.panel,
    "--cp-soft": c.soft,
    "--cp-ink": c.ink,
    "--cp-muted": c.muted,
    "--cp-primary": c.primary,
    "--cp-on-primary": c.onPrimary,
    "--cp-accent": c.accent,
    "--cp-on-accent": c.onAccent,
    "--cp-hero-from": c.heroFrom,
    "--cp-hero-to": c.heroTo,
    "--cp-hero-ink": c.heroInk,
    "--cp-highlight": c.highlight,
    // the site's own button colour (add to cart, badges) follows the theme inside the page only
    "--zx-cta": c.primary,
    "--zx-cta-strong": `color-mix(in srgb, ${c.primary} 82%, black)`,
    "--zx-on-brand": c.onPrimary,
  } as React.CSSProperties;
}
