import Link from "next/link";

export interface AgeBucket {
  key: string;
  label: string;
  /** Already printed in the company's currency. */
  value: string;
  raw: number;
}

/** Not due is calm, the later the redder: the meaning is also in the words under the bar. */
const COLOURS = ["var(--success)", "var(--warning)", "color-mix(in oklab, var(--warning) 45%, var(--danger))", "var(--danger)", "color-mix(in oklab, var(--danger) 70%, black)"];

/** What is owed, split by how late: one stacked bar, and the buckets with their amounts under it. */
export function AgeingBar({ buckets, href }: { buckets: AgeBucket[]; href: string }) {
  const total = buckets.reduce((t, b) => t + b.raw, 0);
  return (
    <Link href={href} className="@container grid gap-2 px-3 py-2.5 outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken">
      <span className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {total > 0 && buckets.map((b, i) => (b.raw > 0 ? <span key={b.key} style={{ width: `${(b.raw / total) * 100}%`, background: COLOURS[i % COLOURS.length] }} /> : null))}
      </span>
      <span className="grid grid-cols-3 gap-x-3 gap-y-1.5 @md:grid-cols-5">
        {buckets.map((b, i) => (
          <span key={b.key} className="grid min-w-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-2 shrink-0 rounded-full" style={{ background: COLOURS[i % COLOURS.length] }} aria-hidden />
              <span className="truncate">{b.label}</span>
            </span>
            <span className={`truncate text-sm font-semibold tabular-nums ${b.raw > 0 ? "text-heading" : "text-muted-foreground"}`}>{b.value}</span>
          </span>
        ))}
      </span>
    </Link>
  );
}
