"use client";

import { DateField } from "@/components/date-field";
import { FileCheck2, FilePen, Printer, Send } from "lucide-react";
import { SplitButton } from "@/components/split-button";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createInvoice, customerBilling } from "@/app/(app)/invoices/actions";
import { editInvoice } from "@/app/(app)/invoices/correct-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { TaxId, termsWith, useBook, useCompany, useLists, useMoney, useVat } from "@/components/app/company-context";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import { LockedNotice, ReasonField } from "@/components/corrections-ui";
import type { QuoteBrand } from "@/components/doc-parts";
import { SerialsField, serialList, SupplyChip, type PickedItem } from "@/components/item-picker";
import { SalesDocument, type BankDetails } from "@/components/sales-document";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, methodLabel, SPOT_METHODS, termsLabel, type SpotMethod } from "@/lib/invoicing";
import { baseQty, priceInUnit } from "@/lib/item-units";
import { paperLang } from "@/lib/paper-words";
import { invoicePaper } from "@/lib/papers";
import { lineTotal, longDay } from "@/lib/quotation";
import { docTax, NO_VAT, salesCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { DocField, DocFoot, DocHead, DocScreen, TotalRow } from "./doc-screen";
import { DocLines, focusFirstLine, focusLastLine, LineAmount, type LineColumn } from "./doc-lines";
import { Choice, newKey, num, TaxCodeSelect } from "./fields";
import { ItemField } from "./item-field";
import { NO_UNITS, pickedUnit, UnitField, unitSent, unitsOf, type LineUnits } from "./unit-field";
import { useDraft } from "./use-draft";

type LineKind = "product" | "service";
/** What the form knows of a picked item's stock (serial numbers, shortage warning). */
export type LineStockInfo = { trackStock: boolean; trackSerials: boolean; onHand: number; unit: string };
type Line = { key: number; id?: number; description: string; lineKind: LineKind; taxCode: string; qty: string; unitPrice: string; itemId: number | null; itemSku: string | null; stock?: LineStockInfo | null; serials?: string } & LineUnits;

/** Everything typed on the form: what a draft keeps. */
export interface InvoiceDraft {
  company: PickedContact | null;
  address: string;
  trn: string;
  phone: string;
  /** For the paper: their Arabic name, and the language they get. */
  nameAr?: string;
  paperLang?: string;
  quote: { id: number; number: string } | null;
  issueDate: string;
  termsDays: number;
  customerRef: string;
  lines: Line[];
  paid: { on: boolean; method: SpotMethod; accountId: number | null; reference: string };
}

export interface InvoiceFormValues {
  company: PickedContact | null;
  address: string;
  trn: string;
  phone?: string;
  nameAr?: string;
  paperLang?: string;
  quote: { id: number; number: string } | null;
  termsDays: number;
  vatPct: number;
  lines: ({ id?: number; description: string; qty: number; unitPrice: number; lineKind: LineKind; taxCode?: string; itemId?: number | null; itemSku?: string | null; stock?: LineStockInfo | null; serials?: string[] } & LineUnits)[];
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
export function InvoiceForm({ initial, draft = null, nextNumber, ourTrn, stockStart = null, accounts = [], paper }: {
  initial: InvoiceFormValues;
  /** A draft carried on with. */
  draft?: { id: number; data: InvoiceDraft } | null;
  nextNumber: string;
  /** Without our TRN the invoice cannot be issued. */
  ourTrn: string;
  /** From this day invoices take stock: serial numbers and shortages are asked for. */
  stockStart?: string | null;
  /** Where money paid on the spot can go. */
  accounts?: BankOption[];
  paper: { brand: QuoteBrand; bank: BankDetails | null; by?: string };
}) {
  const { money } = useMoney();
  const book = useBook();
  const router = useRouter();
  const lists = useLists();
  const { rights, sellFirst } = useCompany();
  const [pending, start] = useTransition();
  const today = dubaiToday();
  const edit = initial.edit;
  const firstCode = initial.vatPct > 0 ? "SR" : "ZR";
  const blank = (taxCode = firstCode): Line => ({ key: newKey(), description: "", lineKind: initial.lineKind ?? "product", taxCode, qty: "1", unitPrice: "", itemId: null, itemSku: null });
  const [v, setV] = useState<InvoiceDraft>(
    () =>
      // keys are made here, so lines of a draft never share one with a new line
      (draft && { ...draft.data, lines: draft.data.lines.map((l) => ({ ...l, key: newKey() })) }) || {
        company: initial.company,
        address: initial.address,
        trn: initial.trn,
        phone: initial.phone ?? "",
        nameAr: initial.nameAr,
        paperLang: initial.paperLang,
        quote: initial.quote,
        issueDate: edit?.issueDate ?? today,
        termsDays: initial.termsDays,
        customerRef: edit?.customerRef ?? "",
        lines: initial.lines.length
          ? initial.lines.map((l) => ({ key: newKey(), id: l.id, description: l.description, lineKind: l.lineKind, taxCode: l.taxCode && l.taxCode !== NO_VAT ? l.taxCode : firstCode, qty: String(l.qty), unitPrice: String(l.unitPrice), itemId: l.itemId ?? null, itemSku: l.itemSku ?? null, stock: l.stock ?? null, serials: (l.serials ?? []).join("\n"), unit: l.unit, unitPer: l.unitPer, units: l.units }))
          : [blank()],
        paid: { on: false, method: "cash", accountId: null, reference: "" },
      },
  );
  const patch = (p: Partial<InvoiceDraft>) => setV((cur) => ({ ...cur, ...p }));
  const set = (key: number, p: Partial<Line>) => setV((cur) => ({ ...cur, lines: cur.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }));
  /** What they may owe and owe now, once they are picked. */
  const [credit, setCredit] = useState<{ limit: number | null; owes: number } | null>(initial.credit ?? null);
  const [reason, setReason] = useState("");

  // the invoice's own day decides whether it carries VAT
  const vat = useVat(v.issueDate);
  // stock moves with this invoice: its date is on or after the stock start
  const moves = !!stockStart && !!v.issueDate && v.issueDate >= stockStart;
  const parsed = v.lines
    .map((l) => ({ id: l.id, description: l.description.trim(), qty: num(l.qty), unitPrice: num(l.unitPrice), lineKind: l.lineKind, taxCode: vat ? l.taxCode : NO_VAT, itemId: l.itemId, ...unitSent(l), serials: moves && l.itemId && l.stock?.trackSerials ? serialList(l.serials ?? "") : [] }))
    .filter((l) => l.description && l.qty > 0);
  const t = docTax(parsed.map((l) => ({ net: lineTotal(l, book.decimals), code: l.taxCode })), book);
  const paidHere = !edit && v.paid.on;
  // paid on the spot: nothing is on credit
  const termsDays = paidHere ? 0 : v.termsDays;
  // selling before buying, each product is an item, so its supplier's bill can be matched with it
  const typedAt = sellFirst ? parsed.findIndex((l) => !l.itemId && l.lineKind === "product") : -1;
  const missing = !v.company
    ? "Pick the customer"
    : vat && !ourTrn
      ? "Our tax number is missing"
      : !parsed.length || t.total <= 0
        ? "Add at least one priced line"
        : !v.issueDate
          ? "Pick the date"
          : paidHere && v.paid.method === "bank" && !v.paid.reference.trim()
            ? "Enter the bank reference of the payment"
            : typedAt >= 0
              ? `Line ${typedAt + 1} is typed by hand: pick its item, or save it as a new item from the list`
              : edit && reason.trim().length < 3
                ? "Say why it is changed"
                : null;
  // what is typed, kept by itself; a correction is saved only on purpose
  const keep = useDraft("invoice", { id: draft?.id ?? null, values: { ...v }, label: v.company?.name ?? "", total: t.total, worth: !edit && (!!v.company || parsed.length > 0) });

  // a line from the item list: name (and specs), price, VAT code, and goods or service
  const fromItem = (it: PickedItem): Partial<Line> => ({
    description: it.description ? `${it.name}, ${it.description}` : it.name,
    // an item with no price yet (one just saved from this line): the price typed stays
    ...(pickedUnit(it).salePrice != null ? { unitPrice: String(pickedUnit(it).salePrice) } : {}),
    taxCode: salesCodes(book).includes(it.taxCode) ? it.taxCode : firstCode,
    lineKind: it.kind === "service" ? "service" : "product",
    itemId: it.id,
    itemSku: it.sku,
    ...unitsOf(it),
    stock: { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit },
    serials: "",
  });
  /** What the line takes from stock, counted in the item's own unit. */
  const inStock = (l: Line) => baseQty({ qty: num(l.qty), unitPer: l.unitPer });
  const addLine = () => {
    setV((cur) => ({ ...cur, lines: [...cur.lines, blank(cur.lines.at(-1)?.taxCode)] }));
    focusLastLine();
  };
  const pick = (c: PickedContact | null) => {
    patch(c ? { company: c } : { company: null, address: "", trn: "", phone: "", nameAr: "", paperLang: "" });
    if (!c) return setCredit(null);
    start(async () => {
      try {
        const b = await customerBilling(c.id);
        patch({ address: b.address, trn: b.trn, phone: b.phone, nameAr: b.nameAr, paperLang: b.paperLang, ...(b.termsDays !== null && !v.quote && !edit ? { termsDays: b.termsDays } : {}) });
        setCredit({ limit: b.creditLimit, owes: b.owes });
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const save = (then?: "send" | "print") => {
    const tab = then === "print" ? window.open("about:blank", "_blank") : null;
    start(async () => {
      try {
        const values = { companyId: v.company!.id, quoteId: v.quote?.id ?? null, issueDate: v.issueDate, termsDays, customerAddress: v.address, customerRef: v.customerRef, vatPct: t.vatPct, lines: parsed };
        if (edit) {
          const r = await editInvoice(edit.id, values, { reason, version: edit.version });
          toast.success(`Invoice ${r.number} corrected`);
          router.replace(`/invoices/${r.id}${then === "send" ? "?then=send" : ""}`);
          if (tab) tab.location.href = `/print/invoice/${r.id}?autoprint=1`;
        } else {
          const draftId = await keep.finish();
          const r = await createInvoice(values, { draftId, paid: paidHere ? { method: v.paid.method, reference: v.paid.reference.trim(), bankAccountId: pickedAccount(accounts, v.paid.method, v.paid.accountId) } : null });
          toast.success(r.receipt ? `Invoice ${r.number} issued and paid, receipt ${r.receipt}` : `Invoice ${r.number} issued`);
          router.replace(`/invoices/${r.id}${then === "send" ? "?then=send" : ""}`);
          if (tab) tab.location.href = `/print/invoice/${r.id}?autoprint=1`;
        }
        router.refresh();
      } catch (e) {
        tab?.close();
        keep.resume();
        toast.error(errorText(e));
      }
    });
  };

  const options = taxCodeOptions(salesCodes(book), book);
  const columns: LineColumn<Line>[] = [
    ...(vat ? [{ key: "vat", label: "VAT", width: "9rem", cell: (l: Line) => <TaxCodeSelect options={options} value={l.taxCode} onChange={(c) => set(l.key, { taxCode: c })} /> }] : []),
    { key: "qty", label: "Qty", width: "4.5rem", end: true, cell: (l) => <Input aria-label="Quantity" inputMode="decimal" className="text-end" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /> },
    { key: "price", label: "Unit price", needed: true, width: "6.5rem", end: true, cell: (l) => <Input aria-label={vat ? "Unit price before VAT" : "Unit price"} inputMode="decimal" className="text-end" value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} placeholder="0" /> },
    { key: "amount", label: "Amount", width: "8.5rem", end: true, cell: (l) => <LineAmount>{money(lineTotal({ qty: num(l.qty), unitPrice: num(l.unitPrice) }, book.decimals))}</LineAmount> },
  ];

  return (
    <DocScreen
      why={missing}
      back={edit ? `/invoices/${edit.id}` : "/invoices"}
      title={edit ? `Correct ${edit.number}` : `New invoice${v.quote ? ` from ${v.quote.number}` : ""}`}
      subtitle={edit ? "The number stays, the books follow, and the invoice as it was is kept. Send the customer the corrected one." : `Will be ${nextNumber}`}
      total={money(t.total)}
      draft={edit ? undefined : keep.state}
      actions={
        <>
          {edit && <ReasonField value={reason} onChange={setReason} className="max-sm:order-first max-sm:basis-full sm:w-64" />}
          {edit ? (
            <Button size="sm" pending={pending} disabled={!!missing} onClick={() => save()} title={missing ?? undefined}>
              <FileCheck2 /> Save correction
            </Button>
          ) : (
            <SplitButton
              pending={pending}
              disabled={!!missing}
              onClick={() => save()}
              title={missing ?? undefined}
              choices={[
                { label: paidHere ? "Issue as paid and send" : "Issue and send", icon: <Send />, onSelect: () => save("send") },
                { label: paidHere ? "Issue as paid and print" : "Issue and print", icon: <Printer />, onSelect: () => save("print") },
                { label: "Keep as draft for later", icon: <FilePen />, onSelect: () => router.push("/invoices") },
              ]}
            >
              <FileCheck2 /> {paidHere ? "Issue as paid" : "Issue invoice"}
            </SplitButton>
          )}
        </>
      }
      notices={
        <>
          {vat && !ourTrn && <p className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger-fg">Our tax number is not set. The owner or an admin adds it in Settings › Tax; a tax invoice must show it.</p>}
          {edit?.lockedUntil && <LockedNotice until={edit.lockedUntil} party="customer" />}
          {credit && credit.limit !== null && !paidHere && credit.owes + (edit ? 0 : t.total) > credit.limit && (
            <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-fg">
              Over their credit limit of {money(credit.limit)}: they owe {money(credit.owes)}
              {t.total > 0 && !edit ? ` and this adds ${money(t.total)}` : ""}. You can still issue it.
            </p>
          )}
        </>
      }
      paper={
        <SalesDocument
          brand={{ ...paper.brand, lang: paperLang(v.paperLang, paper.brand.lang) }}
          d={invoicePaper(
            {
              number: edit?.number ?? nextNumber,
              issueDate: v.issueDate || today,
              supplyDate: v.issueDate || today,
              termsDays,
              paid: paidHere,
              customerRef: v.customerRef,
              customer: { name: v.company?.name ?? "The customer", nameAr: v.nameAr, address: v.address, phone: v.phone, trn: v.trn },
              lines: parsed.map((l, i) => ({ ...l, id: i })),
              // nothing priced yet is not a zero-rated sale
              vatPct: t.total > 0 ? t.vatPct : initial.vatPct,
              subtotal: t.subtotal,
              vatAmount: t.vat,
              total: t.total,
              bank: paper.bank,
              preparedBy: paper.by,
            },
            book,
          )}
        />
      }
    >
      <DocHead>
        <DocField
          id="in-co"
          label="Customer"
          wide
          hint={
            v.company && vat ? (
              v.trn ? (
                <>
                  <TaxId /> {v.trn}
                </>
              ) : (
                "No tax number saved. Fine if they are not VAT registered."
              )
            ) : undefined
          }
        >
          <ContactPicker id="in-co" role="customer" value={v.company} onChange={(c) => { pick(c); if (c) focusFirstLine(); }} locked={!!v.quote || !!edit?.customerLocked} autoFocus={!v.company} />
        </DocField>
        <DocField id="in-date" label="Invoice date">
          <DateField id="in-date" max={today} value={v.issueDate} onChange={(e) => patch({ issueDate: e.target.value })} />
        </DocField>
        <DocField id="in-terms" label="Payment terms" hint={v.issueDate ? `Due ${longDay(dueDateFor(v.issueDate, termsDays))}` : undefined}>
          <NativeSelect className="w-full" id="in-terms" disabled={paidHere} value={String(termsDays)} onChange={(e) => patch({ termsDays: Number(e.target.value) })}>
            {termsWith(lists.terms, termsDays).map((d) => (
              <NativeSelectOption key={d} value={String(d)}>
                {termsLabel(d)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </DocField>
        <DocField id="in-addr" label="Address on the invoice" wide>
          <Textarea id="in-addr" rows={1} className="min-h-8 py-1" value={v.address} onChange={(e) => patch({ address: e.target.value })} maxLength={500} placeholder="An invoice needs the customer's address" />
        </DocField>
        <DocField id="in-ref" label="Their PO / LPO number">
          <Input id="in-ref" value={v.customerRef} onChange={(e) => patch({ customerRef: e.target.value })} maxLength={60} placeholder="Optional" />
        </DocField>
      </DocHead>

      <DocLines
        lines={v.lines}
        columns={columns}
        onAdd={addLine}
        onRemove={(key) => patch({ lines: v.lines.filter((l) => l.key !== key) })}
        onUndo={(line, at) => setV((cur) => (cur.lines.some((l) => l.key === line.key) ? cur : { ...cur, lines: [...cur.lines.slice(0, at), line, ...cur.lines.slice(at)] }))}
        hint={vat ? "Prices are before VAT." : undefined}
        item={(l) => (
          <ItemField value={l.description} sku={l.itemSku} kind={l.lineKind === "service" ? "service" : "goods"} placeholder="Item, code, or what it is" onText={(s) => set(l.key, { description: s })} onPick={(it) => set(l.key, fromItem(it))} onUnlink={() => set(l.key, { itemId: null, itemSku: null, stock: null, serials: "", ...NO_UNITS })}>
            {l.itemSku ? (
              <>
                <UnitField line={l} qty={num(l.qty)} onChange={(to, from) => set(l.key, { unit: to.name, unitPer: to.per, unitPrice: priceInUnit(l.unitPrice, { list: from.salePrice, per: from.per }, { list: to.salePrice, per: to.per }, book.decimals) })} />
                <SupplyChip line={l} qty={inStock(l)} moves={moves} sellFirst={sellFirst} />
              </>
            ) : l.description.trim() ? (
              <>
                <Choice label="Goods or service" value={l.lineKind} options={[["product", "Goods"], ["service", "Service"]]} onChange={(k) => set(l.key, { lineKind: k })} />
                <SupplyChip line={l} qty={num(l.qty)} moves={moves} sellFirst={sellFirst} />
              </>
            ) : null}
          </ItemField>
        )}
        below={(l) => (moves && l.itemId && l.stock?.trackSerials ? <SerialsField qty={inStock(l)} value={l.serials ?? ""} onChange={(s) => set(l.key, { serials: s })} label="Serial numbers sold" /> : null)}
      />

      <DocFoot
        totals={
          <>
            {vat && <TotalRow label="Subtotal">{money(t.subtotal)}</TotalRow>}
            {vat && <TotalRow label="VAT">{money(t.vat)}</TotalRow>}
            <TotalRow label="Total" strong={vat}>
              {money(t.total)}
            </TotalRow>
          </>
        }
      >
        {!edit && rights.includes("receipts.make") && (
          <div className="grid gap-2">
            <label className="flex w-fit items-center gap-2 text-sm">
              <Checkbox checked={v.paid.on} onCheckedChange={(on) => patch({ paid: { ...v.paid, on: on === true } })} />
              Paid now
              <span className="text-xs text-muted-foreground">in full, on the invoice date. A receipt is made with it.</span>
            </label>
            {v.paid.on && (
              <div className="flex flex-wrap items-end gap-3">
                <Choice big label="Paid by" value={v.paid.method} options={SPOT_METHODS.map((m) => [m, methodLabel(m)] as const)} onChange={(method) => patch({ paid: { ...v.paid, method } })} />
                <AccountPicker id="in-acc" accounts={accounts} method={v.paid.method} value={v.paid.accountId} onChange={(accountId) => patch({ paid: { ...v.paid, accountId } })} />
                <Input aria-label="Payment reference" className="w-52" value={v.paid.reference} maxLength={120} onChange={(e) => patch({ paid: { ...v.paid, reference: e.target.value } })} placeholder={v.paid.method === "bank" ? "Bank reference (required)" : "Reference, optional"} />
              </div>
            )}
          </div>
        )}
      </DocFoot>
    </DocScreen>
  );
}

