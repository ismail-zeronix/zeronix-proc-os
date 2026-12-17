"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardPaste, Copy, FolderInput, Heading, ListChecks, PackagePlus, PackageSearch, Plus, ScanBarcode, Settings2, ShoppingCart, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { amount, LineItemButton, SerialsField, ShortageNote, StockBadge, type PickedItem } from "@/components/item-picker";
import { cell, HeadCell, LineRow, LineTable, NumCell, TaxCodeSelect } from "@/components/line-table";
import { SuggestInput } from "@/components/suggest-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { goodsName } from "@/lib/goods-name";
import { CATEGORIES } from "@/lib/purchases";
import { PURCHASE_TAX_CODES, SALES_TAX_CODES, taxCodeOptions } from "@/lib/tax/doc-tax";
import { categoryOf, costOf, description, isPurchase, kindOf, lineAmount, marginOfPrice, net, num, withCost, withMargin, withPrice, type DocLine } from "./state";
import { focusField, TYPES, type Ed } from "./types";

const SALE_TAX = taxCodeOptions(SALES_TAX_CODES);
const BUY_TAX = taxCodeOptions(PURCHASE_TAX_CODES);

/** Which number columns this document shows now. */
function shown(ed: Ed) {
  const c = TYPES[ed.s.type].cols;
  return { disc: !!c.disc && ed.cols.disc, cost: !!c.cost && ed.cols.cost, margin: !!c.margin && ed.cols.cost, vat: !!c.vat && !ed.s.opening };
}

/** Small text button under a line. */
const Mini = ({ onClick, children, title }: { onClick: () => void; children: ReactNode; title?: string }) => (
  <button type="button" tabIndex={-1} title={title} onClick={onClick} className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 font-medium text-primary hover:bg-primary/20">
    {children}
  </button>
);

/** Bill: what a line will do (into stock, for which sale, which category). */
function BillHints({ ed, l }: { ed: Ed; l: DocLine }) {
  const { s, line, moves, saleWaits, p } = ed;
  if (s.opening) return null;
  const typedGoods = !l.itemId && categoryOf(s, l) === "cogs" && !!l.name.trim();
  const noMatch = !p.edit && typedGoods && moves && !l.waits && saleWaits.length > 0 && !saleWaits.some((w) => goodsName(w.description) === goodsName(description(l)));
  const cost = num(l.price);
  const avg = l.stock?.avgCost ?? null;
  return (
    <>
      {l.waits && (
        <span className="min-w-0 truncate">
          For {l.waits.number} · {l.waits.customer}
          {l.waits.estCost != null && ` · est. ${amount(l.waits.estCost)} each`}
        </span>
      )}
      {l.itemId && !l.waits && l.stock?.trackStock && (
        <span className="inline-flex items-center gap-1">
          Now <StockBadge item={{ ...l.stock, kind: "goods" }} />
          {moves && num(l.qty) > 0 && <span className="text-emerald-700 dark:text-emerald-400">→ +{num(l.qty)} into stock</span>}
        </span>
      )}
      {l.itemId && !l.waits && l.stock && !l.stock.trackStock && <span>Keeps no stock</span>}
      {avg != null && avg > 0 && cost > 0 && (
        <span className={`tabular-nums ${cost > avg * 1.05 ? "text-amber-700 dark:text-amber-400" : ""}`} title="The average cost of what is in stock now">
          Avg cost {amount(avg)}
        </span>
      )}
      {s.type === "bill" && !l.itemId && !l.waits && (
        <select aria-label="Category of this line" title="What this line is. A delivery or bank charge on a goods bill gets its own category." className="h-5 max-w-44 rounded border bg-transparent px-1 text-xs" value={l.category || s.category} onChange={(e) => line(l.key, { category: e.target.value === s.category ? "" : e.target.value })}>
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      )}
      {noMatch ? (
        <button type="button" className="inline-flex items-center gap-1 text-amber-700 hover:underline dark:text-amber-400" onClick={() => ed.open("waiting")}>
          <TriangleAlert className="size-3.5" /> Matches no sold line of this sale. Pick it
        </button>
      ) : (
        typedGoods && !l.waits && <span>{s.sale.startsWith("p") ? "Cost of the project" : s.sale && !saleWaits.length ? "Extra cost of this sale" : moves ? "Typed product" : ""}</span>
      )}
    </>
  );
}

