"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { linesToCopy } from "@/app/(app)/sales/editor-actions";
import { amount } from "@/components/item-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { longDay, money, quoteStatusLabel } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";
import { linesFrom, pastedLines, type DocLine } from "./state";
import type { Ed } from "./types";

/** Rows copied in Excel, shown as they will be added. */
export function PasteDialog({ ed, open, onOpenChange }: { ed: Ed; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <PasteBody ed={ed} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PasteBody({ ed, onDone }: { ed: Ed; onDone: () => void }) {
  const [text, setText] = useState("");
  const rows = pastedLines(text).slice(0, 200);
  const bill = ed.s.type === "bill" || ed.s.type === "po";
  return (
    <>
      <DialogHeader>
        <DialogTitle>Paste from Excel</DialogTitle>
        <DialogDescription>Copy the rows in Excel and paste them here. Columns in this order: description, quantity, {bill ? "unit cost" : "unit price, our cost (optional)"}.</DialogDescription>
      </DialogHeader>
      <Textarea autoFocus aria-label="Rows from Excel" rows={5} className="max-h-40 overflow-y-auto font-mono text-xs!" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste here (Ctrl+V)" />
      {rows.length > 0 && (
        <div className="max-h-60 overflow-y-auto rounded-lg border text-sm">
          {rows.map((r, i) => (
            <div key={i} className="flex gap-3 border-b px-3 py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="tabular-nums">{r.qty}</span>
              <span className="w-24 text-right tabular-nums">{r.price ? amount(Number(r.price)) : "no price"}</span>
            </div>
          ))}
        </div>
      )}
      <DialogFooter>
        <Button
          type="button"
          disabled={!rows.length}
          onClick={() => {
            ed.addMany(rows.map((r) => (bill ? { name: r.name, qty: r.qty, price: r.price } : r)));
            onDone();
          }}
        >
          Add {rows.length || ""} line{rows.length === 1 ? "" : "s"}
        </Button>
      </DialogFooter>
    </>
  );
}

const asLines = async (from: { quoteId?: number; dealId?: number }, taxCode: string): Promise<Partial<DocLine>[]> => linesFrom((await linesToCopy(from)).map((l) => ({ ...l, taxCode })));

/** Bring in the lines of one of the customer's deals, or of another quote of theirs. */
export function ImportDialog({ ed, what, onOpenChange }: { ed: Ed; what: "deal" | "quotes" | null; onOpenChange: (o: boolean) => void }) {
  const [pending, start] = useTransition();
  const { s, info, p } = ed;
  const bring = (from: { quoteId?: number; dealId?: number }, name: string) =>
    start(async () => {
      try {
        const lines = await asLines(from, s.vatPct > 0 ? "SR" : "ZR");
        if (!lines.length) return void toast.error(`${name} has no lines.`);
        ed.addMany(lines);
        toast.success(`Lines of ${name} added`);
        onOpenChange(false);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  const deals = [...(s.deal && !info?.deals.some((d) => d.id === s.deal!.id) ? [{ id: s.deal.id, title: s.deal.title, stageLabel: "This document's deal" }] : []), ...(info?.deals ?? [])];
  const quotes = (info?.quotes ?? []).filter((q) => q.id !== (s.type === "quote" ? p.edit?.id : s.quote?.id));
  return (
    <Dialog open={!!what} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{what === "deal" ? "Import from a deal" : `Other quotes for ${s.company?.name ?? "this customer"}`}</DialogTitle>
          <DialogDescription>{what === "deal" ? "Adds the products worked out on the deal, or on its latest quote." : "Open one to compare, or add its lines here."}</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto rounded-lg border text-sm">
          {what === "deal" &&
            deals.map((d) => (
              <div key={d.id} className="flex items-center gap-3 border-b px-3 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{d.title}</span>
                  <span className="text-xs text-muted-foreground">{d.stageLabel}</span>
                </span>
                <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => bring({ dealId: d.id }, d.title)}>
                  Add its lines
                </Button>
              </div>
            ))}
          {what === "quotes" &&
            quotes.map((q) => (
              <div key={q.id} className="flex items-center gap-3 border-b px-3 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <a href={`${p.base}/quotes/${q.id}`} target="_blank" rel="noreferrer" className="font-mono font-medium hover:underline">
                    {q.number}
                  </a>
                  <span className="block text-xs text-muted-foreground">
                    {longDay(q.date)} · {quoteStatusLabel(q.status)}
                  </span>
                </span>
                <span className="tabular-nums">{money(q.total)}</span>
                <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => bring({ quoteId: q.id }, q.number)}>
                  Add its lines
                </Button>
              </div>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
