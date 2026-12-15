import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A star rating: five grey stars with gold ones laid over, cut to the exact average (4.3 fills 4.3 stars). Read out as
 * one sentence; `count` adds "(12)" after the stars.
 */
export function Stars({ value, count, size = "md", className }: { value: number; count?: number; size?: "sm" | "md" | "lg"; className?: string }) {
  const px = size === "sm" ? "size-3 sm:size-3.5" : size === "lg" ? "size-5" : "size-4";
  const row = (cls: string) => (
    <span className="flex gap-px">
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} className={cn(px, "shrink-0", cls)} strokeWidth={0} fill="currentColor" aria-hidden />
      ))}
    </span>
  );
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  return (
    <span className={cn("inline-flex items-center gap-1", className)} role="img" aria-label={`Rated ${value.toFixed(1)} out of 5${count ? `, ${count} review${count === 1 ? "" : "s"}` : ""}`}>
      <span className="relative inline-flex">
        {row("text-line")}
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${pct}%` }}>
          {row("text-amber-400")}
        </span>
      </span>
      {count !== undefined && <span className={cn("text-muted-ink tabular-nums", size === "sm" ? "text-[0.625rem] sm:text-[0.6875rem]" : "text-xs")}>({count})</span>}
    </span>
  );
}
