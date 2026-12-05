"use client";

import { FileCheck2, PackagePlus, Plus, RotateCcw, Save, Trash2, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { createInvoice, customerBilling, updateInvoice } from "@/app/(app)/accounts/actions";
import { BackButton } from "@/components/back-button";
import { dialogOpen, ShortcutsButton } from "@/components/doc-shortcuts";
import { amount, ItemChip, ItemPickerDialog, Kbd, marginPct, SerialsField, serialList, ShortageNote, StockBadge, type PickedItem } from "@/components/item-picker";
import { DealPicker, type PickedDeal } from "@/components/deal-picker";
import { CustomerPicker, type PickedCustomer } from "@/components/party-pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, termLines, termsLabel, TERMS_OPTIONS } from "@/lib/invoicing";
import { lineTotal, longDay, money } from "@/lib/quotation";
import { docTax, SALES_TAX_CODES, taxCodeLabel, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";

type LineKind = "product" | "service";
/** What the form knows of a picked item's stock and cost (serial numbers, shortage warning, margin). */
export type LineStockInfo = { trackStock: boolean; trackSerials: boolean; onHand: number; unit: string; avgCost?: number | null; purchasePrice?: number | null; reorderLevel?: number | null };
type Line = { key: number; description: string; lineKind: LineKind; taxCode: string; qty: string; unitPrice: string; itemId: number | null; itemSku: string | null; stock?: LineStockInfo | null; serials?: string };
const TAX_OPTIONS = taxCodeOptions(SALES_TAX_CODES);

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};
/** The cost a line's margin is worked from: the average cost of the stock, else the last purchase price. */
const costOf = (s?: LineStockInfo | null) => (s?.avgCost && s.avgCost > 0 ? s.avgCost : (s?.purchasePrice ?? null));

export interface InvoiceFormValues {
  company: PickedCustomer | null;
  address: string;
  trn: string;
  quote: { id: number; number: string } | null;
  termsDays: number;
  vatPct: number;
  lines: { description: string; qty: number; unitPrice: number; lineKind: LineKind; taxCode?: string; itemId?: number | null; itemSku?: string | null; stock?: LineStockInfo | null; serials?: string[] }[];
  /** What a new line starts as: products for a trader, services for a service provider. */
  lineKind?: LineKind;
  /** A product sale (default) or a project's invoice. */
  kind?: "product" | "project";
  /** The deal or project it is for (from the quote, or the saved invoice). */
  deal?: PickedDeal | null;
  /** Printed under the totals: the note and the terms (one per line). */
  notes: string;
  terms: string;
}

/** Inventory › Settings: lines picked from Items only, and whether "+ New item" is offered (selling short allowed). */
export interface InvoiceLineRules {
  itemsOnly: boolean;
  allowNew: boolean;
}

/** The Product / Service label of a line. */
function KindBadge({ kind }: { kind: LineKind }) {
  return <span className={`inline-flex h-6 w-fit items-center rounded-md px-2 text-xs font-medium ${kind === "service" ? "bg-violet-500/10 text-violet-700 dark:text-violet-300" : "bg-sky-500/10 text-sky-700 dark:text-sky-300"}`}>{kind === "service" ? "Service" : "Product"}</span>;
}

/** An issued invoice opened for an admin to correct (updateInvoice). */
export interface InvoiceEdit {
  id: number;
  number: string;
  issueDate: string;
  customerRef: string;
  /** Made from an order or a quote: the customer stays. */
  customerLocked: boolean;
  /** The change request this edit carries out. */
  request: { id: number; note: string; byName: string | null } | null;
}

const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "Enter"], "Issue the invoice (or save the changes)"],
  [["Alt", "N"], "Add a line and pick its item"],
  [["F2"], "Pick an item for the line you are on"],
  [["Alt", "L"], "Add a typed line"],
  [["Alt", "Delete"], "Remove the line you are on"],
  [["Alt", "C"], "Go to the customer"],
  [["?"], "Show these shortcuts"],
];

