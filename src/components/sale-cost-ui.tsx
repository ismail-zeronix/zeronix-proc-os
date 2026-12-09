import { money, round2 } from "@/lib/quotation";
import type { SaleCost } from "@/lib/sale-cost";
import { COST_STATES, type CostState } from "@/lib/sale-cost-rules";

const TONE: Record<CostState, string> = {
  final: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  part: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  estimated: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  missing: "bg-red-500/15 text-red-700 dark:text-red-300",
  service: "bg-muted text-muted-foreground",
  project: "bg-muted text-muted-foreground",
};

/** Where a sale's cost stands: Final, Part billed, Estimated, No cost. */
export function CostStateChip({ state }: { state: CostState }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONE[state]}`} title={COST_STATES[state].hint}>
      {COST_STATES[state].label}
    </span>
  );
}

function Line({ label, value, strong, bad }: { label: string; value: string; strong?: boolean; bad?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${strong ? "font-medium" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className={`tabular-nums ${bad ? "text-destructive" : ""}`}>{value}</dd>
    </div>
  );
}

/** A sale's cost and profit, the same figures as Profit per sale. A cost we do not know gives no profit, never 100%. */
export function SaleCostLines({ cost: c }: { cost: SaleCost }) {
  const goods = round2(c.stockCost + c.typedCost);
  const guessed = c.state === "estimated" || c.state === "part";
  if (c.state === "project") return <p className="text-xs text-muted-foreground">This invoice is for a project: its costs and profit are on the project.</p>;
  return (
    <div className="grid gap-1">
      {c.mismatch && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs">{c.mismatch}</p>}
      <dl className="grid gap-1">
        {goods !== 0 && <Line label={guessed ? "Cost of goods so far" : "Cost of goods"} value={money(goods)} />}
        {c.direct !== 0 && <Line label="Other costs of this sale" value={money(c.direct)} />}
        {guessed && c.cost != null && <Line label="Estimated cost (from the quote)" value={money(c.cost)} />}
        {c.profit != null ? (
          <Line strong label={guessed ? "Profit, estimated" : "Profit"} value={`${money(c.profit)}${c.margin != null ? ` · ${c.margin}%` : ""}`} bad={c.profit < 0} />
        ) : (
          <p className="text-xs text-muted-foreground">{goods !== 0 ? "Some of the goods have no supplier bill yet, so there is no profit figure." : "No supplier bill yet, so there is no profit figure. Add the bill when it arrives."}</p>
        )}
      </dl>
      {c.partial && c.profit != null && <p className="text-xs text-amber-700 dark:text-amber-400">Some quote lines had no cost, so this profit covers only {money(c.base)} of the sale.</p>}
    </div>
  );
}
