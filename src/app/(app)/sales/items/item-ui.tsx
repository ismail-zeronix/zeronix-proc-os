"use client";

import { Download, MoreHorizontal, PackagePlus, Pencil, Plus, Power, Sparkles, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { BusinessType } from "@/lib/apps";
import { defaultUnit, ITEM_CSV_TEMPLATE, parseItemsCsv, unitsFor, type ItemCsvRow, type ItemKind } from "@/lib/items";
import { errorText } from "@/lib/user-error";
import { addIctBrands, addIctCategories, deleteBrand, deleteCategory, deleteItem, importItems, keepItem, saveBrand, saveCategory, saveItem, setItemActive } from "./item-actions";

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

const VAT_OPTIONS = [
  { code: "SR", label: "Standard 5%" },
  { code: "ZR", label: "Zero-rated 0%" },
  { code: "EX", label: "Exempt" },
  { code: "OS", label: "Out of scope" },
] as const;

export interface CategoryOption {
  id: number;
  name: string;
  parentId: number | null;
  parentName: string | null;
  isActive: boolean;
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
  unit: string;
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

const blank = (business: BusinessType | null): ItemDraft => {
  const kind: ItemKind = business === "trader" ? "goods" : "service";
  return { sku: "", name: "", description: "", categoryId: null, brand: "", partNumber: "", unit: defaultUnit(kind), kind, trackStock: business === "trader", trackSerials: false, salePrice: null, purchasePrice: null, taxCode: "SR", reorderLevel: null, notes: "", isActive: true };
};

const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
const text = (n: number | null) => (n == null ? "" : String(n));

/**
 * Add or change an item. A trader sees goods fields (brand, part number, stock and serial tracking, reorder level); a
 * service provider a plain service with its rate. Purchase price only for the accounts team.
 */
export function ItemDialog({ item, categories, brands, business, finance, trigger }: { item?: ItemDraft; categories: CategoryOption[]; brands: string[]; business: BusinessType | null; finance: boolean; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [pending, run] = useRun();
  const start = () => item ?? blank(business);
  const [f, setF] = useState<ItemDraft>(start);
  const [prices, setPrices] = useState({ sale: text(start().salePrice), purchase: text(start().purchasePrice), reorder: text(start().reorderLevel) });
  const trader = business === "trader";
  const goods = f.kind === "goods";
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => setF((x) => ({ ...x, [k]: v }));
  const pickCategory = (id: number | null) => {
    const c = categories.find((x) => x.id === id);
    // a new item takes what its category presets; an existing one only changes category
    if (c && !f.id) setF((x) => ({ ...x, categoryId: id, kind: trader ? c.kind : "service", unit: c.unit || defaultUnit(trader ? c.kind : "service"), taxCode: c.taxCode, trackStock: trader && c.kind === "goods" && c.trackStock, trackSerials: trader && c.kind === "goods" && c.trackSerials }));
    else set("categoryId", id);
  };
  const units = unitsFor(f.kind);
  const bad = [prices.sale, prices.purchase, prices.reorder].some((p) => p.trim() !== "" && !(Number(p) >= 0));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // start from the item as it is now, not from what was typed and cancelled last time
        if (o) {
          const s = start();
          setF(s);
          setPrices({ sale: text(s.salePrice), purchase: text(s.purchasePrice), reorder: text(s.reorderLevel) });
        }
        setOpen(o);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{f.id ? `Item ${f.sku}` : trader ? "New item" : "New service"}</DialogTitle>
          <DialogDescription>{trader ? "Pick it on quotes, orders, invoices and bills instead of typing the line." : "Pick it on quotes and invoices instead of typing the line."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="it-name">Name</Label>
            <Input id="it-name" value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={200} placeholder={trader ? "e.g. Lenovo ThinkPad E14 Gen 6" : "e.g. Network maintenance visit"} autoFocus />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-sku">SKU</Label>
            <Input id="it-sku" value={f.sku} onChange={(e) => set("sku", e.target.value)} maxLength={40} placeholder="blank = next ITM number" className="font-mono" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-cat">Category</Label>
            <CategorySelect id="it-cat" categories={categories} value={f.categoryId} onChange={pickCategory} />
          </div>
          {trader && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Kind</Label>
              <div className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="Kind">
                {(["goods", "service"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={f.kind === k}
                    onClick={() => setF((x) => ({ ...x, kind: k, unit: unitsFor(k).includes(x.unit) ? x.unit : defaultUnit(k), trackStock: k === "goods" && x.trackStock, trackSerials: k === "goods" && x.trackSerials }))}
                    className={`h-7 rounded-md px-3 text-xs font-medium ${f.kind === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}
                  >
                    {k === "goods" ? "Goods" : "Service"}
                  </button>
                ))}
              </div>
            </div>
          )}
          {trader && goods && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="it-brand">Brand</Label>
                <Input id="it-brand" list="it-brands" value={f.brand} onChange={(e) => set("brand", e.target.value)} maxLength={80} placeholder="Pick or type a new one" />
                <datalist id="it-brands">
                  {brands.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="it-pn">Part number</Label>
                <Input id="it-pn" value={f.partNumber} onChange={(e) => set("partNumber", e.target.value)} maxLength={80} className="font-mono" />
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="it-unit">Unit</Label>
            <Input id="it-unit" list="it-units" value={f.unit} onChange={(e) => set("unit", e.target.value)} maxLength={20} />
            <datalist id="it-units">
              {units.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-vat">VAT</Label>
            <NativeSelect id="it-vat" value={f.taxCode} onChange={(e) => set("taxCode", e.target.value)}>
              {VAT_OPTIONS.map((o) => (
                <NativeSelectOption key={o.code} value={o.code}>
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="it-sale">{goods ? "Selling price" : "Rate"} (AED, before VAT)</Label>
            <Input id="it-sale" inputMode="decimal" className="text-right" value={prices.sale} onChange={(e) => setPrices({ ...prices, sale: e.target.value })} />
          </div>
          {finance && (
            <div className="grid gap-1.5">
              <Label htmlFor="it-cost">Purchase price (AED, before VAT)</Label>
              <Input id="it-cost" inputMode="decimal" className="text-right" value={prices.purchase} onChange={(e) => setPrices({ ...prices, purchase: e.target.value })} />
            </div>
          )}
          {trader && goods && (
            <div className="grid gap-2 rounded-lg border p-2.5 sm:col-span-2">
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={f.trackStock} onCheckedChange={(v) => setF((x) => ({ ...x, trackStock: !!v, trackSerials: !!v && x.trackSerials }))} />
                <span className="grid leading-tight">
                  Track stock
                  <span className="text-xs text-muted-foreground">Bills add to stock, invoices take from it (once stock is started in Accounts › Settings › Stock)</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm aria-disabled:opacity-50" aria-disabled={!f.trackStock}>
                <Checkbox className="mt-0.5" disabled={!f.trackStock} checked={f.trackSerials} onCheckedChange={(v) => set("trackSerials", !!v)} />
                <span className="grid leading-tight">
                  Serial numbers
                  <span className="text-xs text-muted-foreground">Enter them when buying, pick them when selling (warranty lookups)</span>
                </span>
              </label>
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
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="it-desc">Description on documents</Label>
            <Textarea id="it-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={1000} placeholder="Optional: specs or scope, printed under the name" />
          </div>
        </div>
        <DialogFooter>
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
                    taxCode: f.taxCode as "SR",
                  }),
                f.id ? "Item saved" : "Item added",
                () => setOpen(false),
              )
            }
          >
            {f.id ? "Save" : "Add item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The ⋯ menu of a row: switch off / on, delete (only when no document uses it). */
export function ItemRowMenu({ id, name, active, oneOff = false }: { id: number; name: string; active: boolean; /** A product typed on a document, not in the normal list. */ oneOff?: boolean }) {
  const [pending, run] = useRun();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${name}`} disabled={pending} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {oneOff && (
          <DropdownMenuItem onClick={() => run(() => keepItem(id), "Kept in Items")}>
            <PackagePlus /> Keep in Items
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => run(() => setItemActive(id, !active), active ? "Item switched off" : "Item switched on")}>
          <Power /> {active ? "Switch off" : "Switch on"}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            if (confirm(`Delete ${name}? Only an item that no document uses can be deleted.`)) run(() => deleteItem(id), "Item deleted");
          }}
        >
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A category picker: top categories with their sub-categories grouped under them. Picking the top category itself is
 * allowed (an item that fits no sub-category). Switched-off categories are left out, except the one already picked.
 */
export function CategorySelect({ id, categories, value, onChange, empty = "No category" }: { id: string; categories: CategoryOption[]; value: number | null; onChange: (id: number | null) => void; empty?: string }) {
  const shown = categories.filter((c) => c.isActive || c.id === value);
  const tops = shown.filter((c) => !c.parentId);
  return (
    <NativeSelect id={id} value={value ? String(value) : ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <NativeSelectOption value="">{empty}</NativeSelectOption>
      {tops.map((t) => {
        const subs = shown.filter((c) => c.parentId === t.id);
        if (!subs.length)
          return (
            <NativeSelectOption key={t.id} value={String(t.id)}>
              {t.name}
            </NativeSelectOption>
          );
        return (
          <optgroup key={t.id} label={t.name}>
            <NativeSelectOption value={String(t.id)}>{t.name} (general)</NativeSelectOption>
            {subs.map((c) => (
              <NativeSelectOption key={c.id} value={String(c.id)}>
                {c.name}
              </NativeSelectOption>
            ))}
          </optgroup>
        );
      })}
    </NativeSelect>
  );
}

/** A list filter that moves to another address when picked (category, brand). */
export function FilterSelect({ id, label, value, options }: { id: string; label: string; value: string; options: { href: string; label: string; value: string; indent?: boolean }[] }) {
  const router = useRouter();
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      className="h-7 max-w-52 text-xs"
      value={value}
      onChange={(e) => {
        const o = options.find((x) => x.value === e.target.value);
        if (o) router.push(o.href);
      }}
    >
      {options.map((o) => (
        <NativeSelectOption key={o.value} value={o.value}>
          {o.indent ? `\u00a0\u00a0\u00a0${o.label}` : o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

const flagText = (c: Pick<CategoryOption, "kind" | "unit" | "trackStock" | "trackSerials">) =>
  c.kind === "service" ? `Service${c.unit ? ` · per ${c.unit}` : ""}` : c.trackSerials ? "Stock · serial numbers" : c.trackStock ? "Stock" : "No stock";

/** Add or change a category: its name, the top category it sits under, and what new items in it start with. */
export function CategoryDialog({ category, categories, business, trigger, parentId }: { category?: CategoryOption; categories: CategoryOption[]; business: BusinessType | null; trigger: React.ReactElement; parentId?: number }) {
  const trader = business === "trader";
  const blankCat = (): CategoryOption => {
    const parent = categories.find((c) => c.id === parentId);
    return parent
      ? { ...parent, id: 0, name: "", parentId: parent.id, parentName: parent.name, isActive: true, items: 0 }
      : { id: 0, name: "", parentId: null, parentName: null, isActive: true, kind: trader ? "goods" : "service", unit: "", taxCode: "SR", trackStock: trader, trackSerials: false, items: 0 };
  };
  const [open, setOpen] = useState(false);
  const [pending, run] = useRun();
  const [f, setF] = useState<CategoryOption>(() => category ?? blankCat());
  const hasSubs = !!category && categories.some((c) => c.parentId === category.id);
  const tops = categories.filter((c) => !c.parentId && c.id !== category?.id);
  const goods = f.kind === "goods";
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setF(category ?? blankCat());
        setOpen(o);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? `Category ${category.name}` : "New category"}</DialogTitle>
          <DialogDescription>New items in it start with these settings; each item can still change them.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="cat-name">Name</Label>
            <Input id="cat-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} placeholder="e.g. Business laptops" />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="cat-parent">Under</Label>
            <NativeSelect
              id="cat-parent"
              disabled={hasSubs}
              value={f.parentId ? String(f.parentId) : ""}
              onChange={(e) => {
                const pid = e.target.value ? Number(e.target.value) : null;
                const p = categories.find((c) => c.id === pid);
                // a new sub-category starts with what its parent presets
                setF((x) => (p && !category ? { ...x, parentId: pid, kind: p.kind, unit: p.unit, taxCode: p.taxCode, trackStock: p.trackStock, trackSerials: p.trackSerials } : { ...x, parentId: pid }));
              }}
            >
              <NativeSelectOption value="">Nothing: a top category</NativeSelectOption>
              {tops.map((t) => (
                <NativeSelectOption key={t.id} value={String(t.id)}>
                  {t.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {hasSubs && <span className="text-xs text-muted-foreground">It has sub-categories, so it stays a top category.</span>}
          </div>
          {trader && (
            <div className="grid gap-1.5">
              <Label htmlFor="cat-kind">Kind</Label>
              <NativeSelect id="cat-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ItemKind, trackStock: e.target.value === "goods" && f.trackStock, trackSerials: e.target.value === "goods" && f.trackSerials })}>
                <NativeSelectOption value="goods">Goods</NativeSelectOption>
                <NativeSelectOption value="service">Service</NativeSelectOption>
              </NativeSelect>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="cat-vat">VAT</Label>
            <NativeSelect id="cat-vat" value={f.taxCode} onChange={(e) => setF({ ...f, taxCode: e.target.value })}>
              {VAT_OPTIONS.map((o) => (
                <NativeSelectOption key={o.code} value={o.code}>
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cat-unit">Unit</Label>
            <Input id="cat-unit" list="cat-units" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} maxLength={20} placeholder={defaultUnit(f.kind)} />
            <datalist id="cat-units">
              {unitsFor(f.kind).map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          {trader && goods && (
            <div className="grid gap-2 rounded-lg border p-2.5 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.trackStock} onCheckedChange={(v) => setF((x) => ({ ...x, trackStock: !!v, trackSerials: !!v && x.trackSerials }))} /> Track stock
              </label>
              <label className="flex items-center gap-2 text-sm aria-disabled:opacity-50" aria-disabled={!f.trackStock}>
                <Checkbox disabled={!f.trackStock} checked={f.trackSerials} onCheckedChange={(v) => setF((x) => ({ ...x, trackSerials: !!v }))} /> Serial numbers
              </label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            pending={pending}
            disabled={!f.name.trim()}
            onClick={() =>
              run(
                () => saveCategory({ id: category?.id, name: f.name, parentId: f.parentId, kind: f.kind, unit: f.unit, taxCode: f.taxCode as "SR", trackStock: f.trackStock, trackSerials: f.trackSerials, isActive: f.isActive }),
                category ? "Category saved" : "Category added",
                () => setOpen(false),
              )
            }
          >
            {category ? "Save" : "Add category"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Items › Categories: the tree, each top category with its sub-categories under it, and what each one presets. */
export function CategoriesPanel({ categories, business }: { categories: CategoryOption[]; business: BusinessType | null }) {
  const [pending, run] = useRun();
  const trader = business === "trader";
  const tops = categories.filter((c) => !c.parentId);
  const total = (t: CategoryOption) => t.items + categories.filter((c) => c.parentId === t.id).reduce((n, c) => n + c.items, 0);
  const row = (c: CategoryOption, sub: boolean) => (
    <div key={c.id} className={`group flex min-h-9 items-center gap-2 border-b px-2 py-1 text-sm last:border-b-0 ${sub ? "pl-7" : "bg-muted/40 font-medium"} ${c.isActive ? "" : "opacity-60"}`}>
      <CategoryDialog category={c} categories={categories} business={business} trigger={<button type="button" className="min-w-0 flex-1 truncate text-left hover:underline">{c.name}</button>} />
      {!c.isActive && <Badge variant="outline">Off</Badge>}
      <span className="hidden w-40 text-xs font-normal text-muted-foreground sm:block">{flagText(c)}</span>
      <span className="w-16 text-right text-xs font-normal text-muted-foreground tabular-nums" title="Items in it">
        {sub ? c.items : total(c)} item{(sub ? c.items : total(c)) === 1 ? "" : "s"}
      </span>
      {sub ? (
        <span className="size-7" />
      ) : (
        <CategoryDialog categories={categories} business={business} parentId={c.id} trigger={<Button variant="ghost" size="icon-sm" aria-label={`Add a sub-category under ${c.name}`} title="Add a sub-category"><Plus /></Button>} />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${c.name}`} disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => run(() => saveCategory({ ...c, taxCode: c.taxCode as "SR", isActive: !c.isActive }), c.isActive ? "Category switched off" : "Category switched on")}>
            <Power /> {c.isActive ? "Switch off" : "Switch on"}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              if (confirm(`Delete the category ${c.name}?${c.items ? ` Its ${c.items} item${c.items === 1 ? "" : "s"} stay, without a category.` : ""}`)) run(() => deleteCategory(c.id), "Category deleted");
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {tops.length} top categor{tops.length === 1 ? "y" : "ies"}, {categories.length - tops.length} sub-categor{categories.length - tops.length === 1 ? "y" : "ies"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {trader && (
            <Button variant="outline" size="sm" pending={pending} onClick={() => run(() => addIctCategories(), "ICT categories checked", (r) => toast.message(`${(r as { added: number }).added} categories added`))}>
              <Sparkles /> Add the ICT list
            </Button>
          )}
          <CategoryDialog
            categories={categories}
            business={business}
            trigger={
              <Button size="sm">
                <Plus /> New category
              </Button>
            }
          />
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border">
        {tops.map((t) => [row(t, false), ...categories.filter((c) => c.parentId === t.id).map((c) => row(c, true))])}
        {!tops.length && <p className="p-4 text-sm text-muted-foreground">No categories yet.{trader ? " Add the ICT list for laptops, desktops, networking and the rest, or add your own." : ""}</p>}
      </div>
    </div>
  );
}

export interface BrandOption {
  id: number;
  name: string;
  isActive: boolean;
  items: number;
}

/** Items › Brands: the list items pick from. Renaming one renames it on its items; one in use is switched off, not deleted. */
export function BrandsPanel({ brands, trader }: { brands: BrandOption[]; trader: boolean }) {
  const [pending, run] = useRun();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{brands.length} brand{brands.length === 1 ? "" : "s"}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {trader && (
            <Button variant="outline" size="sm" pending={pending} onClick={() => run(() => addIctBrands(), "ICT brands checked", (r) => toast.message(`${(r as { added: number }).added} brands added`))}>
              <Sparkles /> Add the ICT brands
            </Button>
          )}
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => saveBrand({ name }), "Brand added", () => setName(""));
            }}
          >
            <Input className="h-7 w-44" value={name} onChange={(e) => setName(e.target.value)} placeholder="New brand" maxLength={80} aria-label="New brand name" data-no-dirty />
            <Button size="sm" type="submit" disabled={!name.trim()} pending={pending}>
              <Plus /> Add
            </Button>
          </form>
        </div>
      </div>
      <div className="grid overflow-hidden rounded-lg border sm:grid-cols-2 lg:grid-cols-3">
        {brands.map((b) =>
          editing?.id === b.id ? (
            <form
              key={b.id}
              className="flex items-center gap-1 border-b px-2 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => saveBrand({ id: b.id, name: editing.name, isActive: b.isActive }), "Brand renamed", () => setEditing(null));
              }}
            >
              <Input className="h-7" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} maxLength={80} />
              <Button size="sm" type="submit" pending={pending}>
                Save
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div key={b.id} className={`flex min-h-9 items-center gap-2 border-b px-2 py-1 text-sm ${b.isActive ? "" : "opacity-60"}`}>
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              {!b.isActive && <Badge variant="outline">Off</Badge>}
              <span className="text-xs text-muted-foreground tabular-nums">{b.items}</span>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${b.name}`} disabled={pending} />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setEditing({ id: b.id, name: b.name })}>
                    <Pencil /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => run(() => saveBrand({ id: b.id, name: b.name, isActive: !b.isActive }), b.isActive ? "Brand switched off" : "Brand switched on")}>
                    <Power /> {b.isActive ? "Switch off" : "Switch on"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      if (confirm(`Delete the brand ${b.name}?`)) run(() => deleteBrand(b.id), "Brand deleted");
                    }}
                  >
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ),
        )}
        {!brands.length && <p className="p-4 text-sm text-muted-foreground">No brands yet.{trader ? " Add the ICT brands, or add your own." : ""}</p>}
      </div>
    </div>
  );
}

/** Import items from a CSV (Excel: Save as CSV). Read here in the browser; only the rows go to the server. */
export function ImportItemsDialog() {
  const [open, setOpen] = useState(false);
  const [pending, run] = useRun();
  const [read, setRead] = useState<{ rows: ItemCsvRow[]; problems: string[] } | null>(null);
  const [fileName, setFileName] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setRead(null);
          setFileName("");
        }
        setOpen(o);
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Upload /> Import
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import items</DialogTitle>
          <DialogDescription>A CSV with a header row. A SKU that already exists is updated; blank SKUs get the next ITM number.</DialogDescription>
        </DialogHeader>
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([ITEM_CSV_TEMPLATE], { type: "text/csv" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "items-template.csv";
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download /> Template
        </Button>
        <Input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setFileName(file.name);
            setRead(parseItemsCsv(await file.text()));
          }}
        />
        {read && (
          <div className="grid gap-1 text-sm">
            <p>
              {fileName}: <strong>{read.rows.length}</strong> item{read.rows.length === 1 ? "" : "s"} read.
            </p>
            {read.problems.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs text-red-600 dark:text-red-400">
                {read.problems.slice(0, 20).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <DialogFooter>
          <Button
            pending={pending}
            disabled={!read || !read.rows.length || read.problems.length > 0}
            onClick={() => read && run(() => importItems(read.rows), "Items imported", (r) => {
              const x = r as { created: number; updated: number };
              toast.message(`${x.created} added, ${x.updated} updated`);
              setOpen(false);
            })}
          >
            Import {read?.rows.length ?? ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
