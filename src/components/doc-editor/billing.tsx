"use client";

import { amount } from "@/components/item-picker";
import { Input } from "@/components/ui/input";
import { round2 } from "@/lib/quotation";
import Link from "next/link";
import { Choice } from "./header";
import { num, stageAmount, type Stage } from "./state";
import type { Ed } from "./types";

const Figure = ({ label, value, tone = "" }: { label: string; value: number; tone?: string }) => (
  <span className="whitespace-nowrap">
    <span className="text-muted-foreground">{label}</span> <span className={`font-medium tabular-nums ${tone}`}>{amount(value)}</span>
  </span>
);

/** A new project invoice: what was agreed, invoiced and left, and what this one bills (the whole quote, a part, or its own lines). */
export function ProjectBilling({ ed }: { ed: Ed }) {
  const { s, billing: b } = ed;
  if (!b || ed.p.edit || s.type !== "invoice" || s.kind !== "project" || s.deal?.id !== b.dealId || !(b.agreed > 0)) return null;
  const left = round2(b.agreed - b.invoiced);
  const mode = s.stage ? "part" : s.quote ? "whole" : "own";
  const options = [...(mode === "whole" || (b.quote && !b.quote.started && b.invoiced <= 0) ? [["whole", "Whole quote"] as const] : []), ["part", "Part", "A part of the agreed amount, such as a 50% advance"] as const, ["own", "Own lines"] as const];
  const part = s.stage ? stageAmount(b, s.stage) : 0;
  return (
    <section className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-3 py-2 text-sm" aria-label="Project billing">
      <span className="flex flex-wrap gap-x-4 gap-y-0.5">
        <Figure label="Agreed" value={b.agreed} />
        <Figure label="Invoiced" value={b.invoiced} />
        <Figure label="Left" value={left} tone={left < 0 ? "text-red-600 dark:text-red-400" : ""} />
      </span>
      {b.order ? (
        <span className="text-xs text-muted-foreground">
          <Link href={`/accounts/orders/${b.order.id}`} className="underline">
            Sales order {b.order.number}
          </Link>{" "}
          is open: invoice it there, or cancel it to invoice in parts.
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Choice<string> label="What this invoice bills" value={mode} options={options} onChange={(v) => ed.bill(v as "whole" | "part" | "own")} />
          {s.stage && (
            <>
              <Input aria-label={s.stage.by === "pct" ? "Share of the agreed amount in %" : "Amount before VAT"} inputMode="decimal" className="h-8 w-20 text-right tabular-nums" value={s.stage.value} onChange={(e) => ed.setStage({ ...(s.stage as Stage), value: e.target.value })} />
              <Choice<Stage["by"]>
                label="Share or amount"
                value={s.stage.by}
                options={[["pct", "%"], ["amount", "AED"]] as const}
                onChange={(by) => by !== s.stage!.by && ed.setStage({ by, value: by === "amount" ? String(part || "") : num(s.stage!.value) ? String(round2((part / b.agreed) * 100)) : "" })}
              />
            </>
          )}
        </span>
      )}
    </section>
  );
}
