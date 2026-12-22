import { cn } from "@/lib/utils";

const TONE = {
  brand: "bg-primary-solid",
  good: "bg-success",
  warn: "bg-warning",
  bad: "bg-danger",
} as const;

/**
 * A thin bar for "X of Y": steps done, rows ready, a target reached. `value` and `max` are counts; the bar never runs
 * past full. `label` is what a screen reader says ("5 of 8 steps done").
 */
export function Progress({ value, max, label, tone = "brand", className }: { value: number; max: number; label: string; tone?: keyof typeof TONE; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("h-full rounded-full transition-[width]", TONE[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}
