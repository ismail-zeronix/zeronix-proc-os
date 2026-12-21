"use client";

import { SearchSelect } from "@/components/search-select";
import { FolderTree, MoreHorizontal, Pencil, Plus, Power, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ItemUnit } from "@/lib/item-units";
import { defaultUnit, type ItemKind, type ItemsHave } from "@/lib/items";
import { exact } from "@/lib/money";
import { errorText } from "@/lib/user-error";
import { addStarterCategories, deleteCategory, deleteItem, saveCategory, saveItem, setItemActive } from "./actions";
import { unitsOf, useBook, useCompany, useLists, useVat } from "@/components/app/company-context";
import { salesCodes, taxCodeOptions } from "@/lib/tax/doc-tax";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string, after?: (r: unknown) => void) =>
    start(async () => {
      try {
        const r = await fn();
        toast.success(ok);
        after?.(r);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}


export interface CategoryOption {
  id: number;
  name: string;
  kind: ItemKind;
  unit: string;
  taxCode: string;
  trackStock: boolean;
  trackSerials: boolean;
  items: number;
}

/** An item as the dialog edits it. */
export interface ItemDraft {
  id?: number;
  sku: string;
  name: string;
  description: string;
  categoryId: number | null;
  brand: string;
  partNumber: string;
  barcode: string;
  unit: string;
  units: ItemUnit[];
  kind: ItemKind;
  trackStock: boolean;
  trackSerials: boolean;
  salePrice: number | null;
  purchasePrice: number | null;
  taxCode: string;
  reorderLevel: number | null;
  notes: string;
  isActive: boolean;
}

const blank = (have: ItemsHave): ItemDraft => {
  const kind: ItemKind = "goods";
  return { sku: "", name: "", description: "", categoryId: null, brand: "", partNumber: "", barcode: "", unit: defaultUnit(kind), units: [], kind, trackStock: have.stock, trackSerials: false, salePrice: null, purchasePrice: null, taxCode: "SR", reorderLevel: null, notes: "", isActive: true };
};

const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
const text = (n: number | null) => (n == null ? "" : String(n));

/** A bigger unit as it is typed. */
type UnitRow = { key: number; name: string; per: string; sale: string; purchase: string; barcode: string };
let rowKey = 0;
const unitRow = (u?: ItemUnit): UnitRow => ({ key: ++rowKey, name: u?.name ?? "", per: u ? String(u.per) : "", sale: text(u?.salePrice ?? null), purchase: text(u?.purchasePrice ?? null), barcode: u?.barcode ?? "" });

/**
 * The bigger units of an item: a carton of 24, a pallet of 40 cartons. Each with its own price and barcode; an empty price
 * is the item's own times as many, shown in grey.
 */
function UnitRows({ rows, setRows, own, names, sale, purchase, seePrices, seeCosts }: { rows: UnitRow[]; setRows: (r: UnitRow[]) => void; own: string; names: string[]; sale: string; purchase: string; seePrices: boolean; seeCosts: boolean }) {
  const set = (key: number, p: Partial<UnitRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const times = (price: string, per: string) => (price.trim() && Number(per) > 0 && Number.isFinite(Number(price)) ? String(exact(Number(price) * Number(per))) : "");
  return (
    <div className="grid gap-2 rounded-lg border p-2.5 sm:col-span-3">
      <div className="flex items-center justify-between gap-2">
        <span className="grid text-sm leading-tight">
          Bigger units
          <span className="text-xs text-muted-foreground">Sold or bought by the carton too? Stock is always counted in {own || "its own unit"}.</span>
        </span>
        <Button type="button" variant="outline" size="xs" disabled={rows.length >= 8} onClick={() => setRows([...rows, unitRow()])}>
          <Plus /> Unit
        </Button>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-2 items-end gap-1.5 border-t pt-2 sm:flex">
          <label className="grid gap-0.5 text-xs text-muted-foreground sm:w-24">
            Unit
            <Input className="h-7 text-foreground" list="it-big-units" value={r.name} maxLength={20} placeholder="carton" onChange={(e) => set(r.key, { name: e.target.value })} />
          </label>
          <label className="grid gap-0.5 text-xs text-muted-foreground sm:w-18">
            {own || "Pieces"} in it
            <Input className="h-7 text-right text-foreground" inputMode="decimal" value={r.per} placeholder="24" onChange={(e) => set(r.key, { per: e.target.value })} />
          </label>
          {seePrices && (
            <label className="grid gap-0.5 text-xs text-muted-foreground sm:w-24">
              Selling price
              <Input className="h-7 text-right text-foreground" inputMode="decimal" value={r.sale} placeholder={times(sale, r.per)} onChange={(e) => set(r.key, { sale: e.target.value })} />
            </label>
          )}
          {seeCosts && (
            <label className="grid gap-0.5 text-xs text-muted-foreground sm:w-24">
              Purchase price
              <Input className="h-7 text-right text-foreground" inputMode="decimal" value={r.purchase} placeholder={times(purchase, r.per)} onChange={(e) => set(r.key, { purchase: e.target.value })} />
            </label>
          )}
          <label className="grid min-w-0 flex-1 gap-0.5 text-xs text-muted-foreground">
            Barcode
            <Input className="h-7 font-mono text-foreground" value={r.barcode} maxLength={80} onChange={(e) => set(r.key, { barcode: e.target.value })} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
          </label>
          <Button type="button" variant="ghost" size="icon-xs" className="mb-0.5 justify-self-end text-muted-foreground hover:text-destructive" aria-label={`Remove the unit ${r.name}`} title="Remove this unit. Papers that used it keep it." onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      <datalist id="it-big-units">
        {names.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </div>
  );
}

/**
 * Add or change an item. Stock and serial tracking show when the company uses them; the purchase price only to people who
 * may see costs. Without `canSave` the window only shows the item.
 */
export function ItemDialog({ item, categories, have, costs, prices: seesPrices = true, canSave = true, trigger, defaultOpen = false }: { item?: ItemDraft; categories: CategoryOption[]; have: ItemsHave; costs: boolean; prices?: boolean; canSave?: boolean; trigger: React.ReactElement; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const lists = useLists();
  const { refLabel } = useCompany();
  const book = useBook();
  const vat = useVat();
  // the VAT codes of the company's country; a company that is not registered is not asked, the item keeps the usual code
  const VAT_OPTIONS = taxCodeOptions(salesCodes(book), book);
  // opened from "+ New" (?new=1): once, and the address forgets it
  useEffect(() => {
    if (defaultOpen && location.search.includes("new=1")) history.replaceState(null, "", location.pathname + location.search.replace(/[?&]new=1/, "").replace(/^&/, "?"));
  }, [defaultOpen]);
  const [pending, run] = useRun();
  const start = () => item ?? blank(have);
  const [f, setF] = useState<ItemDraft>(start);
  const [prices, setPrices] = useState({ sale: text(start().salePrice), purchase: text(start().purchasePrice), reorder: text(start().reorderLevel) });
  const [bigger, setBigger] = useState<UnitRow[]>(() => start().units.map(unitRow));
  const goods = f.kind === "goods";
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => setF((x) => ({ ...x, [k]: v }));
  const pickCategory = (id: number | null) => {
    const c = categories.find((x) => x.id === id);
    // a new item takes what its category presets; an existing one only changes category
    if (c && !f.id) setF((x) => ({ ...x, categoryId: id, kind: c.kind, unit: c.unit || defaultUnit(c.kind), taxCode: c.taxCode, trackStock: have.stock && c.kind === "goods" && c.trackStock, trackSerials: have.serials && c.kind === "goods" && c.trackSerials }));
    else set("categoryId", id);
  };
  const units = unitsOf(lists, f.kind);
  // a row left empty is not a unit
  const typedUnits = bigger.filter((r) => r.name.trim() || r.per.trim() || r.barcode.trim());
  const bad = [prices.sale, prices.purchase, prices.reorder, ...typedUnits.flatMap((r) => [r.sale, r.purchase])].some((p) => p.trim() !== "" && !(Number(p) >= 0)) || typedUnits.some((r) => !r.name.trim() || !(Number(r.per) > 1));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // start from the item as it is now, not from what was typed and cancelled last time
        if (o) {
          const s = start();
          setF(s);
          setBigger(s.units.map(unitRow));
          setPrices({ sale: text(s.salePrice), purchase: text(s.purchasePrice), reorder: text(s.reorderLevel) });
        }
        setOpen(o);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{f.id ? `Item ${f.sku}` : "New item"}</DialogTitle>
          <DialogDescription>Pick it on quotes, invoices and bills instead of typing the line.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="it-name">Name</Label>
            <Input id="it-name" value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={200} placeholder={goods ? "e.g. Copper cable 2.5 mm, 100 m" : "e.g. Delivery and installation"} autoFocus />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-sku">SKU</Label>
            <Input id="it-sku" value={f.sku} onChange={(e) => set("sku", e.target.value)} maxLength={40} placeholder="blank = next number" className="font-mono" />
          </div>
          <div className="grid content-start gap-1.5">
              <Label>Kind</Label>
              <div className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="Kind">
                {(["goods", "service"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={f.kind === k}
                    onClick={() => setF((x) => ({ ...x, kind: k, unit: unitsOf(lists, k).includes(x.unit) ? x.unit : (unitsOf(lists, k)[0] ?? defaultUnit(k)), trackStock: k === "goods" && x.trackStock, trackSerials: k === "goods" && x.trackSerials }))}
                    className={`h-7 rounded-md px-3 text-xs font-medium ${f.kind === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}
                  >
                    {k === "goods" ? "Goods" : "Service"}
                  </button>
                ))}
              </div>
            </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-cat">Category</Label>
            <SearchSelect className="w-full" id="it-cat" value={f.categoryId ? String(f.categoryId) : ""} onChange={(e) => pickCategory(e.target.value ? Number(e.target.value) : null)}>
              <NativeSelectOption value="">No category</NativeSelectOption>
              {categories.map((c) => (
                <NativeSelectOption key={c.id} value={String(c.id)}>
                  {c.name}
                </NativeSelectOption>
              ))}
            </SearchSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-unit">Unit</Label>
            <Input id="it-unit" list="it-units" value={f.unit} onChange={(e) => set("unit", e.target.value)} maxLength={20} />
            <datalist id="it-units">
              {units.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          {goods && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="it-brand">Brand</Label>
                <Input id="it-brand" value={f.brand} onChange={(e) => set("brand", e.target.value)} maxLength={80} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="it-pn">{refLabel}</Label>
                <Input id="it-pn" value={f.partNumber} onChange={(e) => set("partNumber", e.target.value)} maxLength={80} className="font-mono" />
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="it-code">Barcode</Label>
            {/* a scanner ends with Enter, which must not save a half-filled form */}
            <Input id="it-code" value={f.barcode} onChange={(e) => set("barcode", e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} maxLength={80} placeholder="Scan or type it" className="font-mono" />
          </div>
          {vat && (
            <div className="grid gap-1.5">
              <Label htmlFor="it-vat">VAT</Label>
              <NativeSelect className="w-full" id="it-vat" value={f.taxCode} onChange={(e) => set("taxCode", e.target.value)}>
                {VAT_OPTIONS.map((o) => (
                  <NativeSelectOption key={o.code} value={o.code}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          )}
          {seesPrices && <div className="grid gap-1.5">
            <Label htmlFor="it-sale">{goods ? "Selling price" : "Rate"}{vat ? " (before VAT)" : ""}</Label>
            <Input id="it-sale" inputMode="decimal" className="text-right" value={prices.sale} onChange={(e) => setPrices({ ...prices, sale: e.target.value })} />
          </div>}
          {costs && (
            <div className="grid gap-1.5">
              <Label htmlFor="it-cost">Purchase price{vat ? " (before VAT)" : ", with any VAT in it"}</Label>
              <Input id="it-cost" inputMode="decimal" className="text-right" value={prices.purchase} onChange={(e) => setPrices({ ...prices, purchase: e.target.value })} />
            </div>
          )}
          {goods && <UnitRows rows={bigger} setRows={setBigger} own={f.unit.trim()} names={units.filter((u) => u !== f.unit)} sale={prices.sale} purchase={prices.purchase} seePrices={seesPrices} seeCosts={costs} />}
          {have.stock && goods && (
            <div className="grid gap-2 rounded-lg border p-2.5 sm:col-span-3">
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={f.trackStock} onCheckedChange={(v) => setF((x) => ({ ...x, trackStock: !!v, trackSerials: !!v && x.trackSerials }))} />
                <span className="grid leading-tight">
                  Track stock
                  <span className="text-xs text-muted-foreground">Bills add to stock, invoices take from it (once stock is started in Settings)</span>
                </span>
              </label>
              {have.serials && <label className="flex items-start gap-2 text-sm aria-disabled:opacity-50" aria-disabled={!f.trackStock}>
                <Checkbox className="mt-0.5" disabled={!f.trackStock} checked={f.trackSerials} onCheckedChange={(v) => set("trackSerials", !!v)} />
                <span className="grid leading-tight">
                  Serial numbers
                  <span className="text-xs text-muted-foreground">Enter them when buying, pick them when selling (warranty lookups)</span>
                </span>
              </label>}
              {f.trackStock && (
                <div className="flex items-center gap-2 text-sm">
                  <Label htmlFor="it-reorder" className="font-normal">
                    Warn when available falls below
                  </Label>
                  <Input id="it-reorder" inputMode="decimal" className="h-7 w-20 text-right" value={prices.reorder} onChange={(e) => setPrices({ ...prices, reorder: e.target.value })} />
                  <span className="text-muted-foreground">{f.unit}</span>
                </div>
              )}
            </div>
          )}
          <div className="grid gap-1.5 sm:col-span-3">
            <Label htmlFor="it-desc">Description on documents</Label>
            <Textarea id="it-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={1000} placeholder="Optional: specs or scope, printed under the name" />
          </div>
        </div>
        {canSave && <DialogFooter>
          <Button
            pending={pending}
            disabled={!f.name.trim() || bad}
            onClick={() =>
              run(
                () =>
                  saveItem({
                    ...f,
                    salePrice: numOrNull(prices.sale),
                    purchasePrice: numOrNull(prices.purchase),
                    reorderLevel: numOrNull(prices.reorder),
                    units: goods ? typedUnits.map((r) => ({ name: r.name, per: Number(r.per), salePrice: numOrNull(r.sale), purchasePrice: numOrNull(r.purchase), barcode: r.barcode })) : [],
                    taxCode: f.taxCode,
                  }),
                f.id ? "Item saved" : "Item added",
                () => setOpen(false),
              )
            }
          >
            {f.id ? "Save" : "Add item"}
          </Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

/** The ⋯ menu of a row: switch off / on, delete (only when no document uses it). */
export function ItemRowMenu({ id, name, active, canDelete }: { id: number; name: string; active: boolean; canDelete: boolean }) {
  const [pending, run] = useRun();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${name}`} disabled={pending} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => run(() => setItemActive(id, !active), active ? "Item switched off" : "Item switched on")}>
          <Power /> {active ? "Switch off" : "Switch on"}
        </DropdownMenuItem>
        {canDelete && <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            if (confirm(`Delete ${name}? Only an item that no document uses can be deleted.`)) run(() => deleteItem(id), "Item deleted");
          }}
        >
          <Trash2 /> Delete
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The categories of the item list, kept from the toolbar: add, rename, delete, or the starter set. */
export function CategoriesPopover({ categories, have, canDelete }: { categories: CategoryOption[]; have: ItemsHave; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, run] = useRun();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setName("");
          setEditing(null);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        <FolderTree /> Categories
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <div className="grid max-h-72 gap-0.5 overflow-y-auto">
          {categories.map((c) =>
            editing?.id === c.id ? (
              <form
                key={c.id}
                className="flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => saveCategory({ ...c, kind: c.kind, taxCode: c.taxCode, name: editing.name }), "Category renamed", () => setEditing(null));
                }}
              >
                <Input className="h-7" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} maxLength={80} />
                <Button size="sm" type="submit" pending={pending}>
                  Save
                </Button>
              </form>
            ) : (
              <div key={c.id} className="group flex items-center gap-1 rounded-md px-1.5 py-1 text-sm hover:bg-muted/60">
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{c.items}</span>
                <Button variant="ghost" size="icon-xs" aria-label={`Rename ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}>
                  <Pencil />
                </Button>
                {canDelete && <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete ${c.name}`}
                  onClick={() => {
                    if (confirm(`Delete the category ${c.name}?${c.items ? ` Its ${c.items} item${c.items === 1 ? "" : "s"} stay, without a category.` : ""}`)) run(() => deleteCategory(c.id), "Category deleted");
                  }}
                >
                  <Trash2 />
                </Button>}
              </div>
            ),
          )}
          {!categories.length && <p className="px-1.5 py-1 text-sm text-muted-foreground">No categories yet.</p>}
        </div>
        <form
          className="flex gap-1 border-t pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveCategory({ name, kind: "goods", trackStock: have.stock }), "Category added", () => setName(""));
          }}
        >
          <Input className="h-8" value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" maxLength={80} aria-label="New category name" />
          <Button size="sm" type="submit" disabled={!name.trim()} pending={pending}>
            <Plus /> Add
          </Button>
        </form>
        {!categories.length && (
          <Button variant="ghost" size="sm" className="justify-start" pending={pending} onClick={() => run(() => addStarterCategories(), "Starter categories added")}>
            <Sparkles /> Add starter categories
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