/** Quote, order, invoice: where the goods stand, and what they cost us where no cost column shows it. */
function SaleHints({ ed, l, costShown }: { ed: Ed; l: DocLine; costShown: boolean }) {
  const { s, p, moves } = ed;
  const kind = kindOf(s, l);
  const c = costOf(s.type, l);
  const m = marginOfPrice(c, net(l));
  const stockLine = s.type === "invoice" ? moves && !!l.itemId && !!l.stock?.trackStock : !!l.itemId && !!l.stock?.trackStock;
  const short = stockLine && !l.stock?.oneOff && num(l.qty) > (l.stock?.onHand ?? 0);
  const price = net(l);
  const low = c != null && c > 0 && price > 0 && (price < c || (s.type === "invoice" && m != null && m < 5));
  return (
    <>
      {l.itemId ? l.stock && !l.stock.oneOff && <StockBadge className="h-4!" item={{ ...l.stock, kind: kind === "service" ? "service" : "goods" }} /> : (l.name.trim() || l.lineKind === "service") && <span>{l.noCost ? "No supplier bill" : kind === "service" ? "Service" : "Typed product"}</span>}
      {short && l.stock && <ShortageNote qty={num(l.qty)} onHand={l.stock.onHand} unit={l.stock.unit} />}
      {low ? (
        <span className="font-medium text-red-600 dark:text-red-400">
          {price < c! ? "Below cost" : `Margin only ${m}%`}: cost {amount(c)}
        </span>
      ) : (
        !costShown && c != null && p.settings.profit && (
          <span className="tabular-nums" title="Not printed">
            Cost {amount(c)}
            {m != null && ` · ${m}%`}
          </span>
        )
      )}
      {l.supplierName && <span className="truncate">Price from {l.supplierName}</span>}
    </>
  );
}

/** A saved document being looked at: what the line is. Today's stock and costs say nothing about a past sale. */
function ViewHints({ ed, l, sku }: { ed: Ed; l: DocLine; sku: string | null }) {
  const { s } = ed;
  return (
    <>
      {sku && sku !== "One-off" ? <span className="font-mono">{sku}</span> : !isPurchase(s.type) && <span>{kindOf(s, l) === "service" ? "Service" : "Typed product"}</span>}
      {s.type === "bill" && l.category && <span>{CATEGORIES.find((c) => c.key === l.category)?.label}</span>}
      {l.supplierName && <span className="truncate">Price from {l.supplierName}</span>}
    </>
  );
}

