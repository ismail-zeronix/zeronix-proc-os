"use client";

import { Ban, FolderInput, HandCoins, PackagePlus, Pencil, Plus, Receipt, Save, Trash2, TriangleAlert, Undo2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createBill,
  createExpense,
  moveBillSale,
  recordSupplierPayment,
  updateBill,
  updateExpense,
  voidBill,
  voidSupplierPayment,
} from "@/app/(app)/accounts/purchase-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { amount, ItemChip, ItemPickerDialog, Kbd, SerialsField, serialList, StockBadge, type PickedItem } from "@/components/item-picker";
import { dialogOpen, ShortcutsButton } from "@/components/doc-shortcuts";
import { NewSupplierDialog } from "@/components/party-pickers";
import { SupplierDialog } from "@/components/supplier-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, PAYMENT_METHODS, TERMS_OPTIONS } from "@/lib/invoicing";
import { billTax, CATEGORIES, lineCost } from "@/lib/purchases";
import { PURCHASE_TAX_CODES, taxCodeOptions } from "@/lib/tax/doc-tax";
import { longDay, money } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";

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
  return [pending, run, router] as const;
}

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

export interface SupplierOption {
  id: number;
  name: string;
  termsDays: number;
}
export interface OrderOption {
  id: number;
  number: string;
  companyName: string;
}

/** "o12" for a customer order, "i34" for a direct invoice with no order, "p56" for a project (its deal id). */
const saleOf = (value: string) => ({ orderId: value.startsWith("o") ? Number(value.slice(1)) : null, invoiceId: value.startsWith("i") ? Number(value.slice(1)) : null, projectDealId: value.startsWith("p") ? Number(value.slice(1)) : null });

