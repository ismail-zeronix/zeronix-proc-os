import Link from "next/link";

export interface StageCell {
  key: string;
  label: string;
  count: number;
  /** Already printed in the company's currency. */
  value: string;
  /** The raw value, for the bar's share. */
  raw: number;
  href: string;
}

/**
 * The open deals stage by stage, left to right: how many and how much in each, with a bar for its share of the
 * value. Each stage opens the deals list at that stage.
 */
export function StageBar({ stages }: { stages: StageCell[] }) {
  const max = Math.max(...stages.map((s) => s.raw), 1);
  return (
    <div className="@container">
      <div className="grid grid-cols-3 gap-px bg-border @2xl:grid-cols-6">
        {stages.map((s, i) => (
          <Link key={s.key} href={s.href} className="group grid gap-0.5 bg-card px-3 py-2 outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken">
            <span className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-muted-foreground group-hover:text-foreground">{s.label}</span>
              <span className="font-medium text-heading tabular-nums">{s.count}</span>
            </span>
            <span className="truncate text-sm font-semibold text-heading tabular-nums">{s.value}</span>
            <span className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full" style={{ width: `${(s.raw / max) * 100}%`, background: `var(--series-${(i % 6) + 1})` }} />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