function Row({ ed, l, n }: { ed: Ed; l: DocLine; n: number }) {
  const { s, p, line, set } = ed;
  const cols = shown(ed);
  const bill = isPurchase(s.type);
  const kind = kindOf(s, l);
  const project = s.type === "invoice" && s.kind === "project";
  const itemsOnly = s.type === "invoice" && p.rules.itemsOnly;
  const pickOnly = !ed.viewing && itemsOnly && !l.itemId && (!project || (l.lineKind === "product" && !l.name));
  const c = costOf(s.type, l);
  // an invoice line whose cost comes from stock shows it; a cost can be typed only where none is known
  const knownCost = s.type === "invoice" && !!l.stock && c != null && (!!l.stock.avgCost || l.stock.purchasePrice != null);
  const under = !ed.viewing && !bill && c != null && c > 0 && net(l) > 0 && net(l) < c;
  // serial numbers are typed when the goods come: on the bill, not on the purchase order
  const keepsSerials = s.type === "po" ? false : bill ? !s.opening && !!l.itemId && !!l.stock && (l.stock.trackStock || l.stock.trackSerials) : s.type === "invoice" && ed.moves && !!l.itemId && !!l.stock?.trackStock;
  const serialsShown = keepsSerials && (!!l.stock?.trackSerials || !!l.serials.trim() || !!l.showSerials);
  const sku = l.itemSku ?? (l.waits ? "Sold line" : l.itemId ? "One-off" : null);
  return (
    <LineRow data-line={l.key} active={ed.current === l.key} onFocusCapture={() => ed.setCurrent(l.key)}>
      <span className="hidden h-8 items-center justify-center text-xs text-muted-foreground tabular-nums @min-[48rem]:flex">{n}</span>
      <div className={cell.lead}>
        {!s.opening && (
          <LineItemButton
            sku={sku}
            service={kind === "service"}
            onPick={() => ed.pickFor(l.key)}
            onUnlink={() => line(l.key, { itemId: null, itemSku: null, stock: null, serials: "", showSerials: false, waits: null })}
            kindSwitch={!bill && !l.itemId && !project && !itemsOnly ? { value: l.lineKind, onChange: (lineKind) => line(l.key, { lineKind }) } : null}
          />
        )}
      </div>
      <div className={`${cell.desc} grid gap-0.5`}>
        {pickOnly ? (
          <Button type="button" variant="outline" className="w-full min-w-0 justify-start font-normal text-muted-foreground" onClick={() => ed.pickFor(l.key)}>
            <span className="truncate">{l.name ? `Pick an item for “${l.name}”` : "Search items: SKU, part number or name… (F2)"}</span>
          </Button>
        ) : (
          <Textarea
            aria-label="Description"
            rows={1}
            className="min-h-8 resize-none py-[5px] font-medium"
            value={l.name}
            maxLength={500}
            onChange={(e) => line(l.key, { name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              if (e.shiftKey && !s.opening) {
                if (l.text == null) line(l.key, { text: "" });
                focusField(l.key, "Custom text");
              } else focusField(l.key, "Quantity");
            }}
            placeholder={s.opening ? `Opening balance ${s.supplierRef}`.trim() : project && !l.itemId ? "e.g. Installation and programming" : "Type, or press F2 to pick an item"}
          />
        )}
        {l.text != null && <Textarea aria-label="Custom text" rows={1} className="min-h-7 resize-none py-0.5 text-xs! text-muted-foreground" value={l.text} maxLength={500} onChange={(e) => line(l.key, { text: e.target.value })} onBlur={() => !l.text?.trim() && line(l.key, { text: null })} placeholder="Specs or a note, printed under the name" />}
        {!s.opening && (
          <div className="flex min-h-4 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-4 text-muted-foreground">
            {ed.viewing ? <ViewHints ed={ed} l={l} sku={sku} /> : bill ? (l.itemId || l.waits || l.name.trim()) && <BillHints ed={ed} l={l} /> : <SaleHints ed={ed} l={l} costShown={cols.cost} />}
            {l.text == null && !pickOnly && !ed.viewing && (
              <Mini
                title="Add specs or a note under the name (Shift+Enter)"
                onClick={() => {
                  line(l.key, { text: "" });
                  focusField(l.key, "Custom text");
                }}
              >
                <Plus className="size-3" /> Custom text
              </Mini>
            )}
            {keepsSerials && !serialsShown && !ed.viewing && (
              <Mini onClick={() => line(l.key, { showSerials: true })}>
                <ScanBarcode className="size-3" /> Serial numbers
              </Mini>
            )}
          </div>
        )}
      </div>
      <NumCell label="Qty">
        <Input aria-label="Quantity" inputMode="decimal" className="text-right tabular-nums" value={l.qty} onChange={(e) => line(l.key, { qty: e.target.value })} />
      </NumCell>
      {cols.cost && (
        <NumCell label="Unit cost">
          <Input aria-label="Unit cost (AED)" inputMode="decimal" className="text-right tabular-nums" placeholder="cost" disabled={knownCost} value={knownCost ? String(c) : l.cost} onChange={(e) => line(l.key, (x) => withCost(x, e.target.value, p.defaults.marginPct))} />
        </NumCell>
      )}
      {cols.margin && (
        <NumCell label="Margin %">
          <Input aria-label="Margin %" title="What we keep of the price" inputMode="decimal" className="text-right tabular-nums" placeholder="%" value={l.margin} onChange={(e) => line(l.key, (x) => withMargin(x, e.target.value))} />
        </NumCell>
      )}
      <NumCell label={bill ? "Unit cost" : "Unit price"}>
        <Input aria-label={bill ? "Unit cost before VAT" : "Unit price before VAT"} inputMode="decimal" className="text-right tabular-nums" placeholder="0.00" value={l.price} onChange={(e) => line(l.key, (x) => withPrice(x, { price: e.target.value }))} aria-invalid={under || undefined} />
      </NumCell>
      {cols.disc && (
        <NumCell label="Disc %">
          <Input aria-label="Discount %" inputMode="decimal" className="text-right tabular-nums" placeholder="0" value={l.disc} onChange={(e) => line(l.key, (x) => withPrice(x, { disc: e.target.value }))} />
        </NumCell>
      )}
      {cols.vat && (
        <NumCell label="VAT">
          <TaxCodeSelect options={bill ? BUY_TAX : SALE_TAX} value={l.taxCode} onChange={(taxCode) => line(l.key, { taxCode })} />
        </NumCell>
      )}
      <NumCell label="Amount" amount>
        <span className="flex h-8 items-center justify-end font-medium">{amount(lineAmount(s, l))}</span>
      </NumCell>
      {/* looked at only: the column keeps its place, so nothing moves on Edit */}
      <div className={`flex shrink-0 @max-[48rem]:order-2 ${ed.viewing ? "invisible @max-[48rem]:hidden" : ""}`}>
        <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} className="w-7 text-muted-foreground" aria-label="Copy line" title="Copy line" onClick={() => ed.copy(l.key)}>
          <Copy />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} className="w-7 text-muted-foreground hover:text-destructive" aria-label="Remove line" title="Remove line (Alt+Delete)" onClick={() => ed.remove(l.key)}>
          <Trash2 />
        </Button>
      </div>
      {serialsShown && (
        <div className={`${cell.note} max-w-md pb-1 @min-[48rem]:col-start-3`}>
          <SerialsField qty={num(l.qty)} value={l.serials} onChange={(serials) => line(l.key, { serials })} label={bill ? "Serial numbers received" : "Serial numbers sold"} open />
        </div>
      )}
      {s.type === "bill" && !ed.viewing && !s.opening && categoryOf(s, l) === "cogs" && l.name.trim() && num(l.qty) > 0 && !(num(l.price) > 0) && ed.t.tax.total > 0 && (
        <label className={`${cell.note} flex items-center gap-2 pb-1 text-xs text-amber-700 @min-[48rem]:col-start-3 dark:text-amber-400`}>
          <input type="checkbox" checked={s.freeLines} onChange={(e) => set({ freeLines: e.target.checked })} /> Free of charge: goods lines without a cost were not paid for
        </label>
      )}
    </LineRow>
  );
}