/** A tax invoice typed directly, or filled in from a quote. No sales order is needed. With `edit`, an issued one corrected by an admin. */
export function InvoiceForm({
  initial,
  nextNumber,
  ourTrn,
  stockStart = null,
  edit = null,
  rules = { itemsOnly: false, allowNew: true },
  defaults,
}: {
  initial: InvoiceFormValues;
  nextNumber: string;
  /** Without our TRN the invoice cannot be issued. */ ourTrn: string;
  /** From this day invoices take stock: serial numbers and shortages are shown. */ stockStart?: string | null;
  edit?: InvoiceEdit | null;
  rules?: InvoiceLineRules;
  /** The note and terms from Accounts › Settings, to go back to. */
  defaults: { notes: string; terms: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = dubaiToday();
  const [company, setCompany] = useState<PickedCustomer | null>(initial.company);
  const [address, setAddress] = useState(initial.address);
  const [trn, setTrn] = useState(initial.trn);
  const [issueDate, setIssueDate] = useState(edit?.issueDate ?? today);
  const [termsDays, setTermsDays] = useState(initial.termsDays);
  const [customerRef, setCustomerRef] = useState(edit?.customerRef ?? "");
  const [notes, setNotes] = useState(initial.notes);
  const [terms, setTerms] = useState(initial.terms);
  // the type and deal are chosen only on a new direct invoice; from a quote or when editing they stay as they are
  const fixedKind = !!initial.quote || !!edit;
  const [kind, setKind] = useState<"product" | "project">(initial.deal?.kind === "project" ? "project" : (initial.kind ?? "product"));
  const [deal, setDeal] = useState<PickedDeal | null>(initial.deal ?? null);
  const project = kind === "project";
  const [reason, setReason] = useState(edit?.request ? `As asked by ${edit.request.byName ?? "a colleague"}: ${edit.request.note}`.slice(0, 300) : "");
  const firstCode = initial.vatPct > 0 ? "SR" : "ZR";
  // line keys: the first lines are 1..n on the server and in the browser alike; lines added later count on from there
  const seq = useRef(Math.max(initial.lines.length, 1));
  const nextKey = () => ++seq.current;
  const blank = (ls: Line[], lineKind: LineKind = project ? "product" : (initial.lineKind ?? "product"), key = nextKey()): Line => ({ key, description: "", lineKind, taxCode: ls.at(-1)?.taxCode ?? firstCode, qty: "1", unitPrice: "", itemId: null, itemSku: null });
  const [lines, setLines] = useState<Line[]>(() =>
    initial.lines.length
      ? initial.lines.map((l, i) => ({ key: i + 1, description: l.description, lineKind: l.lineKind, taxCode: l.taxCode ?? firstCode, qty: String(l.qty), unitPrice: String(l.unitPrice), itemId: l.itemId ?? null, itemSku: l.itemSku ?? null, stock: l.stock ?? null, serials: (l.serials ?? []).join("\n") }))
      : [{ key: 1, description: "", lineKind: initial.lineKind ?? "product", taxCode: firstCode, qty: "1", unitPrice: "", itemId: null, itemSku: null }],
  );
  // the line the cursor is on (shortcuts work on it), and the line the item list fills
  const [current, setCurrent] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const target = useRef<number | null>(null);

  // stock moves with this invoice: its date is on or after the stock start
  const moves = !!stockStart && !!issueDate && issueDate >= stockStart;
  const parsed = lines
    .map((l) => ({ description: l.description.trim(), qty: num(l.qty), unitPrice: num(l.unitPrice), lineKind: (project && !l.itemId ? "service" : l.lineKind) as LineKind, taxCode: l.taxCode as (typeof SALES_TAX_CODES)[number], itemId: l.itemId, serials: moves && l.itemId && l.stock?.trackStock ? serialList(l.serials ?? "") : [] }))
    .filter((l) => l.description && l.qty > 0);
  const t = docTax(parsed.map((l) => ({ net: lineTotal(l), code: l.taxCode })));
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  // a line from the item list: name (and specs), price, VAT code, goods or service, and what is in stock
  const fromItem = (it: PickedItem): Partial<Line> => ({
    description: it.description ? `${it.name}, ${it.description}` : it.name,
    unitPrice: it.salePrice != null ? String(it.salePrice) : "",
    taxCode: (SALES_TAX_CODES as readonly string[]).includes(it.taxCode) ? it.taxCode : firstCode,
    lineKind: it.kind === "service" ? "service" : "product",
    itemId: it.id,
    itemSku: it.sku,
    stock: { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit, avgCost: it.avgCost ?? null, purchasePrice: it.purchasePrice, reorderLevel: it.reorderLevel ?? null },
    serials: "",
  });
  const focusLine = (key: number, field: "Quantity" | "Description" = "Quantity") =>
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-line="${key}"] [aria-label="${field}"]`)?.select(), 60);
  /** Opens the item list for a line; null = a new line at the end (an empty last line is used instead). */
  const pickFor = (key: number | null) => {
    const last = lines.at(-1);
    target.current = key ?? (last && !last.description.trim() && !last.itemId ? last.key : null);
    setPicking(true);
  };
  const picked = (it: PickedItem, more: boolean) => {
    const key = target.current ?? nextKey();
    const patch = fromItem(it);
    setLines((ls) => (ls.some((l) => l.key === key) ? ls.map((l) => (l.key === key ? { ...l, ...patch } : l)) : [...ls, { ...blank(ls, "product", key), ...patch }]));
    // Shift+Enter: the next pick goes on a new line
    target.current = more ? null : key;
    if (!more) focusLine(key);
  };
  const addTyped = (lineKind?: LineKind) => {
    const key = nextKey();
    setLines((ls) => [...ls, blank(ls, lineKind, key)]);
    focusLine(key, "Description");
  };
  const remove = (key: number) => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== key) : ls));

  // typed lines on a product sale, while Inventory asks for lines from Items
  const unpicked = rules.itemsOnly && !project ? parsed.filter((l) => !l.itemId).length : 0;
  const needDeal = !fixedKind && project && !deal;
  const tooManySerials = lines.some((l) => serialList(l.serials ?? "").length > num(l.qty));
  const can = !!company && !!ourTrn && parsed.length > 0 && t.total > 0 && !!issueDate && (!edit || reason.trim().length >= 3) && !unpicked && !needDeal && !tooManySerials;
  const why = !company ? "Pick the customer" : needDeal ? "Pick the project" : unpicked ? "Pick every line from Items" : tooManySerials ? "A line has more serial numbers than its quantity" : edit && reason.trim().length < 3 ? "Say why it is changed" : "Add at least one priced line";
  const pick = (c: PickedCustomer | null) => {
    setCompany(c);
    // a deal belongs to its customer
    if (deal && deal.companyId !== c?.id && !fixedKind) setDeal(null);
    if (!c) {
      setAddress("");
      setTrn("");
      return;
    }
    start(async () => {
      try {
        const b = await customerBilling(c.id);
        setAddress(b.address);
        setTrn(b.trn);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const save = () =>
    start(async () => {
      try {
        if (edit) {
          await updateInvoice(edit.id, { companyId: company!.id, issueDate, termsDays, customerAddress: address, customerRef, notes, terms, vatPct: t.vatPct, lines: parsed, reason, requestId: edit.request?.id ?? null });
          toast.success(`Invoice ${edit.number} changed`);
          router.replace(`/accounts/invoices/${edit.id}`);
          router.refresh();
          return;
        }
        const r = await createInvoice({ companyId: company!.id, quoteId: initial.quote?.id ?? null, kind, dealId: initial.quote ? null : (deal?.id ?? null), issueDate, termsDays, customerAddress: address, customerRef, notes, terms, vatPct: t.vatPct, lines: parsed });
        toast.success(`Invoice ${r.number} issued`);
        router.replace(`/accounts/invoices/${r.id}`);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  // keyboard shortcuts (the latest state through a ref, so the listener is added once)
  const keys = useRef({ can, why, save, pickFor, addTyped, remove, current, pending, itemsOnly: rules.itemsOnly });
  useEffect(() => {
    keys.current = { can, why, save, pickFor, addTyped, remove, current, pending, itemsOnly: rules.itemsOnly };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen()) return;
      const k = keys.current;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (e.key === "Enter" || key === "s")) {
        e.preventDefault();
        if (k.pending) return;
        if (k.can) k.save();
        else toast.error(k.why);
      } else if (e.altKey && key === "n") {
        e.preventDefault();
        k.pickFor(null);
      } else if (e.key === "F2" || (e.altKey && key === "i")) {
        e.preventDefault();
        k.pickFor(k.current);
      } else if (e.altKey && key === "l" && !k.itemsOnly) {
        e.preventDefault();
        k.addTyped();
      } else if (e.altKey && e.key === "Delete" && k.current != null) {
        e.preventDefault();
        k.remove(k.current);
      } else if (e.altKey && key === "c") {
        e.preventDefault();
        document.getElementById("in-co")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const terms_: number[] = TERMS_OPTIONS.includes(termsDays as (typeof TERMS_OPTIONS)[number]) ? [...TERMS_OPTIONS] : [...TERMS_OPTIONS, termsDays].sort((a, b) => a - b);
  // what the goods cost us, for the lines whose cost is known (never printed)
  const costed = lines.filter((l) => l.itemId && costOf(l.stock) != null && num(l.qty) > 0 && l.description.trim());
  const cost = costed.reduce((s, l) => s + num(l.qty) * (costOf(l.stock) ?? 0), 0);
  const costedNet = costed.reduce((s, l) => s + lineTotal({ qty: num(l.qty), unitPrice: num(l.unitPrice) }), 0);
  const qty = parsed.reduce((s, l) => s + l.qty, 0);
  const termCount = termLines(terms).length;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={edit ? `/accounts/invoices/${edit.id}` : "/accounts/invoices"} />
        <div className="grid min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">{edit ? `Edit ${edit.number}` : `New invoice${initial.quote ? ` from ${initial.quote.number}` : ""}`}</h1>
          <span className="truncate text-xs text-muted-foreground">{edit ? "Keeps its number. The ledger entry is reversed and posted again, and the invoice History keeps what it said before." : `Will be ${nextNumber}. Once issued only an admin can edit it.`}</span>
        </div>
        <ShortcutsButton list={SHORTCUTS} />
        <Button size="sm" pending={pending} disabled={!can} onClick={save} title={can ? "Ctrl+Enter" : why}>
          {edit ? <Save /> : <FileCheck2 />} {edit ? "Save changes" : "Issue invoice"}
        </Button>
      </div>

      {edit?.request && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="font-medium">{edit.request.byName ?? "A colleague"} asked:</span> {edit.request.note}
        </p>
      )}
      {edit && (
        <div className="grid gap-1.5 rounded-xl border bg-card p-3">
          <Label htmlFor="in-why">Why is it changed?</Label>
          <Input id="in-why" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Wrong unit price on line 2" />
        </div>
      )}

      {!ourTrn && <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">Our TRN is not set. An admin adds it in Admin › Settings › Company & branding; a tax invoice must show it.</p>}

      {/* who, which deal, dates and terms: one band across the page, so the lines get the full width */}
      <section className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Customer and terms">
        {!fixedKind && (
          <div className="grid grid-cols-2 self-end rounded-lg bg-muted p-0.5 text-sm sm:col-span-2 lg:col-span-1" role="radiogroup" aria-label="Invoice type">
            {(["product", "project"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                className={`rounded-md px-2 py-1 font-medium ${kind === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => {
                  setKind(k);
                  if (deal && deal.kind !== k) setDeal(null);
                }}
              >
                {k === "product" ? "Product sale" : "Project"}
              </button>
            ))}
          </div>
        )}
        <div className={`grid content-start gap-1.5 ${fixedKind ? "sm:col-span-2" : "lg:col-span-2"}`}>
          <Label htmlFor="in-co">Customer</Label>
          <CustomerPicker id="in-co" value={company} onChange={pick} locked={!!initial.quote || !!edit?.customerLocked} />
          {company && !trn && <span className="text-xs text-amber-700 dark:text-amber-400">No TRN saved. Fine if they are not VAT registered.</span>}
          {company && trn && <span className="text-xs text-muted-foreground">TRN {trn}</span>}
        </div>
        {(!fixedKind || deal) && (
          <div className="grid content-start gap-1.5">
            <Label htmlFor="in-deal">{project ? "Project" : "Deal"}</Label>
            <DealPicker
              id="in-deal"
              kind={kind}
              companyId={company?.id ?? null}
              value={deal}
              locked={fixedKind}
              onChange={(x) => {
                setDeal(x);
                // picking a deal first fills in its customer
                if (x && x.companyId !== company?.id && !initial.quote && !edit?.customerLocked) pick({ id: x.companyId, name: x.companyName });
              }}
            />
            {!fixedKind && <span className="text-xs text-muted-foreground">{project ? "Its bills, expenses and invoices add up in Accounts › Projects." : "Optional. An open deal invoiced here moves to Won."}</span>}
          </div>
        )}
        <div className="grid content-start gap-1.5 sm:col-span-2 lg:row-span-2">
          <Label htmlFor="in-addr">Address on the invoice</Label>
          <Textarea id="in-addr" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} placeholder="A tax invoice needs the customer's address" />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="in-date">Invoice date</Label>
          <Input id="in-date" type="date" max={today} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          {stockStart && <span className="text-xs text-muted-foreground">{moves ? "Item lines take stock out." : "Before the stock start: no stock moves."}</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="in-terms">Credit terms</Label>
          <NativeSelect id="in-terms" value={String(termsDays)} onChange={(e) => setTermsDays(Number(e.target.value))}>
            {terms_.map((d) => (
              <NativeSelectOption key={d} value={String(d)}>
                {termsLabel(d)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-xs text-muted-foreground">Due {issueDate ? longDay(dueDateFor(issueDate, termsDays)) : "-"}</span>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="in-ref">Customer PO / LPO number</Label>
          <Input id="in-ref" value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} maxLength={60} placeholder="Optional" />
        </div>
      </section>

      <section className="grid content-start gap-1.5 rounded-xl border bg-card p-3" aria-label="Lines">
        <div className="hidden grid-cols-[1.5rem_minmax(0,1fr)_6.5rem_5rem_7.5rem_8.5rem_7.5rem_2rem] gap-2 border-b pb-1.5 text-xs text-muted-foreground sm:grid">
          <span>#</span>
          <span>Item and description</span>
          <span>Type</span>
          <span className="text-right">Qty</span>
          <span className="text-right">Unit price</span>
          <span>VAT</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        {lines.map((l, i) => {
          const c = costOf(l.stock);
          const price = num(l.unitPrice);
          const m = l.itemId ? marginPct(price, c) : null;
          return (
            <div
              key={l.key}
              data-line={l.key}
              onFocusCapture={() => setCurrent(l.key)}
              className={`grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-2 rounded-md py-1 sm:grid-cols-[1.5rem_minmax(0,1fr)_6.5rem_5rem_7.5rem_8.5rem_7.5rem_2rem] ${current === l.key ? "bg-muted/40" : ""}`}
            >
              <span className="hidden pt-2 text-xs text-muted-foreground tabular-nums sm:block">{i + 1}</span>
              <div className="grid min-w-0 gap-1">
                {rules.itemsOnly && !l.itemId && (!project || (l.lineKind === "product" && !l.description)) ? (
                  <Button type="button" variant="outline" className="w-full min-w-0 justify-start font-normal text-muted-foreground" onClick={() => pickFor(l.key)}>
                    <PackagePlus /> <span className="truncate">{l.description ? `Pick an item for “${l.description}”` : "Search items: SKU, part number or name… (F2)"}</span>
                  </Button>
                ) : (
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Pick an item" title="Pick an item (F2)" onClick={() => pickFor(l.key)}>
                      <PackagePlus />
                    </Button>
                    <Input aria-label="Description" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} placeholder={project && !l.itemId ? "e.g. Installation and programming" : "Type, or pick an item (F2)"} maxLength={500} />
                  </div>
                )}
                {(l.itemSku || (l.itemId && l.stock)) && (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
                    {l.itemSku && <ItemChip sku={l.itemSku} onClear={() => set(l.key, { itemId: null, itemSku: null, stock: null, serials: "" })} />}
                    {l.stock?.trackStock && <StockBadge item={{ ...l.stock, kind: "goods" }} />}
                    {moves && l.stock?.trackStock && <ShortageNote qty={num(l.qty)} onHand={l.stock.onHand} unit={l.stock.unit} />}
                    {c != null && (
                      <span className="text-xs text-muted-foreground tabular-nums" title="Not printed. Average cost of the stock, or the last purchase price">
                        Cost {amount(c)}
                        {m != null && <span className={m < 5 ? " font-medium text-red-600 dark:text-red-400" : ""}> · margin {m}%</span>}
                      </span>
                    )}
                  </span>
                )}
                {moves && l.itemId && l.stock?.trackStock && <SerialsField qty={num(l.qty)} value={l.serials ?? ""} onChange={(v) => set(l.key, { serials: v })} label="Serial numbers sold" open={l.stock.trackSerials} />}
              </div>
              {l.itemId || project || rules.itemsOnly ? (
                <span className="pt-1">
                  <KindBadge kind={l.itemId ? l.lineKind : project && (l.lineKind === "service" || l.description) ? "service" : l.lineKind} />
                </span>
              ) : (
                <NativeSelect aria-label="Product or service" value={l.lineKind} onChange={(e) => set(l.key, { lineKind: e.target.value as LineKind })}>
                  <NativeSelectOption value="product">Product</NativeSelectOption>
                  <NativeSelectOption value="service">Service</NativeSelectOption>
                </NativeSelect>
              )}
              <Input aria-label="Quantity" inputMode="decimal" className="text-right" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} />
              <Input aria-label="Unit price before VAT" inputMode="decimal" className="text-right" value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} placeholder="AED" />
              <NativeSelect aria-label="VAT code" title={TAX_OPTIONS.find((o) => o.code === l.taxCode)?.hint} value={l.taxCode} onChange={(e) => set(l.key, { taxCode: e.target.value })}>
                {TAX_OPTIONS.map((o) => (
                  <NativeSelectOption key={o.code} value={o.code}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <span className="pt-2 text-right text-sm tabular-nums">{money(lineTotal({ qty: num(l.qty), unitPrice: price }))}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove line" title="Remove line (Alt+Delete)" disabled={lines.length === 1} onClick={() => remove(l.key)}>
                <Trash2 />
              </Button>
            </div>
          );
        })}
        <div className="mt-1 flex flex-wrap items-center gap-2 border-t pt-2">
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => pickFor(null)} title="Alt+N">
            <PackagePlus /> Add item
          </Button>
          {!rules.itemsOnly && (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => addTyped()} title="Alt+L">
              <Plus /> Typed line
            </Button>
          )}
          {project && (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => addTyped("service")}>
              <Wrench /> Service line
            </Button>
          )}
          <span className="ml-auto hidden items-center gap-1 text-xs text-muted-foreground md:inline-flex">
            <Kbd>Alt</Kbd>+<Kbd>N</Kbd> add item · <Kbd>F2</Kbd> pick for this line · <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> issue
          </span>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="grid content-start gap-3 rounded-xl border bg-card p-3" aria-label="Notes and terms">
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="in-notes">Note to the customer</Label>
              {notes !== defaults.notes && (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setNotes(defaults.notes)}>
                  <RotateCcw className="size-3" /> Default
                </button>
              )}
            </div>
            <Textarea id="in-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Printed under the totals, e.g. Thank you for your business." />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="in-tc">Terms and conditions, one per line</Label>
              {terms !== defaults.terms && (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setTerms(defaults.terms)}>
                  <RotateCcw className="size-3" /> Default
                </button>
              )}
            </div>
            <Textarea id="in-tc" rows={5} maxLength={4000} value={terms} onChange={(e) => setTerms(e.target.value)} />
            <span className="text-xs text-muted-foreground">
              {termCount} term{termCount === 1 ? "" : "s"}, printed numbered. The defaults are in Accounts › Settings › Invoice notes and terms.
            </span>
          </div>
        </section>

        <section className="grid content-start gap-1 rounded-xl border bg-card p-3 text-sm" aria-label="Totals">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              {parsed.length} line{parsed.length === 1 ? "" : "s"} · {qty.toLocaleString("en-US", { maximumFractionDigits: 2 })} unit{qty === 1 ? "" : "s"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{money(t.subtotal)}</span>
          </div>
          {t.parts.length > 1 ? (
            t.parts.map((p) => (
              <div key={p.code} className="flex justify-between">
                <span className="text-muted-foreground">
                  VAT {taxCodeLabel(p.code)} on {amount(p.net)}
                </span>
                <span className="tabular-nums">{money(p.tax)}</span>
              </div>
            ))
          ) : (
            <div className="flex justify-between">
              <span className="text-muted-foreground">VAT{t.parts[0] ? ` ${taxCodeLabel(t.parts[0].code)}` : ""}</span>
              <span className="tabular-nums">{money(t.vat)}</span>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t pt-2">
            <span className="font-semibold">Total</span>
            <span className="text-lg font-semibold tabular-nums">{money(t.total)}</span>
          </div>
          {costed.length > 0 && (
            <div className="mt-2 grid gap-0.5 rounded-lg bg-muted/50 p-2 text-xs" title="Not printed on the invoice">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Cost of the {costed.length === parsed.length ? "goods" : `${costed.length} costed line${costed.length === 1 ? "" : "s"}`}</span>
                <span className="tabular-nums">{money(Math.round(cost * 100) / 100)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Gross profit{costedNet > 0 ? ` (${Math.round(((costedNet - cost) / costedNet) * 1000) / 10}%)` : ""}</span>
                <span className={`tabular-nums ${costedNet - cost < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{money(Math.round((costedNet - cost) * 100) / 100)}</span>
              </div>
            </div>
          )}
          <Button className="mt-2" pending={pending} disabled={!can} onClick={save} title={can ? "Ctrl+Enter" : why}>
            {edit ? <Save /> : <FileCheck2 />} {edit ? "Save changes" : "Issue invoice"}
          </Button>
          {!can && <span className="text-center text-xs text-muted-foreground">{why}</span>}
        </section>
      </div>

      <ItemPickerDialog open={picking} onOpenChange={setPicking} onPick={picked} allowNew={rules.allowNew} mode="sale" multi />
    </div>
  );
}
