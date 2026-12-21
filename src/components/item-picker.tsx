"use client";

import { useQuery } from "@tanstack/react-query";
import { Package, Plus, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveItem } from "@/app/(app)/items/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PickedItem } from "@/lib/items-data";
import { roundQty } from "@/lib/money";
import { errorText } from "@/lib/user-error";
import { useMoney } from "@/components/app/company-context";

export type { PickedItem };

/** An item just added from a line, as the line takes it: nothing known but its name. */
export function newItem(r: { id: number; sku: string }, name: string, kind: "goods" | "service"): PickedItem {
  const unit = kind === "service" ? "job" : "pcs";
  return { id: r.id, sku: r.sku, name, description: "", unit, kind, brand: "", partNumber: "", salePrice: null, purchasePrice: null, taxCode: "SR", trackStock: false, trackSerials: false, onHand: 0, units: [{ name: unit, per: 1, salePrice: null, purchasePrice: null }], exact: true, scanned: null };
}

/** Text that can only be a code: no spaces, with digits. What a barcode scanner types before its Enter. */
export const looksScanned = (s: string) => /^\S{4,80}$/.test(s) && /\d/.test(s);

/** The one item with exactly this code, part number or barcode; null when there is none, or more than one. */
export async function itemOfCode(code: string): Promise<PickedItem | null> {
  const r = await fetch(`/api/items/search?q=${encodeURIComponent(code)}`);
  if (!r.ok) return null;
  const hits = ((await r.json()) as { items: PickedItem[] }).items.filter((i) => i.exact);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * The item button at the start of a document line: search the item list by SKU, part number, barcode, name or brand and pick
 * one; the line takes its name, price, unit and VAT code (the form decides which). Typing a line by hand still works.
 * `kind` is what a quick "add as new item" makes.
 */
export function ItemPickButton({ onPick, kind = "goods", label = "Pick an item" }: { onPick: (item: PickedItem) => void; kind?: "goods" | "service"; label?: string }) {
  const { money } = useMoney();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [adding, startAdd] = useTransition();
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const hits = useQuery<{ items: PickedItem[] }>({
    queryKey: ["item-picker", debounced],
    queryFn: () => fetch(`/api/items/search?q=${encodeURIComponent(debounced)}`).then((r) => r.json()),
    enabled: open && debounced.length >= 1,
  });
  const pick = (it: PickedItem) => {
    onPick(it);
    setOpen(false);
  };
  const items = hits.data?.items ?? [];
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        // every time it opens it starts empty: no search left over from the last line
        if (o) {
          setQ("");
          setDebounced("");
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} />}>
        <Package />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={async (e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const code = e.currentTarget.value.trim();
            const it = looksScanned(code) ? await itemOfCode(code).catch(() => null) : null;
            if (it) pick(it);
          }}
          placeholder="Code, barcode or name…"
          autoComplete="off"
          aria-label="Search items"
        />
        <div className="mt-1 grid max-h-72 overflow-y-auto">
          {items.map((it) => (
            <button key={it.id} type="button" className="grid gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => pick(it)}>
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{it.name}</span>
                {it.salePrice != null && <span className="shrink-0 text-xs tabular-nums">{money(it.salePrice)}</span>}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[it.sku, it.partNumber, it.brand, it.trackStock ? `${it.onHand} ${it.unit} in stock` : it.kind === "service" ? "service" : ""].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
          {debounced && hits.data && !items.length && <p className="px-2 py-1.5 text-xs text-muted-foreground">No item matches “{debounced}”.</p>}
          {debounced.length >= 2 && hits.data && !items.some((i) => i.name.toLowerCase() === debounced.toLowerCase()) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-start"
              pending={adding}
              onClick={() =>
                startAdd(async () => {
                  try {
                    const r = await saveItem({ name: debounced, kind });
                    pick(newItem(r, debounced, kind));
                    toast.success(`Item ${r.sku} added`);
                  } catch (e) {
                    toast.error(errorText(e));
                  }
                })
              }
            >
              <Plus /> Add “{debounced}” as a new item
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Shows that a line is linked to an item (its SKU); the cross unlinks it and leaves the line as typed. */
export function ItemChip({ sku, onClear }: { sku: string; onClear?: () => void }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded border bg-muted/50 pl-1.5 font-mono text-[11px] text-muted-foreground" title="Linked to this item">
      {sku}
      {onClear ? (
        <button type="button" className="grid size-4 place-items-center rounded hover:bg-muted" aria-label={`Unlink ${sku}`} onClick={onClear}>
          <X className="size-3" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </span>
  );
}

/** Serial numbers typed one per line (or separated by commas or semicolons). */
export const serialList = (s: string) =>
  s
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The serial numbers of a line whose item keeps them: one per unit, typed or scanned one per line. The count must equal
 * the quantity before the document saves (the server checks it too).
 */
export function SerialsField({ qty, value, onChange, label = "Serial numbers" }: { qty: number; value: string; onChange: (v: string) => void; label?: string }) {
  const need = Number.isFinite(qty) && qty > 0 ? roundQty(qty) : 0;
  const typed = serialList(value).length;
  if (!need) return null;
  return (
    <div className="grid gap-0.5">
      <textarea
        rows={Math.min(4, Math.max(1, need))}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`${label}, one per line`}
        aria-label={label}
        className="w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <span className={`text-xs ${typed === need ? "text-muted-foreground" : "text-warning-fg"}`}>
        {typed} of {need} serial number{need === 1 ? "" : "s"}
      </span>
    </div>
  );
}

/**
 * How a sales line is supplied, in a word under it: from stock (and whether there is enough), bought for this sale (an item
 * not kept in stock), typed by hand, or a service. Selling before buying, a short or typed line waits for a bill.
 */
export function SupplyChip({ line, qty, moves, sellFirst }: {
  line: { itemId: number | null; lineKind: "product" | "service"; description: string; stock?: { trackStock: boolean; onHand: number; unit: string } | null };
  /** The quantity in the item's own unit. */
  qty: number;
  /** Stock moves on this date (stock has started). */
  moves: boolean;
  sellFirst: boolean;
}) {
  const chip = (variant: "success" | "warning" | "danger" | "info" | "neutral", text: string, title: string) => (
    <Badge variant={variant} className="h-5 px-1.5 text-[11px] font-normal" title={title}>
      {text}
    </Badge>
  );
  if (!line.itemId) {
    if (!line.description.trim()) return null;
    if (line.lineKind === "service") return chip("neutral", "Service", "Work, a fee or a delivery: nothing to buy or keep.");
    return sellFirst ? chip("warning", "Typed: not in items", "Pick the item, or add it as one before the invoice goes out, so its bill can be matched.") : chip("neutral", "Typed", "Typed by hand: not an item, so no stock moves for it.");
  }
  if (line.lineKind === "service" || !line.stock) return null;
  const { trackStock, onHand, unit } = line.stock;
  if (!trackStock) return chip("info", "Buy for this sale", "Not kept in stock: it waits for the supplier's bill.");
  if (!moves) return null;
  if (qty <= onHand) return chip("success", `In stock ${roundQty(onHand)}`, `${roundQty(onHand)} ${unit} on hand`);
  const short = roundQty(qty - Math.max(onHand, 0));
  return sellFirst
    ? chip("warning", `Short ${short}: waits for a bill`, `${roundQty(Math.max(onHand, 0))} ${unit} on hand. The next bill of this item fills the rest.`)
    : chip("danger", `Only ${roundQty(Math.max(onHand, 0))} ${unit} in stock`, "This company sells from stock only.");
}