/** The last row: type or scan to add the next line. */
function AddRow({ ed, style }: { ed: Ed; /** The line table's columns: the box stands under the descriptions. */ style: React.CSSProperties }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 150);
    return () => clearTimeout(t);
  }, [q]);
  const { s, p, t } = ed;
  const typed = !(s.type === "invoice" && p.rules.itemsOnly);
  const search = (text: string) => fetch(`/api/items/search?q=${encodeURIComponent(text)}`).then((r) => r.json() as Promise<{ items: PickedItem[] }>);
  const hits = useQuery({ queryKey: ["item-picker", debounced], queryFn: () => search(debounced), enabled: debounced.length >= 2, staleTime: 0 });
  // only matches for what stands in the box now: a list one letter behind would add the wrong item
  const items = q.trim() && q.trim() === debounced ? (hits.data?.items ?? []).slice(0, 12) : [];
  const exact = (list: PickedItem[], text: string) => list.find((i) => [i.sku, i.partNumber].some((x) => x && x.toLowerCase() === text.toLowerCase()));
  const add = (it: PickedItem, scan: boolean) => {
    ed.addItem(it, scan);
    setQ("");
  };
  const custom = (name: string) => {
    ed.add({ name }, "Quantity");
    setQ("");
  };
  const enter = async () => {
    const text = q.trim();
    if (!text) return ed.pickFor(null);
    try {
      const found = (await search(text)).items;
      const it = exact(found, text);
      if (it) add(it, true);
      else if (!found.length && typed) custom(text);
      else if (!found.length) toast.error(`No item matches “${text}”.`);
      else setDebounced(text);
    } catch {
      toast.error("The item list did not answer. Try again.");
    }
  };
  return (
    <div style={style} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1.5 @min-[48rem]:grid @min-[48rem]:grid-cols-(--cols)">
      <SuggestInput
        id="doc-add"
        className="min-w-44 flex-1 @min-[48rem]:col-start-3"
        value={q}
        onValueChange={setQ}
        items={items}
        itemKey={(i) => i.id}
        renderItem={(i) => (
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{i.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{[i.sku, i.brand, i.partNumber].filter(Boolean).join(" · ")}</span>
            </span>
            <StockBadge item={i} />
            {(isPurchase(s.type) ? i.purchasePrice : i.salePrice) != null && <span className="text-xs tabular-nums">{amount(isPurchase(s.type) ? i.purchasePrice : i.salePrice)}</span>}
          </span>
        )}
        onPick={(i) => add(i, !!exact([i], q.trim()))}
        onEnter={enter}
        empty={hits.data && q.trim() === debounced && debounced.length >= 2 ? (typed ? "No item matches. Enter adds it as a typed line." : "No item matches.") : null}
        placeholder="Name, SKU or scan a barcode…"
      />
      <div className="flex min-w-0 items-center justify-between gap-2 @max-[48rem]:contents @min-[48rem]:col-start-4 @min-[48rem]:-col-end-1 @min-[48rem]:pr-[3.875rem]">
        <Button type="button" variant="ghost" className="bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary" tabIndex={-1} onClick={() => void enter()} title="Adds what is typed here, or opens the item list">
          <Plus /> Add item
        </Button>
        <span className="truncate text-xs text-muted-foreground tabular-nums">
          {s.opening ? "Total" : "Before VAT"} <span className="ml-1 text-sm font-medium text-foreground">{amount(t.tax.subtotal)}</span>
        </span>
      </div>
    </div>
  );
}

