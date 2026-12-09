"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Package, PackageCheck, PackagePlus, Plus, Search, Unlink, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { saveItem } from "@/app/(app)/sales/items/item-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PickedItem } from "@/lib/items-data";
import { errorText } from "@/lib/user-error";

export type { PickedItem };

/** A number as money without the currency (the column says AED). */
export const amount = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** A key on the keyboard, as shown in hints. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-mono text-[10px] font-medium text-muted-foreground">{children}</kbd>;
}

/** How much of an item is in stock, coloured: none (red), at or under its reorder level (amber), enough (green). */
export function StockBadge({ item, className = "" }: { item: Pick<PickedItem, "trackStock" | "onHand" | "unit" | "kind"> & { reorderLevel?: number | null }; className?: string }) {
  if (!item.trackStock) return <span className={`text-xs text-muted-foreground ${className}`}>{item.kind === "service" ? "Service" : "No stock kept"}</span>;
  const low = item.reorderLevel != null && item.onHand <= item.reorderLevel;
  const tone = item.onHand <= 0 ? "bg-red-500/10 text-red-700 dark:text-red-400" : low ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  return (
    <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium tabular-nums ${tone} ${className}`}>
      {item.onHand.toLocaleString("en-US", { maximumFractionDigits: 2 })} {item.unit}
    </span>
  );
}

/** The margin of a price over a cost, as a percentage of the price (what we keep of each dirham sold). */
export function marginPct(price: number, cost: number | null | undefined): number | null {
  if (!(price > 0) || cost == null || !(cost > 0)) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

type Mode = "sale" | "purchase";

/**
 * The item list as a wide window: search by SKU, part number, name, brand or category (or just browse), with what is in
 * stock, what it costs and what it sells for. Arrow keys move, Enter picks, Shift+Enter picks and stays open for the
 * next line. "New item" adds one without leaving the document: goods keep stock by default, serial numbers stay optional.
 * `mode` decides which price leads: the sale price (sales documents) or the last cost (bills).
 */
export function ItemPickerDialog({
  open,
  onOpenChange,
  onPick,
  kind = "goods",
  allowNew = true,
  mode = "sale",
  multi = false,
  initialQuery = "",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** `more`: picked with Shift+Enter, the window stays open for another line. */
  onPick: (item: PickedItem, more: boolean) => void;
  kind?: "goods" | "service";
  allowNew?: boolean;
  mode?: Mode;
  /** Shift+Enter adds and stays open (documents with many lines). */
  multi?: boolean;
  /** What the search starts with, e.g. the text of a typed line being linked to an item. */
  initialQuery?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(44rem,calc(100dvh-2rem))] flex-col gap-3 sm:max-w-[min(72rem,calc(100%-2rem))]">
        {/* the body mounts fresh on every open: no search left over from the last line */}
        <PickerBody onClose={() => onOpenChange(false)} onPick={onPick} kind={kind} allowNew={allowNew} mode={mode} multi={multi} initialQuery={initialQuery} />
      </DialogContent>
    </Dialog>
  );
}

function PickerBody({ onClose, onPick, kind, allowNew, mode, multi, initialQuery }: { onClose: () => void; onPick: (item: PickedItem, more: boolean) => void; kind: "goods" | "service"; allowNew: boolean; mode: Mode; multi: boolean; initialQuery: string }) {
  const [q, setQ] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [active, setActive] = useState(0);
  const [inStock, setInStock] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const listRef = useRef<HTMLTableSectionElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 150);
    return () => clearTimeout(t);
  }, [q]);
  const hits = useQuery<{ items: PickedItem[] }>({
    queryKey: ["item-picker", debounced],
    queryFn: () => fetch(`/api/items/search?q=${encodeURIComponent(debounced)}`).then((r) => r.json()),
    // stock and prices change all day: read them fresh each time the list opens
    staleTime: 0,
    refetchOnMount: "always",
  });
  const all = hits.data?.items ?? [];
  const items = inStock ? all.filter((i) => i.trackStock && i.onHand > 0) : all;
  // the highlighted row, kept inside the list as it changes
  const act = Math.min(active, Math.max(items.length - 1, 0));
  const costs = all.some((i) => i.purchasePrice != null || i.avgCost != null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${act}"]`)?.scrollIntoView({ block: "nearest" });
  }, [act]);

  const pick = (it: PickedItem, more: boolean) => {
    onPick(it, more && multi);
    if (more && multi) {
      setAdded((n) => n + 1);
      setQ("");
      searchRef.current?.focus();
      return;
    }
    onClose();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (adding) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(act + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(act - 1, 0));
    } else if (e.key === "Enter" && items[act]) {
      e.preventDefault();
      pick(items[act], e.shiftKey);
    } else if (e.altKey && (e.key === "n" || e.key === "N") && allowNew) {
      e.preventDefault();
      setAdding(true);
    }
  };
  const exact = items.some((i) => i.name.toLowerCase() === debounced.toLowerCase());

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" onKeyDown={onKey}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {adding && (
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Back to the list" onClick={() => setAdding(false)}>
                <ArrowLeft />
              </Button>
            )}
            {adding ? "New item" : "Pick an item"}
            {added > 0 && <span className="text-xs font-normal text-muted-foreground">· {added} added</span>}
          </DialogTitle>
          <DialogDescription>{adding ? "Added to Items and to this line. Goods keep stock; serial numbers can be typed on the line, they are optional." : "Search by SKU, part number, name, brand or category, or scroll the list."}</DialogDescription>
        </DialogHeader>

        {adding ? (
          <NewItemForm
            name={q.trim()}
            kind={kind}
            mode={mode}
            onCancel={() => setAdding(false)}
            onSaved={(it) => {
              toast.success(`Item ${it.sku} added`);
              setAdding(false);
              pick(it, false);
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 basis-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input ref={searchRef} autoFocus value={q} onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }} placeholder="SKU, part number, name, brand or category…" autoComplete="off" aria-label="Search items" className="pl-8" />
              </div>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" className="size-3.5 accent-primary" checked={inStock} onChange={(e) => {
                    setInStock(e.target.checked);
                    setActive(0);
                  }} /> In stock only
              </label>
              {allowNew && (
                <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)} title="Alt+N">
                  <PackagePlus /> New item
                </Button>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="sticky top-0 z-10 bg-muted/80 text-xs text-muted-foreground backdrop-blur">
                  <tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-medium">
                    <th>Item</th>
                    <th>Category</th>
                    <th className="!text-right">In stock</th>
                    {costs && <th className="!text-right">Avg cost</th>}
                    {costs && <th className="!text-right">Last cost</th>}
                    <th className="!text-right">Sale price</th>
                    {costs && mode === "sale" && <th className="!text-right">Margin</th>}
                  </tr>
                </thead>
                <tbody ref={listRef}>
                  {items.map((it, i) => {
                    const m = marginPct(it.salePrice ?? 0, it.avgCost || it.purchasePrice);
                    return (
                      <tr
                        key={it.id}
                        data-row={i}
                        aria-selected={i === act}
                        onMouseMove={() => setActive(i)}
                        onClick={(e) => pick(it, e.shiftKey)}
                        className={`cursor-pointer border-t align-top [&>td]:px-2 [&>td]:py-1.5 ${i === act ? "bg-primary/10" : "hover:bg-muted/50"}`}
                      >
                        <td className="max-w-[26rem]">
                          <div className="truncate font-medium">{it.name}</div>
                          <div className="truncate text-xs text-muted-foreground">{[it.sku, it.partNumber, it.brand].filter(Boolean).join(" · ")}</div>
                        </td>
                        <td className="text-xs text-muted-foreground">{it.categoryName ?? ""}</td>
                        <td className="text-right">
                          <StockBadge item={it} />
                        </td>
                        {costs && <td className={`text-right tabular-nums ${mode === "purchase" ? "" : "text-muted-foreground"}`}>{it.avgCost ? amount(it.avgCost) : ""}</td>}
                        {costs && <td className={`text-right tabular-nums ${mode === "purchase" ? "font-medium" : "text-muted-foreground"}`}>{amount(it.purchasePrice)}</td>}
                        <td className={`text-right tabular-nums ${mode === "sale" ? "font-medium" : "text-muted-foreground"}`}>{amount(it.salePrice)}</td>
                        {costs && mode === "sale" && <td className={`text-right text-xs tabular-nums ${m != null && m < 5 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>{m != null ? `${m}%` : ""}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {hits.isFetching && !hits.data && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading items…</p>}
              {hits.data && !items.length && (
                <div className="grid justify-items-center gap-2 px-3 py-8 text-center text-sm text-muted-foreground">
                  {debounced ? <p>No item matches “{debounced}”.</p> : <p>{inStock ? "Nothing is in stock." : "No items yet."}</p>}
                  {allowNew && (
                    <Button type="button" size="sm" onClick={() => setAdding(true)}>
                      <Plus /> Add {debounced && !exact ? `“${debounced}”` : "an item"}
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> move
              </span>
              <span className="inline-flex items-center gap-1">
                <Kbd>Enter</Kbd> pick
              </span>
              {multi && (
                <span className="inline-flex items-center gap-1">
                  <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> pick and add another
                </span>
              )}
              {allowNew && (
                <span className="inline-flex items-center gap-1">
                  <Kbd>Alt</Kbd>+<Kbd>N</Kbd> new item
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Kbd>Esc</Kbd> close
              </span>
              <span className="ml-auto">{items.length ? `${items.length} shown` : ""}</span>
            </div>
          </>
        )}
    </div>
  );
}

/** "New item" inside the picker: the few things a line needs; the rest is filled in later in Items. */
function NewItemForm({ name, kind: startKind, mode, onCancel, onSaved }: { name: string; kind: "goods" | "service"; mode: Mode; onCancel: () => void; onSaved: (it: PickedItem) => void }) {
  const [pending, start] = useTransition();
  const queries = useQueryClient();
  const [f, setF] = useState({ name, kind: startKind, sku: "", brand: "", partNumber: "", unit: startKind === "service" ? "job" : "pcs", salePrice: "", purchasePrice: "", taxCode: "SR" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const price = (s: string) => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));
  const save = () =>
    start(async () => {
      try {
        const salePrice = price(f.salePrice);
        const purchasePrice = price(f.purchasePrice);
        if ((salePrice != null && !Number.isFinite(salePrice)) || (purchasePrice != null && !Number.isFinite(purchasePrice))) throw new Error("Prices must be numbers.");
        const r = await saveItem({ name: f.name, kind: f.kind, sku: f.sku, brand: f.brand, partNumber: f.partNumber, unit: f.unit, salePrice, purchasePrice, taxCode: f.taxCode as "SR" });
        // the next search shows it
        void queries.invalidateQueries({ queryKey: ["item-picker"] });
        onSaved({ id: r.id, sku: r.sku, name: f.name.trim(), description: "", unit: r.unit, kind: r.kind, brand: f.brand.trim(), partNumber: f.partNumber.trim(), salePrice, purchasePrice, taxCode: f.taxCode, trackStock: r.trackStock, trackSerials: r.trackSerials, onHand: 0, avgCost: null, reorderLevel: null, categoryName: null });
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <form
      className="grid content-start gap-3 overflow-y-auto"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1.5 sm:col-span-3">
          <Label htmlFor="ni-name">Name</Label>
          <Input id="ni-name" autoFocus value={f.name} onChange={set("name")} maxLength={200} placeholder="e.g. HP ProBook 450 G10, i5-1335U, 16GB, 512GB" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-kind">Type</Label>
          <NativeSelect id="ni-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "goods" | "service", unit: e.target.value === "service" ? "job" : "pcs" })}>
            <NativeSelectOption value="goods">Goods (keeps stock)</NativeSelectOption>
            <NativeSelectOption value="service">Service</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-sku">SKU</Label>
          <Input id="ni-sku" value={f.sku} onChange={set("sku")} maxLength={40} placeholder="Blank = next ITM number" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-part">Part number</Label>
          <Input id="ni-part" value={f.partNumber} onChange={set("partNumber")} maxLength={80} placeholder="Optional" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-brand">Brand</Label>
          <Input id="ni-brand" value={f.brand} onChange={set("brand")} maxLength={80} placeholder="Optional" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-unit">Unit</Label>
          <Input id="ni-unit" value={f.unit} onChange={set("unit")} maxLength={20} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-sale">Sale price (AED, before VAT)</Label>
          <Input id="ni-sale" inputMode="decimal" className="text-right" value={f.salePrice} onChange={set("salePrice")} placeholder={mode === "sale" ? "Fills the line" : "Optional"} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-cost">Cost (AED, before VAT)</Label>
          <Input id="ni-cost" inputMode="decimal" className="text-right" value={f.purchasePrice} onChange={set("purchasePrice")} placeholder={mode === "purchase" ? "Fills the line" : "Optional"} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ni-vat">VAT</Label>
          <NativeSelect id="ni-vat" value={f.taxCode} onChange={set("taxCode")}>
            <NativeSelectOption value="SR">Standard 5%</NativeSelectOption>
            <NativeSelectOption value="ZR">Zero-rated</NativeSelectOption>
            <NativeSelectOption value="EX">Exempt</NativeSelectOption>
            <NativeSelectOption value="OS">Out of scope</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{f.kind === "goods" ? "Goods keep stock automatically: a bill adds them, an invoice takes them out. Category, photos and the rest can be added later in Items." : "A service keeps no stock."}</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" pending={pending} disabled={f.name.trim().length < 2} data-dialog-save>
          <Plus /> Add and use on this line
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * The item button at the start of a document line: opens the item list (ItemPickerDialog). The line takes the item's
 * name, price, unit and VAT code (the form decides which). Typing a line by hand still works. `kind` is what "New item"
 * starts as; `allowNew` false leaves it out (an invoice sells existing items only while selling short is blocked). With
 * `text` the button is a full-width "search items" box instead of an icon.
 */
export function ItemPickButton({ onPick, kind = "goods", label = "Pick an item", allowNew = true, text, mode = "sale" }: { onPick: (item: PickedItem) => void; kind?: "goods" | "service"; label?: string; allowNew?: boolean; text?: string; mode?: Mode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {text ? (
        <Button type="button" variant="outline" className="w-full min-w-0 justify-start font-normal text-muted-foreground" aria-label={label} onClick={() => setOpen(true)}>
          <Package /> <span className="truncate">{text}</span>
        </Button>
      ) : (
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => setOpen(true)}>
          <Package />
        </Button>
      )}
      <ItemPickerDialog open={open} onOpenChange={setOpen} onPick={(it) => onPick(it)} kind={kind} allowNew={allowNew} mode={mode} />
    </>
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

/**
 * The button at the start of a document line, showing what the line is: an item from the list (a ticked box), a typed
 * line (a box with a plus) or a service (a spanner). A typed line with no other choice picks an item at once; otherwise
 * it opens a small card with the item's SKU, stock and cost (`details`) and the line's choices: change or unlink the
 * item, product or service, more (`actions`). None of this is shown under the line itself, so a line stays one row.
 * It is left out of the Tab order (Tab goes from field to field); F2 picks or changes the line's item from the keyboard.
 */
export function LineItemButton({
  sku,
  service = false,
  onPick,
  onUnlink,
  details,
  kindSwitch = null,
  actions,
}: {
  sku: string | null;
  service?: boolean;
  onPick: () => void;
  onUnlink?: () => void;
  details?: ReactNode;
  kindSwitch?: { value: "product" | "service"; onChange: (k: "product" | "service") => void } | null;
  /** More choices, each closing the card when used (closes it: the function given). */
  actions?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon = sku ? PackageCheck : service ? Wrench : PackagePlus;
  const icon = <Icon className={sku ? "text-primary" : "text-muted-foreground"} />;
  if (!sku && !details && !kindSwitch && !actions)
    return (
      <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} aria-label="Pick an item" title="Pick an item (F2)" onClick={onPick}>
        {icon}
      </Button>
    );
  const close = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} aria-label={sku ? `Item ${sku}: stock, cost and choices` : "Line choices"} title={sku ? `${sku}: stock, cost, change or unlink` : "Pick an item, product or service"} />}>{icon}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2.5">
        {(sku || details) && (
          <div className="grid gap-1.5">
            {sku && (
              <div className="flex items-center gap-2">
                <ItemChip sku={sku} />
                <span className="text-xs text-muted-foreground">Linked item</span>
              </div>
            )}
            {details}
          </div>
        )}
        {kindSwitch && (
          <div className="grid gap-1">
            <span className="text-xs text-muted-foreground">Line type</span>
            <div className="grid grid-cols-2 rounded-lg bg-muted p-0.5 text-sm" role="radiogroup" aria-label="Line type">
              {(["product", "service"] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={kindSwitch.value === k} onClick={() => kindSwitch.onChange(k)} className={`rounded-md px-2 py-1 font-medium ${kindSwitch.value === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                  {k === "product" ? "Product" : "Service"}
                </button>
              ))}
            </div>
          </div>
        )}
        {actions?.(close)}
        <div className="flex flex-wrap gap-1.5 border-t pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              close();
              onPick();
            }}
          >
            <PackagePlus /> {sku ? "Change item" : "Pick an item"} <Kbd>F2</Kbd>
          </Button>
          {sku && onUnlink && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              title="Keep the text, drop the link to the item"
              onClick={() => {
                close();
                onUnlink();
              }}
            >
              <Unlink /> Unlink
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Serial numbers typed one per line (or separated by commas or semicolons). */
export const serialList = (s: string) =>
  s
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The serial numbers of a stock line, typed or scanned one per line. Optional: any number up to the quantity (the server
 * refuses more). Folded away behind a link until opened, unless the item usually has them (`open`) or some are typed.
 */
export function SerialsField({ qty, value, onChange, label = "Serial numbers", open: startOpen = false }: { qty: number; value: string; onChange: (v: string) => void; label?: string; open?: boolean }) {
  const [open, setOpen] = useState(startOpen || !!value.trim());
  const need = Number.isFinite(qty) && qty > 0 ? Math.round(qty * 100) / 100 : 0;
  const typed = serialList(value).length;
  if (!need) return null;
  if (!open)
    return (
      <button type="button" className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setOpen(true)}>
        + {label} (optional)
      </button>
    );
  return (
    <div className="grid gap-0.5">
      <textarea
        rows={Math.min(4, Math.max(1, need))}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`${label}, one per line (optional)`}
        aria-label={label}
        className="w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <span className={`text-xs ${typed > need ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
        {typed} of {need} serial number{need === 1 ? "" : "s"}
        {typed > need ? ": more than the quantity" : typed < need && typed > 0 ? " (the rest can stay blank)" : ""}
      </span>
    </div>
  );
}

/** "Only 2 in stock" under a sales line when stock has started and the line asks for more than is on hand. */
export function ShortageNote({ qty, onHand, unit }: { qty: number; onHand: number; unit: string }) {
  if (!(qty > onHand)) return null;
  return (
    <span className="text-xs text-amber-600 dark:text-amber-400">
      Only {Math.max(onHand, 0)} {unit} in stock
    </span>
  );
}
