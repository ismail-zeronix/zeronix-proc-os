import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The owner's ZeronixTech mark (2026-11-29, ZeronixTech-Logo-Mark.svg): a bold "Z" stroke with a lime square in the
 * bottom-right corner, on a 145 x 140 grid. The same shapes are in icon.svg, the app icons and the share image.
 */
export const MARK_VIEWBOX = "0 0 145 140";
export const MARK_Z = "M21 0H123C135.15 0 145 9.85 145 22C145 28.4 142.2 33.7 137.8 38.1L37.4 133.6A22 22 0 0 1 6.6 102.2L69.1 42H21A21 21 0 0 1 21 0Z";
export const MARK_DOT = { x: 93, y: 92, width: 51, height: 48, rx: 13 } as const;

/**
 * The mark alone. Default: Deep Purple "Z" for white and light backgrounds. `inverse`: white "Z" for the Deep Purple
 * header and purple bands. The square is always Electric Lime (a shape, never text, so it is fine on white too).
 */
export function LogoMark({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <svg viewBox={MARK_VIEWBOX} aria-hidden className={cn("size-9 shrink-0", className)}>
      <path d={MARK_Z} className={inverse ? "fill-white" : "fill-brand-950"} />
      <rect {...MARK_DOT} fill="#c8ff00" />
    </svg>
  );
}

/**
 * Logo lock-up: the mark, then the "ZeronixTech" wordmark in Manrope Bold. On dark (`onDark`, the purple header and
 * bands) it matches the owner's artwork: "Zeronix" white, "Tech" Electric Lime. On white, "Zeronix" is Deep Purple
 * and "Tech" Royal Violet, because lime text cannot be read on white. `tagline` adds a line after a divider.
 */
export function Logo({ onDark = false, tagline, size = "md", className }: { onDark?: boolean; tagline?: string; size?: "sm" | "md"; className?: string }) {
  const sm = size === "sm";
  return (
    <Link href="/" aria-label="ZeronixTech home" className={cn("inline-flex items-center leading-none", className)}>
      <LogoMark inverse={onDark} className={sm ? "h-6 w-auto" : "h-7 w-auto sm:h-8"} />
      <span className={cn("font-sans leading-none font-bold tracking-[-0.02em] whitespace-nowrap", sm ? "pl-2 text-[1.1875rem]" : "pl-2.5 text-[1.3125rem] sm:text-[1.5rem]")}>
        <span className={onDark ? "text-white" : "text-brand-950"}>Zeronix</span>
        <span className={onDark ? "text-highlight" : "text-brand-900"}>Tech</span>
      </span>
      {tagline && (
        <span className={cn("ml-4 hidden border-l pl-3 text-xs leading-tight font-medium whitespace-nowrap xl:block", onDark ? "border-white/20 text-white/70" : "border-line text-muted-ink")}>{tagline}</span>
      )}
    </Link>
  );
}

/**
 * The mark as an outline only (owner 2026-11-29): white "Z" stroke and lime square stroke, for large faint background
 * art on Deep Purple (the gaming hero). Strokes keep their width at any size.
 */
export function LogoOutline({ className, strokeWidth = 1.5 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="-3 -3 151 146" aria-hidden className={cn("pointer-events-none", className)}>
      <path d={MARK_Z} fill="none" stroke="#ffffff" strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" />
      <rect {...MARK_DOT} fill="none" stroke="#c8ff00" strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
