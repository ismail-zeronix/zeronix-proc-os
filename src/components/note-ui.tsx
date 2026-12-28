"use client";

import { DateField } from "@/components/date-field";
import { FileMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createCreditNote, createDebitNote } from "@/app/(app)/invoices/note-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { regimeFor } from "@/lib/tax/regime";
import { dubaiToday } from "@/lib/dates";
import { daysBetween } from "@/lib/invoicing";
import { lineTotal } from "@/lib/quotation";
import { noteVat, taxCodeLabel } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { baseQty, qtyText } from "@/lib/item-units";
import { exact, roundMoney } from "@/lib/money";
import { useMoney, useBook, useVat } from "@/components/app/company-context";

export interface NoteLine {
  id: number;
  description: string;
  qty: number;
  /** A line in cartons can come back by the piece. */
  unit?: string;
  unitPer?: number;
  unitPrice: number;
  taxCode: string;
  /** Value still left to give back, before VAT. */
  left: number;
  isProduct: boolean;
  /** The line moved item stock (sold from stock, or came into stock): its serial numbers that can still go back. */
  stock?: { trackSerials: boolean; serials: string[]; unit?: string } | null;
}

/** The serial numbers going back on one line: tap the ones in the parcel. */
function SerialPick({ all, picked, need, onChange }: { all: string[]; picked: string[]; need: number; onChange: (s: string[]) => void }) {
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap gap-1">
        {all.map((s) => {
          const on = picked.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? picked.filter((x) => x !== s) : [...picked, s])}
              className={`rounded border px-1.5 py-0.5 font-mono text-xs ${on ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
            >
              {s}
            </button>
          );
        })}
      </div>
      <span className={`text-xs ${picked.length === need ? "text-muted-foreground" : "text-warning-fg"}`}>
        {picked.length} of {need} serial number{need === 1 ? "" : "s"} picked
      </span>
    </div>
  );
}

/** What is typed for a line; `pieces`: counted and priced in the item's own unit, of a line in a bigger one. */
type Entry = { qty: string; price: string; pieces?: boolean };

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

/**
 * A credit note (customer) or debit note (supplier) for part of a document: a quantity back, or a lower price, per line.
 * The VAT shown here is the server's rule run on the same figures; the server decides.
 */
export function NoteDialog(p: {
  party: "customer" | "supplier";
  documentId: number;
  number: string;
  documentDate: string;
  lines: NoteLine[];
  /** VAT of the document not yet given back. */
  vatLeft: number;
  /** Value of the document before this note, with VAT, less earlier notes. */
  valueLeft: number;
  paid: number;
  /** Arrived from New credit note or New debit note: opens by itself. */
  defaultOpen?: boolean;
}) {
  const { money } = useMoney();
  const book = useBook();
  // the note follows the paper it corrects: one issued without VAT is given back without VAT
  const registered = useVat(p.documentDate);
  const customer = p.party === "customer";
  const noun = customer ? "credit note" : "debit note";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(!!p.defaultOpen);
  const today = dubaiToday();
  const [date, setDate] = useState(today);
  const [eventDate, setEventDate] = useState(today);
  const [reason, setReason] = useState("");
  const [supplierRef, setSupplierRef] = useState("");
  const [goodsBack, setGoodsBack] = useState(false);
  /** The country's reason code, once someone picked one; until then it follows what the note does. */
  const [reasonCode, setReasonCode] = useState("");
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const [serialsBack, setSerialsBack] = useState<Record<number, string[]>>({});
  const open_lines = p.lines.filter((l) => l.left > 0);
  const entry = (l: NoteLine): Entry => entries[l.id] ?? { qty: "", price: String(l.unitPrice) };
  const set = (id: number, patch: Partial<Entry>, l: NoteLine) => setEntries({ ...entries, [id]: { ...entry(l), ...patch } });
  const picked = open_lines.map((l) => ({ l, qty: num(entry(l).qty), price: num(entry(l).price), pieces: !!entry(l).pieces, own: baseQty({ qty: num(entry(l).qty), unitPer: entry(l).pieces ? 1 : l.unitPer }) })).filter((x) => x.qty > 0 && x.price > 0);
  const parts = picked.map((x) => ({ net: lineTotal({ qty: x.qty, unitPrice: x.price }, book.decimals), code: x.l.taxCode }));
  const over = picked.find((x) => lineTotal({ qty: x.qty, unitPrice: x.price }, book.decimals) > x.l.left);
  const net = exact(parts.reduce((s, x) => s + x.net, 0));
  const standardNet = exact(open_lines.filter((l) => l.taxCode === "SR").reduce((s, l) => s + l.left, 0));
  const vat = noteVat(parts, { standardNet, vat: p.vatLeft }, book);
  const total = exact(net + vat);
  const toAdvance = exact(Math.max(0, p.paid - (p.valueLeft - total)));
  // stock items picked: their units come back into stock (credit note) or go back to the supplier (debit note) at their own cost
  const stockPicked = picked.filter((x) => x.l.stock);
  const canBack = stockPicked.length > 0;
  const reasons = customer ? (regimeFor(book.tax).creditReasons ?? []) : [];
  // units given back at their price: they came back; a lower price: the price changed
  const fullPrice = picked.length > 0 && picked.every((x) => x.price === x.l.unitPrice);
  const suggested = reasons.length ? ((goodsBack && canBack) || fullPrice ? reasons.find((r) => r.back) : reasons.find((r) => r.price))?.code ?? reasons[0].code : "";
  const code = reasonCode || suggested;
  const lateBy = customer && eventDate && date ? daysBetween(eventDate, date) : 0;
  const serialsMissing = goodsBack && stockPicked.some((x) => x.l.stock?.trackSerials && (serialsBack[x.l.id] ?? []).length !== x.own);
  const can = picked.length > 0 && !over && !serialsMissing && reason.trim().length >= 3 && !!date && (!customer || (!!eventDate && lateBy >= 0));

  const save = () =>
    start(async () => {
      try {
        const back = goodsBack && canBack;
        const lines = picked.map((x) => ({ itemId: x.l.id, qty: x.qty, unitPrice: x.price, ...(x.pieces ? { pieces: true } : {}), ...(back && x.l.stock ? { qtyBack: x.qty, serials: x.l.stock.trackSerials ? (serialsBack[x.l.id] ?? []) : [] } : {}) }));
        const r = customer
          ? await createCreditNote(p.documentId, { issueDate: date, eventDate, reason, reasonCode: code || undefined, goodsBack: back, lines })
          : await createDebitNote(p.documentId, { issueDate: date, reason, supplierRef, goodsBack: back, lines });
        toast.success(`${customer ? "Credit" : "Debit"} note ${r.number} saved${r.toAdvance > 0 ? `. ${money(r.toAdvance)} already paid is now an advance` : ""}`);
        setOpen(false);
        // so a reload does not open it again
        if (p.defaultOpen) router.replace(window.location.pathname);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setEntries({});
          setSerialsBack({});
          setReason("");
          setReasonCode("");
          setSupplierRef("");
          setGoodsBack(false);
          setDate(today);
          setEventDate(today);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" title={`Give back part of ${p.number}`}>
            <FileMinus /> {customer ? "Credit note" : "Debit note"}
          </Button>
        }
      />
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {customer ? "Credit note" : "Debit note"} on {p.number}
          </DialogTitle>
          <DialogDescription>Type the quantity going back, or lower the price for a price reduction.{registered ? " The VAT comes back with it." : ""}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_6rem_5rem_6.5rem] gap-2 text-xs text-muted-foreground sm:grid">
            <span>Line</span>
            <span className="text-right">Left</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Price</span>
          </div>
          {open_lines.map((l) => (
            <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_5rem_6rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_6.5rem]">
              <span className="col-span-3 grid min-w-0 leading-tight sm:col-span-1">
                <span className="truncate text-sm" title={l.description}>
                  {l.description}
                </span>
                <span className="text-xs text-muted-foreground">
                  {qtyText(l)} × {money(l.unitPrice)}{registered ? ` · ${taxCodeLabel(l.taxCode, book)}` : ""}
                  {l.stock?.unit && (l.unitPer ?? 1) !== 1 && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className="font-medium text-foreground underline-offset-2 hover:underline"
                        title="Part of it came back? Count it the other way"
                        onClick={() => {
                          const to = !entry(l).pieces;
                          const per = l.unitPer ?? 1;
                          const typed = num(entry(l).qty);
                          // a piece costs its share of the carton, rounded down so that all of them never come to more than was charged
                          const each = roundMoney(l.unitPrice / per, book.decimals);
                          const step = 1 / 10 ** book.decimals;
                          set(l.id, { pieces: to, qty: typed ? String(to ? baseQty({ qty: typed, unitPer: per }) : exact(typed / per)) : "", price: String(to ? (each * per > l.unitPrice ? exact(each - step) : each) : l.unitPrice) }, l);
                        }}
                      >
                        {entry(l).pieces ? `count in ${l.unit}` : `count in ${l.stock.unit}`}
                      </button>
                    </>
                  )}
                </span>
              </span>
              <button type="button" className="text-right text-sm tabular-nums underline-offset-2 hover:underline" title="Give back all of this line" onClick={() => set(l.id, l.left === lineTotal({ qty: l.qty, unitPrice: l.unitPrice }, book.decimals) ? { qty: String(l.qty), price: String(l.unitPrice), pieces: false } : { qty: "1", price: String(l.left), pieces: false }, l)}>
                {money(l.left)}
              </button>
              <Input aria-label={`Quantity of ${l.description}`} inputMode="decimal" className="text-right" placeholder="0" value={entry(l).qty} onChange={(e) => set(l.id, { qty: e.target.value }, l)} />
              <Input aria-label={`Price of ${l.description}`} inputMode="decimal" className="text-right" value={entry(l).price} onChange={(e) => set(l.id, { price: e.target.value }, l)} />
            </div>
          ))}
          {over && <p className="text-sm text-destructive">&quot;{over.l.description}&quot; has only {money(over.l.left)} left.</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="n-date">{customer ? "Credit note date" : "Date"}</Label>
            <DateField id="n-date" min={p.documentDate} max={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {customer && (
            <div className="grid gap-1.5">
              <Label htmlFor="n-event">Goods returned or price agreed on</Label>
              <DateField id="n-event" min={p.documentDate} max={today} value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
            </div>
          )}
          {lateBy < 0 && <p className="text-sm text-destructive sm:col-span-2">The return date cannot be after the credit note&apos;s date.</p>}
          {registered && lateBy > 14 && <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-fg sm:col-span-2">This is {lateBy} days after the return. A tax credit note is due within 14 days. You can still save it; it will show in the Tax invoice checks.</p>}
          {!customer && (
            <div className="grid gap-1.5">
              <Label htmlFor="n-ref">Their credit note no.</Label>
              <Input id="n-ref" value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} maxLength={60} placeholder="Optional" />
            </div>
          )}
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="n-why">Reason (printed on the {noun})</Label>
            <Input id="n-why" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Returned 2 laptops, damaged in transit" />
          </div>
          {reasons.length > 0 && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="n-code">Grounds (sent with the e-invoice)</Label>
              <NativeSelect id="n-code" className="w-full" value={code} onChange={(e) => setReasonCode(e.target.value)}>
                {reasons.map((r) => (
                  <NativeSelectOption key={r.code} value={r.code}>
                    {r.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          )}
        </div>

        {canBack && (
          <div className="grid gap-2 rounded-lg border p-2.5">
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={goodsBack} onCheckedChange={(v) => setGoodsBack(!!v)} />
              <span className="grid leading-tight">
                {customer ? "The goods are coming back" : "The goods go back to the supplier"}
                <span className="text-xs text-muted-foreground">
                  {customer ? "They are stock again, at what they cost. Leave it off for a price reduction, or when the customer keeps them." : "They leave stock. Leave it off when only the price came down."}
                </span>
              </span>
            </label>
            {goodsBack &&
              stockPicked
                .filter((x) => x.l.stock?.trackSerials)
                .map((x) => (
                  <div key={x.l.id} className="grid gap-1">
                    <span className="truncate text-sm font-medium">{x.l.description.split("\n")[0]}</span>
                    {x.l.stock!.serials.length ? (
                      <SerialPick all={x.l.stock!.serials} picked={serialsBack[x.l.id] ?? []} need={x.own} onChange={(s) => setSerialsBack({ ...serialsBack, [x.l.id]: s })} />
                    ) : (
                      <span className="text-xs text-warning-fg">No serial numbers are left on this line to send back.</span>
                    )}
                  </div>
                ))}
          </div>
        )}

        <dl className="ml-auto grid w-full max-w-72 gap-1 text-sm">
          {registered && (
            <>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Before VAT</dt>
                <dd className="tabular-nums">{money(net)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">VAT</dt>
                <dd className="tabular-nums">{money(vat)}</dd>
              </div>
            </>
          )}
          <div className={`flex justify-between font-semibold ${registered ? "border-t pt-1" : ""}`}>
            <dt>Total</dt>
            <dd className="tabular-nums">{money(total)}</dd>
          </div>
        </dl>
        {toAdvance > 0 && (
          <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-fg">
            {money(toAdvance)} already paid on {p.number} comes off it and stays as an advance {customer ? "for the customer" : "with the supplier"}, to apply elsewhere or refund.
          </p>
        )}
        <DialogFooter>
          <Button pending={pending} disabled={!can} onClick={save}>
            <FileMinus /> Save {noun}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