function MethodToggle({ value, onChange }: { value: "cash" | "bank"; onChange: (v: "cash" | "bank") => void }) {
  return (
    <div className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="Paid by">
      {PAYMENT_METHODS.map((m) => (
        <button
          key={m.key}
          type="button"
          role="radio"
          aria-checked={value === m.key}
          onClick={() => onChange(m.key)}
          className={`h-7 rounded-md px-3 text-xs font-medium ${value === m.key ? "bg-background shadow-sm" : "text-muted-foreground"}`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function TermsSelect({ id, value, onChange }: { id: string; value: number; onChange: (v: number) => void }) {
  const options: number[] = TERMS_OPTIONS.includes(value as (typeof TERMS_OPTIONS)[number]) ? [...TERMS_OPTIONS] : [...TERMS_OPTIONS, value].sort((a, b) => a - b);
  return (
    <NativeSelect id={id} value={String(value)} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map((t) => (
        <NativeSelectOption key={t} value={String(t)}>
          {t === 0 ? "Cash / on receipt" : `${t} days`}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function CategorySelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {CATEGORIES.map((c) => (
        <NativeSelectOption key={c.key} value={c.key}>
          {c.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function SaleSelect({ id, value, onChange, orders, invoices, projects = [] }: { id: string; value: string; onChange: (v: string) => void; orders: OrderOption[]; invoices: OrderOption[]; projects?: OrderOption[] }) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <NativeSelectOption value="">Not for a particular sale</NativeSelectOption>
      {projects.length > 0 && (
        <NativeSelectOptGroup label="Projects">
          {projects.map((p) => (
            <NativeSelectOption key={`p${p.id}`} value={`p${p.id}`}>
              {p.number} · {p.companyName}
            </NativeSelectOption>
          ))}
        </NativeSelectOptGroup>
      )}
      <NativeSelectOptGroup label="Customer orders">
        {orders.map((o) => (
          <NativeSelectOption key={`o${o.id}`} value={`o${o.id}`}>
            {o.number} · {o.companyName}
          </NativeSelectOption>
        ))}
      </NativeSelectOptGroup>
      {invoices.length > 0 && (
        <NativeSelectOptGroup label="Invoices without an order">
          {invoices.map((i) => (
            <NativeSelectOption key={`i${i.id}`} value={`i${i.id}`}>
              {i.number} · {i.companyName}
            </NativeSelectOption>
          ))}
        </NativeSelectOptGroup>
      )}
    </NativeSelect>
  );
}

/** Supplier picker with "add a new one" (a bill from someone Procurement never had). */
function SupplierSelect({ id, value, onChange, suppliers, allowNone }: { id: string; value: string; onChange: (v: string, s?: SupplierOption) => void; suppliers: SupplierOption[]; allowNone?: string }) {
  const [list, setList] = useState(suppliers);
  return (
    <div className="flex gap-1.5">
      <NativeSelect id={id} className="min-w-0 flex-1" value={value} onChange={(e) => onChange(e.target.value, list.find((s) => String(s.id) === e.target.value))}>
        <NativeSelectOption value="">{allowNone ?? "Pick the supplier"}</NativeSelectOption>
        {list.map((s) => (
          <NativeSelectOption key={s.id} value={String(s.id)}>
            {s.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NewSupplierDialog
        onAdded={(s) => {
          setList([...list, s].sort((a, b) => a.name.localeCompare(b.name)));
          onChange(String(s.id), s);
        }}
        trigger={
          <Button type="button" variant="outline" size="icon" title="Add a supplier that is not in the list" aria-label="Add a supplier">
            <Plus />
          </Button>
        }
      />
    </div>
  );
}

/** What a bill line knows of its item's stock: shown under the line (never saved). */
export type BillLineStock = { trackStock: boolean; onHand: number; unit: string; avgCost?: number | null; reorderLevel?: number | null };
export type Line = { description: string; qty: string; unitCost: string; taxCode: string; itemId?: number | null; itemSku?: string | null; trackSerials?: boolean; serials?: string; stock?: BillLineStock | null; key?: number };
type PurchaseCode = (typeof PURCHASE_TAX_CODES)[number];
const TAX_OPTIONS = taxCodeOptions(PURCHASE_TAX_CODES);

function TaxCodeSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <NativeSelect id={id} aria-label="VAT code" title={TAX_OPTIONS.find((o) => o.code === value)?.hint} value={value} onChange={(e) => onChange(e.target.value)}>
      {TAX_OPTIONS.map((o) => (
        <NativeSelectOption key={o.code} value={o.code}>
          {o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** A saved bill opened for an admin to correct (updateBill). */
export interface BillEdit {
  id: number;
  number: string;
  supplierRef: string;
  billDate: string;
  termsDays: number;
  category: string;
  /** The VAT typed over the worked-out figure, if it was. */
  vatOverride: number | null;
  notes: string;
  lines: Line[];
  request: { id: number; note: string; byName: string | null } | null;
}

const BILL_SHORTCUTS: [string[], string][] = [
  [["Ctrl", "Enter"], "Save the bill"],
  [["Alt", "N"], "Add a line and pick its item"],
  [["F2"], "Pick an item for the line you are on"],
  [["Alt", "L"], "Add a typed line"],
  [["Alt", "Delete"], "Remove the line you are on"],
  [["?"], "Show these shortcuts"],
];

/** The new-bill page: who, their invoice number, dates, the lines, VAT, and the sale it was bought for. With `edit`, a saved bill corrected by an admin. */
export function BillForm({ suppliers, orders, invoices, projects = [], preset, edit = null, stockStart = null }: { suppliers: SupplierOption[]; orders: OrderOption[]; invoices: OrderOption[]; projects?: OrderOption[]; preset: { orderId?: number; invoiceId?: number; projectDealId?: number; supplierId?: number; kind?: "bill" | "opening"; /** What a new bill starts as: goods for a trader, services for a service provider. */ category?: string }; edit?: BillEdit | null; /** From this day item lines come into stock (null: stock not started). */ stockStart?: string | null }) {
  const [pending, run, router] = useRun();
  const today = dubaiToday();
  const formRef = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<"bill" | "opening">(preset.kind ?? "bill");
  const [supplierId, setSupplierId] = useState(preset.supplierId ? String(preset.supplierId) : "");
  const [supplierRef, setSupplierRef] = useState(edit?.supplierRef ?? "");
  const [billDate, setBillDate] = useState(edit?.billDate ?? today);
  const [termsDays, setTermsDays] = useState(edit?.termsDays ?? suppliers.find((s) => s.id === preset.supplierId)?.termsDays ?? 30);
  const [sale, setSale] = useState(preset.orderId ? `o${preset.orderId}` : preset.invoiceId ? `i${preset.invoiceId}` : preset.projectDealId ? `p${preset.projectDealId}` : "");
  const [category, setCategory] = useState(edit?.category ?? (preset.orderId || preset.invoiceId || preset.projectDealId ? "cogs" : (preset.category ?? "cogs")));
  const [vatOverride, setVatOverride] = useState(edit?.vatOverride != null ? String(edit.vatOverride) : "");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [reason, setReason] = useState(edit?.request ? `As asked by ${edit.request.byName ?? "a colleague"}: ${edit.request.note}`.slice(0, 300) : "");
  // line keys: the first lines are 1..n on the server and in the browser alike; lines added later count on from there
  const seq = useRef(Math.max(edit?.lines.length ?? 0, 1));
  const blankLine = (taxCode = "SR", key = ++seq.current): Line => ({ key, description: "", qty: "1", unitCost: "", taxCode });
  const [lines, setLines] = useState<Line[]>(() => (edit?.lines.length ? edit.lines.map((l, i) => ({ ...l, key: i + 1 })) : [{ key: 1, description: "", qty: "1", unitCost: "", taxCode: "SR" }]));
  const [current, setCurrent] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickQuery, setPickQuery] = useState("");
  const target = useRef<number | null>(null);
  const opening = kind === "opening";
  const goods = !opening && category === "cogs";
  // item lines come into stock with this bill: stock has started by its date
  const intoStock = !opening && !!stockStart && !!billDate && billDate >= stockStart;
  const parsed = lines
    .map((l) => ({ description: l.description.trim(), qty: num(l.qty), unitCost: num(l.unitCost), taxCode: (opening ? "OS" : l.taxCode) as PurchaseCode, itemId: opening ? null : (l.itemId ?? null), serials: !opening && l.itemId && (l.stock?.trackStock || l.trackSerials) ? serialList(l.serials ?? "") : [] }))
    .filter((l) => l.description && l.qty > 0);
  const t = billTax(parsed, !opening && vatOverride.trim() ? num(vatOverride) : null);
  const charged = parsed.some((l) => l.taxCode === "SR");
  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  // a line from the item list: its name, last purchase price, VAT code and stock; goods make it a goods bill
  const fromItem = (it: PickedItem): Partial<Line> => ({ description: it.name, unitCost: it.purchasePrice != null ? String(it.purchasePrice) : "", taxCode: it.taxCode, itemId: it.id, itemSku: it.sku, trackSerials: it.trackSerials, serials: "", stock: { trackStock: it.trackStock, onHand: it.onHand, unit: it.unit, avgCost: it.avgCost ?? null, reorderLevel: it.reorderLevel ?? null } });
  const focusLine = (key: number, field: "Quantity" | "Description" = "Quantity") =>
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-bill-line="${key}"] [aria-label="${field}"]`)?.select(), 60);
  const pickFor = (key: number | null) => {
    const last = lines.at(-1);
    const k = key ?? (last && !last.description.trim() && !last.itemId ? last.key! : null);
    target.current = k;
    const line = k != null ? lines.find((l) => l.key === k) : null;
    setPickQuery(line && !line.itemId ? line.description.trim() : "");
    setPicking(true);
  };
  const picked = (it: PickedItem, more: boolean) => {
    const key = target.current ?? ++seq.current;
    const patch = fromItem(it);
    setLines((ls) => (ls.some((l) => l.key === key) ? ls.map((l) => (l.key === key ? { ...l, ...patch } : l)) : [...ls, { ...blankLine(ls.at(-1)?.taxCode), key, ...patch }]));
    if (it.kind === "goods") setCategory("cogs");
    target.current = more ? null : key;
    if (!more) focusLine(key);
  };
  const addTyped = () => {
    const l = blankLine(lines.at(-1)?.taxCode);
    setLines((ls) => [...ls, l]);
    focusLine(l.key!, "Description");
  };
  const remove = (key: number) => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== key) : ls));
  const tooManySerials = lines.some((l) => serialList(l.serials ?? "").length > num(l.qty));
  const can = !!supplierId && parsed.length > 0 && t.total > 0 && (opening || !!supplierRef.trim()) && (!edit || reason.trim().length >= 3) && !tooManySerials;
  const why = !supplierId ? "Pick the supplier" : !opening && !supplierRef.trim() ? "Type their invoice number" : tooManySerials ? "A line has more serial numbers than its quantity" : edit && reason.trim().length < 3 ? "Say why it is changed" : "Add at least one priced line";
  // goods typed by hand: they reach the accounts but never the stock
  const unlinked = goods ? lines.filter((l) => l.description.trim() && !l.itemId && num(l.qty) > 0) : [];
  const stockUnits = parsed.filter((l) => l.itemId && lines.find((x) => x.itemId === l.itemId)?.stock?.trackStock).reduce((s, l) => s + l.qty, 0);

  const keys = useRef({ can, why, pickFor, addTyped, remove, current, pending, opening });
  useEffect(() => {
    keys.current = { can, why, pickFor, addTyped, remove, current, pending, opening };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen()) return;
      const k = keys.current;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (e.key === "Enter" || key === "s")) {
        e.preventDefault();
        if (k.pending) return;
        if (k.can) formRef.current?.requestSubmit();
        else toast.error(k.why);
      } else if (e.altKey && key === "n" && !k.opening) {
        e.preventDefault();
        k.pickFor(null);
      } else if ((e.key === "F2" || (e.altKey && key === "i")) && !k.opening) {
        e.preventDefault();
        k.pickFor(k.current);
      } else if (e.altKey && key === "l") {
        e.preventDefault();
        k.addTyped();
      } else if (e.altKey && e.key === "Delete" && k.current != null) {
        e.preventDefault();
        k.remove(k.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cols = opening ? "grid-cols-[minmax(0,1fr)_4rem_6rem_2rem] sm:grid-cols-[1.5rem_minmax(0,1fr)_5rem_8rem_8rem_2rem]" : "grid-cols-[minmax(0,1fr)_4rem_6rem_2rem] sm:grid-cols-[1.5rem_minmax(0,1fr)_11rem_5rem_8rem_8rem_2rem]";

  return (
    <form
      ref={formRef}
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!can) return;
        if (edit) {
          run(
            () =>
              updateBill(edit.id, {
                supplierId: Number(supplierId),
                supplierRef: supplierRef.trim(),
                billDate,
                termsDays,
                category,
                ...saleOf(sale),
                lines: parsed,
                vatPct: t.vatPct,
                vatAmount: charged && vatOverride.trim() ? num(vatOverride) : null,
                notes,
                reason,
                requestId: edit.request?.id ?? null,
              }),
            `${edit.number} changed`,
            () => router.replace(`/accounts/bills/${edit.id}`),
          );
          return;
        }
        run(
          () =>
            createBill({
              kind,
              supplierId: Number(supplierId),
              supplierRef: supplierRef.trim(),
              billDate,
              termsDays,
              category,
              ...saleOf(sale),
              lines: parsed,
              vatPct: t.vatPct,
              vatAmount: !opening && charged && vatOverride.trim() ? num(vatOverride) : null,
              notes,
            }),
          "Bill saved",
          (r) => router.replace(`/accounts/bills/${(r as { id: number }).id}`),
        );
      }}
    >
      {edit?.request && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="font-medium">{edit.request.byName ?? "A colleague"} asked:</span> {edit.request.note}
        </p>
      )}
      {edit && (
        <div className="grid gap-1.5 rounded-xl border bg-card p-3">
          <Label htmlFor="b-why">Why is it changed?</Label>
          <Input id="b-why" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Wrong unit cost on line 1" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!edit && (
          <div className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="What is it">
            {(
              [
                ["bill", "Supplier bill"],
                ["opening", "Unpaid from before (opening balance)"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`h-7 rounded-md px-3 text-xs font-medium ${kind === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <span className="ml-auto" />
        <ShortcutsButton list={BILL_SHORTCUTS} />
      </div>

      <section className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Supplier and dates">
        <div className="grid content-start gap-1.5 sm:col-span-2">
          <Label htmlFor="b-sup">Supplier</Label>
          <SupplierSelect
            id="b-sup"
            value={supplierId}
            suppliers={suppliers}
            onChange={(v, s) => {
              setSupplierId(v);
              if (s) setTermsDays(s.termsDays);
            }}
          />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="b-ref">Their invoice no.{opening ? "" : " (required)"}</Label>
          <Input id="b-ref" value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} maxLength={60} placeholder="as printed on the bill" />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="b-date">Bill date</Label>
          <Input id="b-date" type="date" max={today} value={billDate} onChange={(e) => setBillDate(e.target.value)} />
          {!opening && stockStart && <span className="text-xs text-muted-foreground">{intoStock ? "Item lines come into stock." : "Before the stock start: no stock moves."}</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="b-terms">Pay within</Label>
          <TermsSelect id="b-terms" value={termsDays} onChange={setTermsDays} />
          <span className="text-xs text-muted-foreground">Due {longDay(dueDateFor(billDate, termsDays))}</span>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="b-cat">Category</Label>
          <CategorySelect id="b-cat" value={category} onChange={setCategory} />
        </div>
        <div className="grid content-start gap-1.5 sm:col-span-2">
          <Label htmlFor="b-order">Bought for a project or sale</Label>
          <SaleSelect
            id="b-order"
            value={sale}
            orders={orders}
            invoices={invoices}
            projects={projects}
            onChange={(v) => {
              setSale(v);
              if (v) setCategory("cogs");
            }}
          />
        </div>
      </section>

      <section className="grid gap-1.5 rounded-xl border bg-card p-3" aria-label="Lines">
        <div className={`hidden gap-2 border-b pb-1.5 text-xs text-muted-foreground sm:grid ${cols}`}>
          <span>#</span>
          <span>{opening ? "What is still owed (one line is enough)" : "Item and description"}</span>
          {!opening && <span>VAT</span>}
          <span className="text-right">Qty</span>
          <span className="text-right">Unit cost</span>
          <span className="text-right">Total</span>
          <span />
        </div>
        {lines.map((l, i) => {
          const key = l.key!;
          const typedGoods = goods && !l.itemId && !!l.description.trim();
          const cost = num(l.unitCost);
          const avg = l.stock?.avgCost ?? null;
          return (
            <div key={key} data-bill-line={key} onFocusCapture={() => setCurrent(key)} className={`grid items-start gap-2 rounded-md py-1 ${cols} ${current === key ? "bg-muted/40" : ""}`}>
              <span className="hidden pt-2 text-xs text-muted-foreground tabular-nums sm:block">{i + 1}</span>
              <div className="grid min-w-0 gap-1">
                <div className="flex items-center gap-1">
                  {!opening && (
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Pick an item" title="Pick an item (F2)" onClick={() => pickFor(key)}>
                      <PackagePlus />
                    </Button>
                  )}
                  <Input aria-label="Description" value={l.description} onChange={(e) => setLine(key, { description: e.target.value })} placeholder={opening ? `Opening balance ${supplierRef}`.trim() : "Type, or pick an item (F2)"} />
                </div>
                {!opening && (l.itemSku || typedGoods) && (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
                    {l.itemSku && <ItemChip sku={l.itemSku} onClear={() => setLine(key, { itemId: null, itemSku: null, trackSerials: false, serials: "", stock: null })} />}
                    {l.itemId && l.stock?.trackStock && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        Now <StockBadge item={{ ...l.stock, kind: "goods" }} />
                        {intoStock && num(l.qty) > 0 && <span className="text-emerald-700 dark:text-emerald-400">→ +{num(l.qty)} into stock</span>}
                      </span>
                    )}
                    {l.itemId && l.stock && !l.stock.trackStock && <span className="text-xs text-muted-foreground">Keeps no stock</span>}
                    {avg != null && avg > 0 && cost > 0 && (
                      <span className={`text-xs tabular-nums ${cost > avg * 1.05 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`} title="The average cost of what is in stock now">
                        Avg cost {amount(avg)}
                      </span>
                    )}
                    {typedGoods && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs text-amber-700 hover:underline dark:text-amber-400" onClick={() => pickFor(key)}>
                        <TriangleAlert className="size-3.5" /> Not an item: it won&apos;t go into stock. Link or add it
                      </button>
                    )}
                  </span>
                )}
                {!opening && l.itemId && (l.stock?.trackStock || l.trackSerials) && <SerialsField qty={num(l.qty)} value={l.serials ?? ""} onChange={(v) => setLine(key, { serials: v })} label="Serial numbers received" open={!!l.trackSerials} />}
              </div>
              {!opening && (
                <span className="col-span-4 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <TaxCodeSelect value={l.taxCode} onChange={(v) => setLine(key, { taxCode: v })} />
                </span>
              )}
              <Input aria-label="Quantity" inputMode="decimal" className="text-right" value={l.qty} onChange={(e) => setLine(key, { qty: e.target.value })} />
              <Input aria-label="Unit cost before VAT" inputMode="decimal" className="text-right" value={l.unitCost} onChange={(e) => setLine(key, { unitCost: e.target.value })} placeholder="AED" />
              <span className="hidden pt-2 text-right text-sm tabular-nums sm:block">{money(lineCost({ qty: num(l.qty), unitCost: cost }))}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove line" title="Remove line (Alt+Delete)" disabled={lines.length === 1} onClick={() => remove(key)}>
                <Trash2 />
              </Button>
            </div>
          );
        })}
        <div className="mt-1 flex flex-wrap items-center gap-2 border-t pt-2">
          {!opening && (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => pickFor(null)} title="Alt+N">
              <PackagePlus /> Add item
            </Button>
          )}
          <Button type="button" variant={opening ? "outline" : "ghost"} size="sm" className="w-fit" onClick={addTyped} title="Alt+L">
            <Plus /> {opening ? "Line" : "Typed line"}
          </Button>
          {!opening && (
            <span className="ml-auto hidden items-center gap-1 text-xs text-muted-foreground md:inline-flex">
              <Kbd>Alt</Kbd>+<Kbd>N</Kbd> add item · <Kbd>F2</Kbd> pick for this line · <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> save
            </span>
          )}
        </div>
        {unlinked.length > 0 && intoStock && (
          <p className="mt-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
            {unlinked.length === 1 ? "One goods line is" : `${unlinked.length} goods lines are`} typed, not picked from Items: the cost goes to the accounts but nothing comes into stock. Click “Link or add it” under the line to pick the item, or add it as a new item.
          </p>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="grid content-start gap-1.5 rounded-xl border bg-card p-3" aria-label="Note">
          <Label htmlFor="b-notes">Note</Label>
          <Textarea id="b-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Optional, for us (not printed for the supplier)" />
        </section>
        <section className="grid content-start gap-1 rounded-xl border bg-card p-3 text-sm" aria-label="Totals">
          <div className="text-xs text-muted-foreground">
            {parsed.length} line{parsed.length === 1 ? "" : "s"}
            {intoStock && stockUnits > 0 ? ` · ${stockUnits.toLocaleString("en-US", { maximumFractionDigits: 2 })} unit${stockUnits === 1 ? "" : "s"} into stock` : ""}
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{money(t.subtotal)}</span>
          </div>
          {!opening && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">VAT</span>
              {charged ? <Input aria-label="VAT amount on their invoice" title="Type the VAT amount only when their invoice shows a different figure" inputMode="decimal" className="h-7 w-28 text-right" value={vatOverride} onChange={(e) => setVatOverride(e.target.value)} placeholder={String(t.vat)} /> : <span className="tabular-nums">{money(0)}</span>}
            </div>
          )}
          {t.selfAssessed > 0 && (
            <div className="flex justify-between text-xs text-muted-foreground" title="Not paid to the supplier: we report it and reclaim it on the VAT return">
              <span>Reverse charge VAT, ours to report</span>
              <span className="tabular-nums">{money(t.selfAssessed)}</span>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t pt-2">
            <span className="font-semibold">Total</span>
            <span className="text-lg font-semibold tabular-nums">{money(t.total)}</span>
          </div>
          <Button type="submit" className="mt-2" pending={pending} disabled={!can} title={can ? "Ctrl+Enter" : why}>
            <Save /> {edit ? "Save changes" : "Save bill"}
          </Button>
          {!can && <span className="text-center text-xs text-muted-foreground">{why}</span>}
        </section>
      </div>

      <ItemPickerDialog open={picking} onOpenChange={setPicking} onPick={picked} mode="purchase" multi initialQuery={pickQuery} />
    </form>
  );
}

/** A saved expense opened for an admin to correct (updateExpense), with its own payment. */
export interface ExpenseEdit {
  id: number;
  number: string;
  values: { paidOn: string; category: string; supplierId: string; paidTo: string; description: string; amount: string; taxCode: string; method: "cash" | "bank"; reference: string; orderId: string; notes: string };
  bankAccountId: number | null;
  request: { id: number; note: string; byName: string | null } | null;
}

/** Money spent on the spot: the expense and its payment in one step. With `edit`, a saved one corrected by an admin. */
export function ExpenseDialog({ suppliers, orders, invoices, projects = [], defaultOpen = false, accounts = [], edit = null, presetProject = null }: { suppliers: SupplierOption[]; orders: OrderOption[]; invoices: OrderOption[]; projects?: OrderOption[]; /** A new expense for this project (its deal id). */ presetProject?: number | null; defaultOpen?: boolean; accounts?: BankOption[]; edit?: ExpenseEdit | null }) {
  const [open, setOpen] = useState(defaultOpen);
  const [pending, run] = useRun();
  const blank = edit ? edit.values : { paidOn: dubaiToday(), category: "transport", supplierId: "", paidTo: "", description: "", amount: "", taxCode: "OS", method: "cash" as "cash" | "bank", reference: "", orderId: presetProject ? `p${presetProject}` : "", notes: "" };
  const [f, setF] = useState(blank);
  const [bankAccountId, setBankAccountId] = useState<number | null>(edit?.bankAccountId ?? null);
  const firstReason = edit?.request ? `As asked by ${edit.request.byName ?? "a colleague"}: ${edit.request.note}`.slice(0, 300) : "";
  const [reason, setReason] = useState(firstReason);
  const t = billTax([{ qty: 1, unitCost: num(f.amount), taxCode: f.taxCode }]);
  const can = num(f.amount) > 0 && f.description.trim().length >= 2 && (!!f.supplierId || !!f.paidTo.trim()) && (f.method === "cash" || !!f.reference.trim()) && (!edit || reason.trim().length >= 3);
  const values = () => ({
    paidOn: f.paidOn,
    category: f.category,
    supplierId: f.supplierId ? Number(f.supplierId) : null,
    paidTo: f.paidTo,
    description: f.description,
    amount: num(f.amount),
    taxCode: f.taxCode as PurchaseCode,
    method: f.method,
    reference: f.reference,
    bankAccountId: pickedAccount(accounts, f.method, bankAccountId),
    ...saleOf(f.orderId),
    notes: f.notes,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setF(blank);
          setBankAccountId(edit?.bankAccountId ?? null);
          setReason(firstReason);
        }
      }}
    >
      <DialogTrigger
        render={
          edit ? (
            <Button variant="outline" size="sm">
              <Pencil /> Edit
            </Button>
          ) : (
            <Button size="sm">
              <HandCoins /> New expense
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{edit ? `Edit ${edit.number}` : "New expense"}</DialogTitle>
          <DialogDescription>{edit ? "Keeps its number; its payment changes with it. The ledger entry is reversed and posted again." : "Paid on the spot. For a supplier invoice paid later, use Bills."}</DialogDescription>
        </DialogHeader>
        {edit?.request && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <span className="font-medium">{edit.request.byName ?? "A colleague"} asked:</span> {edit.request.note}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ex-date">Date paid</Label>
            <Input id="ex-date" type="date" max={dubaiToday()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ex-cat">Category</Label>
            <CategorySelect id="ex-cat" value={f.category} onChange={(v) => setF({ ...f, category: v })} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ex-sup">Paid to</Label>
          <SupplierSelect id="ex-sup" value={f.supplierId} suppliers={suppliers} allowNone="Not a supplier: type the name below" onChange={(v) => setF({ ...f, supplierId: v })} />
          {!f.supplierId && <Input aria-label="Who was paid" value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} placeholder="e.g. ENOC, DEWA, landlord, staff name" maxLength={120} />}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ex-desc">What for</Label>
          <Input id="ex-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Fuel for delivery van, October" maxLength={300} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ex-amt">Amount before VAT</Label>
            <Input id="ex-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="AED" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ex-vat">VAT on the receipt</Label>
            <TaxCodeSelect id="ex-vat" value={f.taxCode} onChange={(v) => setF({ ...f, taxCode: v })} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Paid by · total {money(t.total)}</span>
          <MethodToggle value={f.method} onChange={(m) => setF({ ...f, method: m })} />
        </div>
        <AccountPicker id="ex-acc" accounts={accounts} method={f.method} value={bankAccountId} onChange={setBankAccountId} />
        {f.method === "bank" && (
          <div className="grid gap-1.5">
            <Label htmlFor="ex-ref">Bank reference (required)</Label>
            <Input id="ex-ref" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="transfer / FT number" maxLength={120} />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="ex-order">For a project or sale (optional)</Label>
          <SaleSelect id="ex-order" value={f.orderId} orders={orders} invoices={invoices} projects={projects} onChange={(v) => setF({ ...f, orderId: v })} />
        </div>
        {edit && (
          <div className="grid gap-1.5">
            <Label htmlFor="ex-why">Why is it changed?</Label>
            <Input id="ex-why" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Amount typed wrong" />
          </div>
        )}
        <DialogFooter>
          <Button
            data-dialog-save
            pending={pending}
            disabled={!can}
            onClick={() =>
              edit
                ? run(() => updateExpense(edit.id, { ...values(), reason, requestId: edit.request?.id ?? null }), `${edit.number} changed`, () => setOpen(false))
                : run(() => createExpense(values()), "Expense saved", () => setOpen(false))
            }
          >
            <Save /> {edit ? "Save changes" : "Save expense"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PayBillDialog({ billId, number, balance, billDate, accounts = [] }: { billId: number; number: string; balance: number; billDate: string; accounts?: BankOption[] }) {
  const [open, setOpen] = useState(false);
  const [pending, run] = useRun();
  const [f, setF] = useState({ paidOn: dubaiToday(), amount: String(balance), method: "bank" as "cash" | "bank", reference: "", notes: "" });
  const [bankAccountId, setBankAccountId] = useState<number | null>(null);
  const amount = num(f.amount);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // what was owed or left may have changed since the page loaded (a debit note, a payment): start from today's figures
        if (o) {
          setF({ paidOn: dubaiToday(), amount: String(balance), method: "bank", reference: "", notes: "" });
          setBankAccountId(null);
        }
        setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm">
            <Wallet /> Pay
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pay {number}</DialogTitle>
          <DialogDescription>Still to pay: {money(balance)}. A part payment leaves the rest open.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="pb-amount">Amount (AED)</Label>
            <Input id="pb-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pb-date">Date paid</Label>
            <Input id="pb-date" type="date" min={billDate} max={dubaiToday()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Paid by</span>
          <MethodToggle value={f.method} onChange={(m) => setF({ ...f, method: m })} />
        </div>
        <AccountPicker id="pb-acc" accounts={accounts} method={f.method} value={bankAccountId} onChange={setBankAccountId} />
        <div className="grid gap-1.5">
          <Label htmlFor="pb-ref">{f.method === "bank" ? "Bank reference (required)" : "Reference"}</Label>
          <Input id="pb-ref" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder={f.method === "bank" ? "transfer / FT number" : "optional"} maxLength={120} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pb-notes">Note</Label>
          <Input id="pb-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="optional" maxLength={500} />
        </div>
        <DialogFooter>
          <Button
            pending={pending}
            disabled={!(amount > 0) || amount > balance + 0.001 || (f.method === "bank" && !f.reference.trim())}
            onClick={() => run(() => recordSupplierPayment(billId, { ...f, amount, bankAccountId: pickedAccount(accounts, f.method, bankAccountId) }), "Payment saved", () => setOpen(false))}
          >
            <Receipt /> Save payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VoidSupplierPaymentButton({ paymentId, number }: { paymentId: number; number: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Void payment ${number}`}
      title="Void this payment (entered by mistake)"
      pending={pending}
      onClick={() => {
        const why = prompt(`Void ${number}? It stays on record, crossed out. Why?`);
        if (why) run(() => voidSupplierPayment(paymentId, why), "Payment voided");
      }}
    >
      <Undo2 />
    </Button>
  );
}

/**
 * Books a saved bill or expense to another project, order or invoice (or off one). Works once it is paid or its items
 * are in stock: only what the cost is booked against changes.
 */
export function MoveBillDialog({ billId, number, current, orders, invoices, projects }: { billId: number; number: string; /** "p185", "o12", "i34" or "". */ current: string; orders: OrderOption[]; invoices: OrderOption[]; projects: OrderOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" title="Book it to a project, order or invoice">
            <FolderInput /> Move
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">{open && <MoveBillBody billId={billId} number={number} current={current} orders={orders} invoices={invoices} projects={projects} onDone={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  );
}

function MoveBillBody({ billId, number, current, orders, invoices, projects, onDone }: { billId: number; number: string; current: string; orders: OrderOption[]; invoices: OrderOption[]; projects: OrderOption[]; onDone: () => void }) {
  const [pending, run] = useRun();
  const [sale, setSale] = useState(current);
  const [reason, setReason] = useState("");
  return (
    <>
      <DialogHeader>
        <DialogTitle>Move {number}</DialogTitle>
        <DialogDescription>Books its cost to another project, order or invoice. Amounts, payments and stock stay as they are.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="mb-sale">Booked to</Label>
        <SaleSelect id="mb-sale" value={sale} onChange={setSale} orders={orders} invoices={invoices} projects={projects} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="mb-reason">Why</Label>
        <Input id="mb-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. bought for the biometric project" maxLength={300} />
      </div>
      <DialogFooter>
        <Button pending={pending} disabled={sale === current || reason.trim().length < 3} onClick={() => run(() => moveBillSale(billId, { ...saleOf(sale), reason }), `${number} moved`, onDone)}>
          <FolderInput /> Move
        </Button>
      </DialogFooter>
    </>
  );
}

export function VoidBillButton({ billId, number, expense }: { billId: number; number: string; expense: boolean }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="outline"
      size="sm"
      title={expense ? "Void this expense and its payment (entered by mistake)" : "Void this bill (entered by mistake). Void its payments first."}
      pending={pending}
      onClick={() => {
        const why = prompt(`Void ${number}? It stays on record, crossed out, and leaves every total. Why?`);
        if (why) run(() => voidBill(billId, why), `${number} voided`);
      }}
    >
      <Ban /> Void
    </Button>
  );
}

export interface SupplierBilling {
  id: number;
  name: string;
  trn: string;
  email: string;
  address: string;
  termsDays: number;
  bankName: string;
  iban: string;
}

/** Edits the supplier (the shared form: contact, phone, what they supply, TRN, terms, bank). */
export function SupplierBillingDialog({ supplier }: { supplier: SupplierBilling }) {
  return <SupplierDialog mode="accounts" supplierId={supplier.id} />;
}
