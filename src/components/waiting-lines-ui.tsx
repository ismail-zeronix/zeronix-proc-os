"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { setNoCost } from "@/app/(app)/accounts/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { longDay, money } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";
import type { WaitingLine } from "@/lib/waiting-lines";

/** "Waiting for a bill": tick the sold goods a supplier bill covers. The sale the bill is for comes first. */
export function WaitingLinesDialog({ open, onOpenChange, lines, sale, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; lines: WaitingLine[]; sale: string; /** False keeps the window open. */ onAdd: (picked: WaitingLine[]) => boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(40rem,calc(100dvh-2rem))] flex-col gap-3 sm:max-w-2xl">
        {/* mounts fresh on every open: no ticks left over */}
        <Body lines={lines} sale={sale} onAdd={(p) => onAdd(p) && onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Body({ lines, sale, onAdd }: { lines: WaitingLine[]; sale: string; onAdd: (picked: WaitingLine[]) => void }) {
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const by = new Map<string, WaitingLine[]>();
    for (const l of lines) {
      const text = `${l.number} ${l.customer} ${l.description} ${l.sku ?? ""}`.toLowerCase();
      if (words.every((w) => text.includes(w))) by.set(l.number, [...(by.get(l.number) ?? []), l]);
    }
    return [...by.values()].sort((a, b) => Number(b[0].sale === sale) - Number(a[0].sale === sale));
  }, [lines, q, sale]);
  const toggle = (key: string) => setTicked((t) => (t.includes(key) ? t.filter((k) => k !== key) : [...t, key]));
  return (
    <>
      <DialogHeader>
        <DialogTitle>Waiting for a bill</DialogTitle>
        <DialogDescription>Goods you sold or promised that have no supplier bill. Tick what this bill covers; change the quantity afterwards if only part of it came.</DialogDescription>
      </DialogHeader>
      <Input autoFocus aria-label="Search sold goods" placeholder="Product, customer or invoice no." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
        {groups.map((g) => (
          <div key={g[0].number} className="border-b last:border-b-0">
            <div className="flex flex-wrap gap-x-2 bg-muted/50 px-3 py-1.5 text-xs">
              <span className="font-mono font-medium">{g[0].number}</span>
              <span className="min-w-0 truncate">{g[0].customer}</span>
              <span className="ml-auto text-muted-foreground">
                {longDay(g[0].date)}
                {g[0].invoiceId ? "" : " · not invoiced yet"}
              </span>
            </div>
            {g.map((l) => (
              <label key={l.key} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/40">
                <input type="checkbox" className="size-4 shrink-0" checked={ticked.includes(l.key)} onChange={() => toggle(l.key)} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2">{l.description}</span>
                  {l.sku && <span className="font-mono text-xs text-muted-foreground">{l.sku}</span>}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {l.qty}
                  {l.estCost != null && <span className="block text-xs text-muted-foreground">est. {money(l.estCost)} each</span>}
                </span>
              </label>
            ))}
          </div>
        ))}
        {!groups.length && <p className="p-6 text-center text-sm text-muted-foreground">{lines.length ? "Nothing matches." : "Every sold line has its bill."}</p>}
      </div>
      <DialogFooter>
        <Button type="button" disabled={!ticked.length} onClick={() => onAdd(lines.filter((l) => ticked.includes(l.key)))}>
          Add {ticked.length || ""} {ticked.length === 1 ? "line" : "lines"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** "No bill will come": the line needs no supplier bill (own work, a fee, a gift), so the sale stops waiting for it. */
export function NoBillButton({ invoiceId, lineId, description }: { invoiceId: number; lineId: number; description: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      pending={pending}
      className="ml-auto shrink-0 text-muted-foreground"
      title="For a fee, a discount or your own work: the line then counts as having no cost"
      onClick={() => {
        if (!confirm(`No supplier bill will ever come for "${description}"? It will count as having no cost, so all of its price is profit.`)) return;
        start(async () => {
          try {
            await setNoCost(invoiceId, lineId);
            toast.success("Marked: no supplier bill");
            router.refresh();
          } catch (e) {
            toast.error(errorText(e));
          }
        });
      }}
    >
      No bill will come
    </Button>
  );
}
