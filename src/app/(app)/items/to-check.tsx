"use client";

import { Check, Merge } from "lucide-react";
import Link from "next/link";
import { useSave } from "@/components/app/use-save";
import { useCompany } from "@/components/app/company-context";
import { Button } from "@/components/ui/button";
import type { TwinItem } from "@/lib/items-data";
import { checkItem, mergeItem } from "./actions";

export interface ToCheckRow {
  id: number;
  sku: string;
  name: string;
  partNumber: string;
  unit: string;
  onHand: number;
  trackStock: boolean;
  twins: TwinItem[];
}

/**
 * New items made on documents by people who do not look after the items. Each shows the items that are probably the same
 * product: merge it into one of them, or keep it as a new item.
 */
export function ItemsToCheck({ rows }: { rows: ToCheckRow[] }) {
  const { refLabel } = useCompany();
  const [pending, save] = useSave();
  if (!rows.length) return <p className="rounded-xl border bg-card px-4 py-6 text-sm text-muted-foreground">Nothing to check: every new item has been looked at.</p>;
  const stock = (r: { trackStock: boolean; onHand: number; unit: string }) => (r.trackStock ? `${r.onHand} ${r.unit} in stock` : "");
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-1.5 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/items/${r.id}`} className="min-w-0 truncate text-sm font-medium hover:underline">
              {r.name}
            </Link>
            <span className="text-xs text-muted-foreground">{[r.sku, r.partNumber && `${refLabel} ${r.partNumber}`, stock(r)].filter(Boolean).join(" · ")}</span>
            <Button size="xs" variant="outline" className="ms-auto" disabled={pending} onClick={() => save(() => checkItem(r.id), "Kept as a new item")}>
              <Check /> Keep, it is new
            </Button>
          </div>
          {r.twins.length > 0 ? (
            <ul className="grid gap-1 ps-3">
              {r.twins.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="rounded bg-warning-subtle px-1 text-[10px] font-medium text-warning-fg">Same item?</span>
                  <Link href={`/items/${t.id}`} className="min-w-0 truncate hover:underline">
                    {t.name}
                  </Link>
                  <span className="text-muted-foreground">{[t.sku, t.partNumber && `${refLabel} ${t.partNumber}`, stock(t)].filter(Boolean).join(" · ")}</span>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={pending}
                    title={`Every line, stock move and serial of ${r.sku} moves to ${t.sku}; "${r.name}" stays on it as another name`}
                    onClick={() => save(() => mergeItem(t.id, r.id), (m) => `Merged into ${m.sku}`)}
                  >
                    <Merge /> Merge into {t.sku}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ps-3 text-xs text-muted-foreground">No other item looks like it.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