const Tool = ({ icon, label, onClick, title }: { icon: ReactNode; label: string; onClick: () => void; title?: string }) => (
  <Button type="button" variant="outline" size="sm" onClick={onClick} title={title ?? label}>
    {icon} {label}
  </Button>
);

/** The Items card: tools, the lines and the add row. `extra`: the supplier price finder. */
export function DocLines({ ed, extra }: { ed: Ed; extra?: ReactNode }) {
  const { s, p } = ed;
  const def = TYPES[s.type];
  const cols = shown(ed);
  const itemsOnly = s.type === "invoice" && p.rules.itemsOnly;
  const project = s.type === "invoice" && s.kind === "project";
  const canImport = !isPurchase(s.type) && (!!s.deal || !!ed.info?.deals.length);
  const template = ["1.25rem", "2rem", "minmax(8rem,1fr)", "3.75rem", cols.cost && "5rem", cols.margin && "3.75rem", "5.75rem", cols.disc && "3.5rem", cols.vat && "5.25rem", "6rem", "3.5rem"].filter(Boolean).join(" ");
  const style = { "--cols": template } as React.CSSProperties;
  return (
    <section className="@container flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-2.5 md:p-3 @min-[75rem]/doc:flex-1" aria-label="Lines">
      <LineTable
        cols="@min-[48rem]:grid-cols-(--cols)"
        style={style}
        onEnterPastEnd={() => document.getElementById("doc-add")?.focus()}
        head={
          <>
            <HeadCell className="text-center">#</HeadCell>
            <HeadCell />
            <HeadCell className="pl-2.5">Item and description</HeadCell>
            <HeadCell end className="pr-2.5">Qty</HeadCell>
            {cols.cost && <HeadCell end className="pr-2.5">Unit cost</HeadCell>}
            {cols.margin && <HeadCell end className="pr-1">Margin %</HeadCell>}
            <HeadCell end className="pr-2.5">{isPurchase(s.type) ? "Unit cost" : "Unit price"}</HeadCell>
            {cols.disc && <HeadCell end className="pr-2.5">Disc %</HeadCell>}
            {cols.vat && <HeadCell className="pl-2.5">VAT</HeadCell>}
            <HeadCell end>Amount</HeadCell>
            <HeadCell />
          </>
        }
      >
        {s.lines.map((l, i) =>
          l.heading ? (
            <LineRow key={l.key} data-line={l.key} data-heading="" active={ed.current === l.key} onFocusCapture={() => ed.setCurrent(l.key)} className="bg-muted/40">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 @min-[48rem]:col-span-full">
                <Heading className="mx-2 size-4 shrink-0 text-muted-foreground" />
                <Input aria-label="Section name" className="border-transparent bg-transparent font-semibold shadow-none dark:bg-transparent" value={l.name} maxLength={200} onChange={(e) => ed.line(l.key, { name: e.target.value })} placeholder="Section name, e.g. Network" />
                <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} className={`text-muted-foreground hover:text-destructive ${ed.viewing ? "invisible" : ""}`} aria-label="Remove section" title="Remove the heading; its lines stay" onClick={() => ed.remove(l.key)}>
                  <Trash2 />
                </Button>
              </div>
            </LineRow>
          ) : (
            <Row key={l.key} ed={ed} l={l} n={s.lines.slice(0, i + 1).filter((x) => !x.heading).length} />
          ),
        )}
      </LineTable>
      {!ed.viewing && <AddRow ed={ed} style={style} />}
      {/* shown on top, but last for Tab: from the details it goes straight to the lines */}
      <div className="order-first flex min-w-0 flex-wrap items-center gap-1.5">
        <h2 className="mr-auto flex items-center gap-2 text-sm font-semibold">
          <ShoppingCart className="size-4 text-muted-foreground" aria-hidden /> {s.opening ? "What is still owed" : "Items"}
        </h2>
        {/* the tools, while it can be typed; the row keeps its height */}
        {ed.viewing && <span className="h-7" />}
        {!ed.viewing && (
          <>
        {!s.opening && <Tool icon={<PackageSearch />} label="Item list" onClick={() => ed.pickFor(null)} title="Pick from the item list (Alt+N)" />}
        {isPurchase(s.type) && ed.waiting.length > 0 && <Tool icon={<ListChecks />} label={`${s.type === "po" ? "To buy" : "Waiting for a bill"} (${ed.waiting.length})`} onClick={() => ed.open("waiting")} title="Sold goods with no supplier bill yet" />}
        {!s.opening && <Tool icon={<ClipboardPaste />} label="Paste from Excel" onClick={() => ed.open("paste")} />}
        {canImport && <Tool icon={<FolderInput />} label="Import from deal" onClick={() => ed.open("deal")} />}
        {extra}
        {!itemsOnly && <Tool icon={<PackagePlus />} label={def.add} onClick={() => ed.add({}, "Description")} title="A line typed by hand (Alt+L)" />}
        {project && itemsOnly && <Tool icon={<Plus />} label="Service line" onClick={() => ed.add({ lineKind: "service", name: "Service" }, "Description")} />}
        {def.cols.sections && <Tool icon={<Heading />} label="Section" onClick={ed.addSection} title="A heading above the line you are on" />}
        {(def.cols.disc || def.cols.cost) && (
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Column settings" title="Columns" />}>
              <Settings2 />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 gap-2 text-sm">
              <span className="text-xs text-muted-foreground">Columns you see</span>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={ed.cols.disc} onChange={(e) => ed.setCols({ ...ed.cols, disc: e.target.checked })} /> Discount %
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={ed.cols.cost} onChange={(e) => ed.setCols({ ...ed.cols, cost: e.target.checked })} /> {def.cols.margin ? "Cost and margin" : "Cost"} (never printed)
              </label>
            </PopoverContent>
          </Popover>
        )}
          </>
        )}
      </div>
    </section>
  );
}
