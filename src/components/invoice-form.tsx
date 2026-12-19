"use client";

import { FileCheck2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createInvoice, customerBilling } from "@/app/(app)/invoices/actions";
import { editInvoice } from "@/app/(app)/invoices/correct-actions";
import { BackButton } from "@/components/back-button";
import { LockedNotice, ReasonField } from "@/components/corrections-ui";
import { ItemChip, ItemPickButton, SerialsField, serialList, ShortageNote, type PickedItem } from "@/components/item-picker";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, termsLabel } from "@/lib/invoicing";
import { lineTotal, longDay } from "@/lib/quotation";
import { docTax, NO_VAT, salesCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { termsWith, useLists, useMoney, useBook, useVat, TaxId } from "@/components/app/company-context";

type LineKind = "product" | "service";
/** What the form knows of a picked item's stock (serial numbers, shortage warning). */
export type LineStockInfo = { trackStock: boolean; trackSerials: boolean; onHand: number; unit: string };
type Line = { key: number; id?: number; description: string; lineKind: LineKind; taxCode: string; qty: string; unitPrice: string; itemId: number | null; itemSku: string | null; stock?: LineStockInfo | null; serials?: string };
let nextKey = 1;

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

export interface InvoiceFormValues {
  company: PickedContact | null;
  address: string;
  trn: string;
  quote: { id: number; number: string } | null;
  termsDays: number;
  vatPct: number;
  lines: { id?: number; description: string; qty: number; unitPrice: number; lineKind: LineKind; taxCode?: string; itemId?: number | null; itemSku?: string | null; stock?: LineStockInfo | null; serials?: string[] }[];
  credit?: { limit: number | null; owes: number } | null;
  /** What a new line starts as: products for a trader, services for a service provider. */
  lineKind?: LineKind;
  /** A saved invoice being corrected. */
  edit?: {
    id: number;
    number: string;
    version: number;
    issueDate: string;
    customerRef: string;
    /** Why the customer stays: it has payments, or was made from an order. */
    customerLocked: boolean;
    /** The books are locked up to this day, and the invoice is inside: only what is not booked can change. */
    lockedUntil: string | null;
  };
}

/** A tax invoice typed directly, or filled in from a quote (no sales order is needed); or a saved one being corrected. */
export function InvoiceForm({ initial, nextNumber, ourTrn, stockStart = null }: { initial: InvoiceFormValues; nextNumber: string; /** Without our TRN the invoice cannot be issued. */ ourTrn: string; /** From this day invoices take stock: serial numbers and shortages are asked for. */ stockStart?: string | null }) {
  const { money } = useMoney();
  const book = useBook();
  const router = useRouter();
  const lists = useLists();
  const [pending, start] = useTransition();
  const today = dubaiToday();
  const [company, setCompany] = useState<PickedContact | null>(initial.company);
  const [address, setAddress] = useState(initial.address);
  const [trn, setTrn] = useState(initial.trn);
  /** What they may owe and owe now, once they are picked. */
  const [credit, setCredit] = useState<{ limit: number | null; owes: number } | null>(initial.credit ?? null);
  const edit = initial.edit;
  const [issueDate, setIssueDate] = useState(edit?.issueDate ?? today);
  const [reason, setReason] = useState("");
  // the invoice's own day decides whether it carries VAT
  const vat = useVat(issueDate);
  const [termsDays, setTermsDays] = useState(initial.termsDays);
  const [customerRef, setCustomerRef] = useState(edit?.customerRef ?? "");
  const firstCode = initial.vatPct > 0 ? "SR" : "ZR";
  const [lines, setLines] = useState<Line[]>(() =>
    initial.lines.length
      ? initial.lines.map((l) => ({ key: nextKey++, id: l.id, description: l.description, lineKind: l.lineKind, taxCode: l.taxCode && l.taxCode !== NO_VAT ? l.taxCode : firstCode, qty: String(l.qty), unitPrice: String(l.unitPrice), itemId: l.itemId ?? null, itemSku: l.itemSku ?? null, stock: l.stock ?? null, serials: (l.serials ?? []).join("\n") }))
      : [{ key: nextKey++, description: "", lineKind: initial.lineKind ?? "product", taxCode: firstCode, qty: "1", unitPrice: "", itemId: null, itemSku: null }],
  );
  // stock moves with this invoice: its date is on or after the stock start
  const moves = !!stockStart && !!issueDate && issueDate >= stockStart;
  const parsed = lines
    .map((l) => ({ id: l.id, description: l.description.trim(), qty: num(l.qty), unitPrice: num(l.unitPrice), lineKind: l.lineKind, taxCode: vat ? l.taxCode : NO_VAT, itemId: l.itemId, serials: moves && l.itemId && l.stock?.trackSerials ? serialList(l.serials ?? "") : [] }))
    .filter((l) => l.description && l.qty > 0);
  const t = docTax(parsed.map((l) => ({ net: lineTotal(l, book.decimals), code: l.taxCode })), book);
  const TAX_OPTIONS = taxCodeOptions(salesCodes(book), book);
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  // a line from the item list: name (and specs), price, VAT code, and goods or service
  const fromItem = (it: PickedItem): Partial<Line> => ({
    description: it.description ? `${it.name}, ${it.description}` : it.name,
    unitPrice: it.salePrice != null ? String(it.salePrice) : "",
    taxCode: salesCodes(book).includes(it.taxCode) ? it.taxCode : firstCode,
    lineKind: it.kind === "service" ? "service" : "product",
    itemId: it.id,
    itemSku: it.sku,
    stock: { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit },
    serials: "",
  });
  const can = !!company && (!vat || !!ourTrn) && parsed.length > 0 && t.total > 0 && !!issueDate && (!edit || reason.trim().length >= 3);
  const pick = (c: PickedContact | null) => {
    setCompany(c);
    if (!c) {
      setAddress("");
      setTrn("");
      setCredit(null);
      return;
    }
    start(async () => {
      try {
        const b = await customerBilling(c.id);
        setAddress(b.address);
        setTrn(b.trn);
        setCredit({ limit: b.creditLimit, owes: b.owes });
        if (b.termsDays !== null && !initial.quote && !edit) setTermsDays(b.termsDays);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const save = () =>
    start(async () => {
      try {
        const values = { companyId: company!.id, quoteId: initial.quote?.id ?? null, issueDate, termsDays, customerAddress: address, customerRef, vatPct: t.vatPct, lines: parsed };
        const r = edit ? await editInvoice(edit.id, values, { reason, version: edit.version }) : await createInvoice(values);
        toast.success(edit ? `Invoice ${r.number} corrected` : `Invoice ${r.number} issued`);
        router.replace(`/invoices/${r.id}`);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  const terms = termsWith(lists.terms, termsDays);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={edit ? `/invoices/${edit.id}` : "/invoices"} />
        <div className="grid min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">{edit ? `Correct ${edit.number}` : `New invoice${initial.quote ? ` from ${initial.quote.number}` : ""}`}</h1>
          <span className="truncate text-xs text-muted-foreground">{edit ? "The number stays, the books follow, and the invoice as it was is kept. Send the customer the corrected one." : `Will be ${nextNumber}.`}</span>
        </div>
        {edit && <ReasonField value={reason} onChange={setReason} />}
        <Button size="sm" pending={pending} disabled={!can} onClick={save} title={can ? undefined : edit && reason.trim().length < 3 ? "Say why it is changed" : "Pick the customer and add at least one priced line"}>
          <FileCheck2 /> {edit ? "Save correction" : "Issue invoice"}
        </Button>
      </div>

      {vat && !ourTrn && <p className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger-fg">Our tax number is not set. The owner or an admin adds it in Settings › Tax; a tax invoice must show it.</p>}

      {edit?.lockedUntil && <LockedNotice until={edit.lockedUntil} party="customer" />}

      <div className="grid gap-3 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="grid content-start gap-3 rounded-xl border bg-card p-3" aria-label="Customer and terms">
          <div className="grid gap-1.5">
            <Label htmlFor="in-co">Customer</Label>
            <ContactPicker id="in-co" role="customer" value={company} onChange={pick} locked={!!initial.quote || !!edit?.customerLocked} />
            {vat && company && !trn && <span className="text-xs text-warning-fg">No tax number saved. Fine if they are not VAT registered.</span>}
            {company && trn && (
              <span className="text-xs text-muted-foreground">
                <TaxId /> {trn}
              </span>
            )}
          </div>
          {credit && credit.limit !== null && credit.owes + t.total > credit.limit && (
            <p className="rounded-md bg-warning-subtle px-2.5 py-1.5 text-xs text-warning-fg">
              Over their credit limit of {money(credit.limit)}: they owe {money(credit.owes)}
              {t.total > 0 ? ` and this adds ${money(t.total)}` : ""}. You can still issue it.
            </p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="in-addr">Address on the invoice</Label>
            <Textarea id="in-addr" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} placeholder="An invoice needs the customer's address" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="in-date">Invoice date</Label>
              <Input id="in-date" type="date" max={today} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="in-terms">Credit terms</Label>
              <NativeSelect id="in-terms" value={String(termsDays)} onChange={(e) => setTermsDays(Number(e.target.value))}>
                {terms.map((d) => (
                  <NativeSelectOption key={d} value={String(d)}>
                    {termsLabel(d)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Payment due {issueDate ? longDay(dueDateFor(issueDate, termsDays)) : "-"}</p>
          <div className="grid gap-1.5">
            <Label htmlFor="in-ref">Customer PO / LPO number</Label>
            <Input id="in-ref" value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} maxLength={60} placeholder="Optional" />
          </div>
          <div className="grid gap-1 border-t pt-2 text-sm">
            {vat && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="tabular-nums">{money(t.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">VAT</span>
                  <span className="tabular-nums">{money(t.vat)}</span>
                </div>
              </>
            )}
            <div className={`flex justify-between font-semibold ${vat ? "border-t pt-1" : ""}`}>
              <span>Total</span>
              <span className="tabular-nums">{money(t.total)}</span>
            </div>
          </div>
        </aside>

        <section className="grid content-start gap-1.5 rounded-xl border bg-card p-3" aria-label="Lines">
          <div className={`hidden gap-2 text-xs text-muted-foreground sm:grid ${vat ? "grid-cols-[minmax(0,1fr)_6.5rem_8.5rem_4.5rem_7rem_7rem_2rem]" : "grid-cols-[minmax(0,1fr)_6.5rem_4.5rem_7rem_7rem_2rem]"}`}>
            <span>Item</span>
            <span>Type</span>
            {vat && <span>VAT</span>}
            <span className="text-right">Qty</span>
            <span className="text-right">Unit price</span>
            <span className="text-right">Amount</span>
            <span />
          </div>
          {lines.map((l) => (
            <div key={l.key} className={`grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 ${vat ? "sm:grid-cols-[minmax(0,1fr)_6.5rem_8.5rem_4.5rem_7rem_7rem_2rem]" : "sm:grid-cols-[minmax(0,1fr)_6.5rem_4.5rem_7rem_7rem_2rem]"}`}>
              <div className="grid min-w-0 gap-0.5">
                <div className="flex items-center gap-1">
                  <ItemPickButton onPick={(it) => set(l.key, fromItem(it))} />
                  <Input aria-label="Description" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} placeholder="e.g. Lenovo E14 laptop" maxLength={500} />
                </div>
                {l.itemSku && (
                  <span className="flex items-center gap-2 px-1">
                    <ItemChip sku={l.itemSku} onClear={() => set(l.key, { itemId: null, itemSku: null, stock: null, serials: "" })} />
                    {moves && l.stock?.trackStock && <ShortageNote qty={num(l.qty)} onHand={l.stock.onHand} unit={l.stock.unit} />}
                  </span>
                )}
                {moves && l.itemId && l.stock?.trackSerials && <SerialsField qty={num(l.qty)} value={l.serials ?? ""} onChange={(v) => set(l.key, { serials: v })} label="Serial numbers sold" />}
              </div>
              <NativeSelect aria-label="Product or service" value={l.lineKind} onChange={(e) => set(l.key, { lineKind: e.target.value as LineKind })}>
                <NativeSelectOption value="product">Product</NativeSelectOption>
                <NativeSelectOption value="service">Service</NativeSelectOption>
              </NativeSelect>
              {vat && (
                <NativeSelect aria-label="VAT code" title={TAX_OPTIONS.find((o) => o.code === l.taxCode)?.hint} value={l.taxCode} onChange={(e) => set(l.key, { taxCode: e.target.value })}>
                  {TAX_OPTIONS.map((o) => (
                    <NativeSelectOption key={o.code} value={o.code}>
                      {o.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
              <Input aria-label="Quantity" inputMode="decimal" className="text-right" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} />
              <Input aria-label={vat ? "Unit price before VAT" : "Unit price"} inputMode="decimal" className="text-right" value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} placeholder="0.00" />
              <span className="text-right text-sm tabular-nums">{money(lineTotal({ qty: num(l.qty), unitPrice: num(l.unitPrice) }, book.decimals))}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="mt-1 w-fit" onClick={() => setLines((ls) => [...ls, { key: nextKey++, description: "", lineKind: initial.lineKind ?? "product", taxCode: ls.at(-1)?.taxCode ?? firstCode, qty: "1", unitPrice: "", itemId: null, itemSku: null }])}>
            <Plus /> Line
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">Products and services post to their own sales accounts.{vat ? " Prices are before VAT. Exports outside the GCC are zero-rated." : ""}</p>
        </section>
      </div>
    </div>
  );
}
