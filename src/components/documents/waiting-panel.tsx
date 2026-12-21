"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { waitingToBill, type WaitingToBill } from "@/app/(app)/bills/waiting-actions";
import { useMoney } from "@/components/app/company-context";
import { SidePanel } from "@/components/app/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { roundQty } from "@/lib/money";

/**
 * The sold lines still waiting for a supplier's bill, beside the bill being entered: tick the ones this supplier's
 * invoice covers and they come in as lines, each tied to the sale it was bought for. Items already in stock and lines
 * a bill already covers are never listed. The page stays usable while it is open. Draw it only while it is open.
 */
export function WaitingPanel({ open, onClose, onAdd, taken, tick }: { open: boolean; onClose: () => void; onAdd: (lines: WaitingToBill[]) => void; /** Sale lines already on this bill. */ taken: ReadonlySet<number>; /** An invoice whose lines start ticked (the bill was started from it). */ tick?: number }) {
  const { money } = useMoney();
  const [q, setQ] = useState("");
  /** What was ticked or unticked by hand; untouched, the lines of `tick` start ticked. The panel is drawn afresh at each opening. */
  const [marks, setMarks] = useState<ReadonlyMap<number, boolean>>(new Map());
  const isPicked = (l: WaitingToBill) => marks.get(l.invoiceItemId) ?? l.invoiceId === tick;
  const data = useQuery({ queryKey: ["waiting-to-bill"], queryFn: () => waitingToBill(), enabled: open, staleTime: 0 });
  const rows = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (data.data ?? []).filter((l) => !taken.has(l.invoiceItemId) && words.every((w) => [l.description, l.sku, l.customer, l.invoiceNumber].join(" ").toLowerCase().includes(w)));
  }, [data.data, q, taken]);
  const groups = useMemo(() => {
    const m = new Map<number, WaitingToBill[]>();
    for (const l of rows) m.set(l.invoiceId, [...(m.get(l.invoiceId) ?? []), l]);
    return [...m.values()];
  }, [rows]);
  const toggle = (id: number, on: boolean) => setMarks((m) => new Map(m).set(id, on));
  const chosen = rows.filter(isPicked);
  return (
    <SidePanel
      browse
      open={open}
      onClose={onClose}
      title="Sold, waiting for a bill"
      hint="Tick what this supplier's invoice covers. Each line stays tied to its sale."
      footer={
        <>
          <span className="me-auto text-xs text-muted-foreground">{chosen.length ? `${chosen.length} ticked` : `${rows.length} waiting`}</span>
          <Button size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            size="sm"
            disabled={!chosen.length}
            onClick={() => {
              onAdd(chosen);
              onClose();
            }}
          >
            <Plus /> Add {chosen.length || ""} line{chosen.length === 1 ? "" : "s"}
          </Button>
        </>
      }
    >
      <Input aria-label="Find a sold line" className="mb-2 h-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Item, customer or invoice…" />
      {data.isPending ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : data.isError ? (
        <p className="py-6 text-center text-sm text-danger-fg">Could not load the sold lines. Close and open again.</p>
      ) : !groups.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{q ? "Nothing matches." : "Nothing is waiting: every sold line has its bill."}</p>
      ) : (
        <div className="grid gap-3">
          {groups.map((g) => (
            <section key={g[0].invoiceId} className="rounded-lg border">
              <header className="flex items-baseline justify-between gap-2 border-b bg-muted/40 px-2.5 py-1 text-xs">
                <span className="min-w-0 truncate font-medium">
                  {g[0].invoiceNumber} · {g[0].customer}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{g[0].issueDate}</span>
              </header>
              <ul className="divide-y">
                {g.map((l) => (
                  <li key={l.invoiceItemId}>
                    <label className="flex cursor-pointer items-start gap-2 px-2.5 py-1.5 text-sm">
                      <Checkbox className="mt-0.5" checked={isPicked(l)} onCheckedChange={(on) => toggle(l.invoiceItemId, on === true)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{l.description}</span>
                        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          {l.sku && <span>{l.sku}</span>}
                          <span className="tabular-nums">
                            {roundQty(l.qty)} {l.unit}
                          </span>
                          <span className="tabular-nums">sold for {money(l.amount)}</span>
                        </span>
                      </span>
                      <Badge variant={l.kind === "buy" ? "info" : "warning"} className="h-5 shrink-0 px-1.5 text-[11px] font-normal">
                        {l.kind === "buy" ? "Bought for it" : "Sold short"}
                      </Badge>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </SidePanel>
  );
}
