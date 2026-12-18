/** A progress ring in plain SVG: the share of a target reached, with the percentage inside. */
export function TargetRing({ pct, size = 48 }: { pct: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const round = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(pct, 100));
  const done = pct >= 100;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${Math.round(pct)}% of the target`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={done ? "var(--success)" : "var(--primary-solid, var(--primary))"}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(shown / 100) * round} ${round}`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="rotate-90 fill-heading text-[11px] font-semibold" style={{ transformOrigin: "center" }}>
        {Math.round(pct)}%
      </text>
    </svg>
  );
}

/**
 * The month's target as one tile of a Figures strip: the ring, what was sold against the target, and what is left.
 * Amounts come already printed in the company's currency.
 */
export function TargetFigure({ pct, sold, target, left, daysLeft }: { pct: number; sold: string; target: string; left: string | null; daysLeft: number }) {
  // a whole row while the strip has two columns, so the amounts are never cut
  return (
    <div className="col-span-2 flex min-w-0 items-center gap-2.5 border-s border-t px-3 py-2 @3xl:col-span-1">
      <TargetRing pct={pct} size={44} />
      <div className="min-w-0">
        <p className="truncate text-xs text-muted-foreground">Target {target}</p>
        <p className="truncate text-lg leading-snug font-semibold text-heading tabular-nums">{sold}</p>
        <p className="truncate text-xs text-muted-foreground">{left ? `${left} to go · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` : "Target reached"}</p>
      </div>
    </div>
  );
}
