"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { LogoMark } from "./logo";
import { cn } from "@/lib/utils";

/**
 * The site's one "no picture" look: a soft Royal Violet tint with the ZeronixTech mark faded in the middle and, when
 * there is room, the subject underneath. Used when a picture is missing and when one fails to load (SafeImage), for
 * banners, covers and product shots alike. Fills its parent (which must be `relative` and sized).
 */
export function ImagePlaceholder({ label, tone = "light", compact = false, className }: { label?: string; tone?: "light" | "dark"; compact?: boolean; className?: string }) {
  const dark = tone === "dark";
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "@container absolute inset-0 grid place-items-center overflow-hidden text-center",
        dark ? "bg-linear-to-br from-band-soft to-band text-white/60" : "bg-linear-to-br from-surface/70 via-surface-soft to-surface/40 text-brand-950/45",
        className,
      )}
    >
      {/* a large faint mark in the corner gives the tile some depth */}
      <LogoMark inverse={dark} className="absolute right-[-8%] bottom-[-14%] h-auto w-[46%] opacity-[0.06]" />
      <span className="relative grid max-w-[80%] justify-items-center gap-2 p-2">
        {/* scales with the box: a 44px cart thumbnail and a full-width banner both look right */}
        <LogoMark inverse={dark} className={cn("h-auto w-[18cqw] max-w-10 min-w-4 opacity-45", compact && "max-w-6")} />
        {label && !compact && <span className="hidden text-[0.6875rem] leading-snug font-semibold @[9rem]:line-clamp-2 sm:text-xs">{label}</span>}
      </span>
    </span>
  );
}

/**
 * next/image that swaps to the brand placeholder when the picture cannot be loaded (deleted upload, broken link,
 * media store down), instead of an empty box or the browser's broken-image icon. Takes every next/image prop.
 */
export function SafeImage({ placeholderLabel, tone, compact, ...props }: ImageProps & { placeholderLabel?: string; tone?: "light" | "dark"; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed || !props.src) return <ImagePlaceholder label={placeholderLabel ?? (typeof props.alt === "string" ? props.alt : undefined)} tone={tone} compact={compact} />;
  // eslint-disable-next-line jsx-a11y/alt-text -- alt comes in with the props
  return <Image {...props} onError={() => setFailed(true)} />;
}
