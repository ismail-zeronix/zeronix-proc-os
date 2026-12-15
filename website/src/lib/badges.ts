import type { BadgeColor, SiteProductSummary } from "./contract";

/**
 * Badges on product cards (owner 2026-12-15): the automatic "15% OFF" while a sale runs, then the badges an admin gave
 * the product in Website › Products (Hot, Deal, New...), then a campaign's word. Colours are fixed classes (Tailwind
 * keeps only class names written out in full); every pair reads at WCAG AA on small text.
 */

export interface CardBadge {
  label: string;
  className: string;
}

const COLOR: Record<BadgeColor, string> = {
  red: "bg-red-600 text-white",
  orange: "bg-orange-700 text-white",
  green: "bg-emerald-700 text-white",
  purple: "bg-brand-900 text-on-brand",
  navy: "bg-slate-900 text-white",
  gold: "bg-amber-400 text-ink",
  pink: "bg-pink-700 text-white",
  teal: "bg-teal-700 text-white",
};

/** Whole percent saved while a sale runs ("15"), or 0. Never rounds a real saving up to more than it is. */
export function savingPercent(price: string | null | undefined, was: string | null | undefined): number {
  const p = Number(price);
  const w = Number(was);
  if (!price || !was || !(w > 0) || !(p > 0) || p >= w) return 0;
  return Math.floor(((w - p) / w) * 100);
}

/** What a buyer saves, in money, while a sale runs (0 otherwise). */
export function savingAmount(price: string | null | undefined, was: string | null | undefined): number {
  const p = Number(price);
  const w = Number(was);
  return price && was && w > p && p > 0 ? Math.round((w - p) * 100) / 100 : 0;
}

/** The badges for one card, at most three, in that order. `campaign` = a campaign row's word ("Christmas deal"). */
export function cardBadges(p: Pick<SiteProductSummary, "price" | "compareAtPrice" | "badges">, campaign?: string): CardBadge[] {
  const pct = savingPercent(p.price, p.compareAtPrice);
  return [
    ...(pct >= 1 ? [{ label: `${pct}% OFF`, className: COLOR.red }] : []),
    ...(p.badges ?? []).map((b) => ({ label: b.label, className: COLOR[b.color] ?? COLOR.purple })),
    ...(campaign ? [{ label: campaign, className: "bg-cta text-on-brand" }] : []),
  ].slice(0, 3);
}

export const badgeClass = (c: BadgeColor) => COLOR[c] ?? COLOR.purple;
