import { cn } from "@/lib/utils";

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short" }).format(d);

/**
 * The Products list's sale column: the sale price, how much it saves (what the site shows as "X% OFF") and whether it
 * runs now, starts later or has ended. Same rule as effectivePrice: started (or no start) and not ended.
 */
export function SaleCell({ listPrice, salePrice, startsAt, endsAt, now }: { listPrice: string | null; salePrice: string | null; startsAt: Date | null; endsAt: Date | null; now: number }) {
  if (!listPrice || !salePrice) return <span className="text-muted-foreground">—</span>;
  const list = Number(listPrice);
  const sale = Number(salePrice);
  const pct = list > 0 && sale < list ? Math.floor(((list - sale) / list) * 100) : 0;
  const later = !!startsAt && startsAt.getTime() > now;
  const ended = !!endsAt && endsAt.getTime() <= now;
  const state = ended ? `Ended ${day(endsAt!)}` : later ? `Starts ${day(startsAt!)}` : endsAt ? `Until ${day(endsAt)}` : "Running";
  return (
    <span className="grid justify-items-end gap-0.5 tabular-nums" title={pct ? `Saves AED ${(list - sale).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : undefined}>
      <span className="inline-flex items-center gap-1">
        <span className={cn("font-medium", !later && !ended ? "text-red-700 dark:text-red-400" : "text-muted-foreground", ended && "line-through")}>AED {sale.toLocaleString("en-US")}</span>
        {pct > 0 && <span className={cn("rounded px-1 text-[0.625rem] font-bold text-white", !later && !ended ? "bg-red-600" : "bg-muted-foreground/60")}>{pct}% OFF</span>}
      </span>
      <span className="text-[0.6875rem] text-muted-foreground">{state}</span>
    </span>
  );
}
