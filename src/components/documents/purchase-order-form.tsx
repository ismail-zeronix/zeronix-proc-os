"use client";

import { SearchSelect } from "@/components/search-select";
import { DateField } from "@/components/date-field";
import { PackageSearch, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { savePurchaseOrder, supplierForOrder } from "@/app/(app)/purchase-orders/actions";
import { useBook, useCompany, useMoney, useVat } from "@/components/app/company-context";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import type { QuoteBrand } from "@/components/doc-parts";
import type { PickedItem } from "@/components/item-picker";
import { SupplierTermsSelect, type OrderOption } from "@/components/purchases-ui";
import { SalesDocument } from "@/components/sales-document";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { priceInUnit, qtyText } from "@/lib/item-units";
import { roundMoney, roundQty } from "@/lib/money";
import { paperLang } from "@/lib/paper-words";
import { purchaseOrderPaper } from "@/lib/purchase-orders";
import { billTax, lineCost } from "@/lib/purchases";
import { NO_VAT, purchaseCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { DocField, DocFoot, DocHead, DocScreen, TotalRow } from "./doc-screen";
import { DocLines, focusFirstLine, focusLastLine, LineAmount, type LineColumn } from "./doc-lines";
import { newKey, num, TaxCodeSelect } from "./fields";
import { ItemField } from "./item-field";
import { NO_UNITS, pickedUnit, UnitField, unitSent, unitsOf, type LineUnits } from "./unit-field";
import { useDraft } from "./use-draft";
import { WaitingPanel } from "./waiting-panel";
import type { WaitingToBill } from "@/app/(app)/bills/waiting-actions";

type Line = { key: number; id?: number; /** On the supplier's bills already. */ billed?: number; description: string; qty: string; unitCost: string; taxCode: string; itemId: number | null; itemSku: string | null; /** The sale line it is ordered for, and which sale. */ invoiceItemId?: number | null; saleNote?: string; soldLine?: number } & LineUnits;
type PaperTo = Awaited<ReturnType<typeof supplierForOrder>>;

/** Everything typed on the form: what a draft keeps. */
export interface PurchaseOrderDraft {
  supplier: PickedContact | null;
  /** For the paper: their address, tax number and language. */
  to: PaperTo | null;
  supplierRef: string;
  orderDate: string;
  expectedOn: string;
  termsDays: number;
  deliverTo: string;
  /** The customer order it is bought for, as text; empty = for stock. */
  order: string;
  notes: string;
  lines: Line[];
}

export interface PurchaseOrderValues {
  supplier: PickedContact | null;
  to: PaperTo | null;
  orderId?: number | null;
  lines: ({ id?: number; billed?: number; description: string; qty: number; unitCost: number | null; taxCode: string; itemId: number | null; itemSku: string | null } & LineUnits)[];
  /** A saved order being changed. */
  edit?: { id: number; number: string; seen: string; supplierRef: string; orderDate: string; expectedOn: string | null; termsDays: number; deliverTo: string; notes: string };
}

/** A purchase order: what, how many, at which price and by when, with the paper the supplier gets beside it. */
export function PurchaseOrderForm({ initial, draft = null, orders, brand, by }: { initial: PurchaseOrderValues; draft?: { id: number; data: PurchaseOrderDraft } | null; orders: OrderOption[]; brand: QuoteBrand; by: string }) {
  const { money } = useMoney();
  const book = useBook();
  const { features, supplierTerms, sellFirst } = useCompany();
  const [waiting, setWaiting] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = dubaiToday();
  const edit = initial.edit;
  const blank = (taxCode = "SR"): Line => ({ key: newKey(), description: "", qty: "1", unitCost: "", taxCode, itemId: null, itemSku: null });
  const [v, setV] = useState<PurchaseOrderDraft>(
    () =>
      (draft && { ...draft.data, lines: draft.data.lines.map((l) => ({ ...l, key: newKey() })) }) || {
        supplier: initial.supplier,
        to: initial.to,
        supplierRef: edit?.supplierRef ?? "",
        orderDate: edit?.orderDate ?? today,
        expectedOn: edit?.expectedOn ?? "",
        termsDays: edit?.termsDays ?? initial.supplier?.supplierTerms ?? supplierTerms,
        deliverTo: edit?.deliverTo ?? "",
        order: initial.orderId ? String(initial.orderId) : "",
        notes: edit?.notes ?? "",
        lines: initial.lines.length ? initial.lines.map((l) => ({ ...l, key: newKey(), qty: String(l.qty), unitCost: l.unitCost == null ? "" : String(roundMoney(l.unitCost, book.decimals)), taxCode: l.taxCode === NO_VAT ? "SR" : l.taxCode })) : [blank()],
      },
  );
  const patch = (p: Partial<PurchaseOrderDraft>) => setV((cur) => ({ ...cur, ...p }));
  const set = (key: number, p: Partial<Line>) => setV((cur) => ({ ...cur, lines: cur.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }));
  const vat = useVat(v.orderDate);

  const pickSupplier = (s: PickedContact | null) => {
    if (!s) return patch({ supplier: null, to: null });
    patch({ supplier: s, to: null, ...(typeof s.supplierTerms === "number" ? { termsDays: s.supplierTerms } : {}) });
    start(async () => {
      try {
        patch({ to: await supplierForOrder(s.id) });
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const pickItem = (l: Line, it: PickedItem) => set(l.key, { description: it.name, unitCost: String(pickedUnit(it).purchasePrice ?? l.unitCost), ...unitsOf(it), taxCode: purchaseCodes(book).includes(it.taxCode) ? it.taxCode : "SR", itemId: it.id, itemSku: it.sku, invoiceItemId: null, saleNote: undefined });
  // what was sold and is still to buy, as order lines tied to their sale
  const addSold = (sold: WaitingToBill[]) => {
    const lines = sold.map(
      (w): Line => ({
        key: newKey(),
        description: w.description,
        qty: String(w.qty),
        unitCost: w.item?.purchasePrice != null ? String(w.item.purchasePrice) : "",
        taxCode: w.item && purchaseCodes(book).includes(w.item.taxCode) ? w.item.taxCode : "SR",
        itemId: w.itemId,
        itemSku: w.item?.sku ?? null,
        units: w.item?.units,
        unit: w.unit,
        unitPer: 1,
        invoiceItemId: w.kind === "buy" ? w.invoiceItemId : null,
        saleNote: `${w.invoiceNumber} · ${w.customer}`,
        soldLine: w.invoiceItemId,
      }),
    );
    setV((cur) => ({ ...cur, lines: [...cur.lines.filter((l) => l.description.trim() || l.itemId), ...lines] }));
  };
  const taken = new Set(v.lines.flatMap((l) => (l.invoiceItemId || l.soldLine ? [l.invoiceItemId || l.soldLine!] : [])));
  const addLine = () => {
    setV((cur) => ({ ...cur, lines: [...cur.lines, blank(cur.lines.at(-1)?.taxCode)] }));
    focusLastLine();
  };

  const parsed = v.lines.map((l) => ({ id: l.id, billed: l.billed ?? 0, description: l.description.trim(), qty: roundQty(num(l.qty)), unitCost: num(l.unitCost), taxCode: vat ? l.taxCode : NO_VAT, itemId: l.itemId, ...unitSent(l), invoiceItemId: l.invoiceItemId })).filter((l) => l.description && l.qty > 0);
  const t = billTax(parsed, book);
  const short = parsed.find((l) => l.qty < l.billed);
  const missing = !v.supplier
    ? "Pick the supplier"
    : !parsed.length || t.total <= 0
      ? "Add at least one line with a price"
      : !v.orderDate
        ? "Pick the date of the order"
        : v.expectedOn && v.expectedOn < v.orderDate
          ? "The goods cannot come before the order"
          : short
            ? `${qtyText({ ...short, qty: short.billed })} of “${short.description}” came already`
            : null;
  const keep = useDraft("po", { id: draft?.id ?? null, values: { ...v }, label: v.supplier?.name ?? "", total: t.total, worth: !edit && (!!v.supplier || parsed.length > 0) });

  const save = () =>
    start(async () => {
      try {
        const values = { supplierId: v.supplier!.id, supplierRef: v.supplierRef, orderDate: v.orderDate, expectedOn: v.expectedOn || null, termsDays: v.termsDays, deliverTo: v.deliverTo, orderId: v.order ? Number(v.order) : null, lines: parsed, notes: v.notes };
        const r = await savePurchaseOrder(edit?.id ?? null, values, edit ? { seen: edit.seen } : { draftId: await keep.finish() });
        toast.success(edit ? `${r.number} saved` : `${r.number} made`);
        router.replace(`/purchase-orders/${r.id}`);
        router.refresh();
      } catch (e) {
        keep.resume();
        toast.error(errorText(e));
      }
    });

  const options = taxCodeOptions(purchaseCodes(book), book);
  const columns: LineColumn<Line>[] = [
    ...(vat ? [{ key: "vat", label: "VAT", width: "9rem", cell: (l: Line) => <TaxCodeSelect options={options} value={l.taxCode} onChange={(c) => set(l.key, { taxCode: c })} /> }] : []),
    { key: "qty", label: "Qty", width: "4.5rem", end: true, cell: (l) => <Input aria-label="Quantity" inputMode="decimal" className="text-end" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /> },
    { key: "cost", label: "Unit price", needed: true, width: "6.5rem", end: true, cell: (l) => <Input aria-label={vat ? "Unit price before VAT" : "Unit price"} inputMode="decimal" className="text-end" value={l.unitCost} onChange={(e) => set(l.key, { unitCost: e.target.value })} placeholder="0" /> },
    { key: "amount", label: "Amount", width: "8.5rem", end: true, cell: (l) => <LineAmount>{money(lineCost({ qty: num(l.qty), unitCost: num(l.unitCost) }, book.decimals))}</LineAmount> },
  ];
  const billed = v.lines.some((l) => l.billed);

  return (
    <DocScreen
      why={missing}
      back={edit ? `/purchase-orders/${edit.id}` : "/purchase-orders"}
      title={edit ? `Edit ${edit.number}` : "New purchase order"}
      subtitle={edit ? "Send it to the supplier again after a change" : "Nothing is booked until the supplier's bill is in"}
      total={money(t.total)}
      draft={edit ? undefined : keep.state}
      actions={
        <Button size="sm" pending={pending} disabled={!!missing} onClick={save} title={missing ?? undefined}>
          <Save /> {edit ? "Save order" : "Make order"}
        </Button>
      }
      paper={
        <SalesDocument
          brand={{ ...brand, lang: paperLang(v.to?.paperLang, brand.lang) }}
          d={purchaseOrderPaper(
            {
              number: edit?.number ?? "New",
              unsaved: !edit,
              orderDate: v.orderDate || today,
              expectedOn: v.expectedOn || null,
              termsDays: v.termsDays,
              supplierRef: v.supplierRef.trim(),
              deliverTo: v.deliverTo.trim(),
              supplier: { name: v.supplier?.name ?? "The supplier", nameAr: v.to?.nameAr, address: v.to?.address ?? "", phone: v.to?.phone ?? "", trn: v.to?.trn ?? "" },
              lines: parsed.map((l, i) => ({ ...l, id: i })),
              vatPct: t.vatPct,
              subtotal: t.subtotal,
              vatAmount: t.vat,
              total: t.total,
              notes: v.notes.trim(),
              preparedBy: by,
            },
            book,
          )}
        />
      }
    >
      <DocHead>
        <DocField id="po-sup" label="Supplier" wide>
          <ContactPicker id="po-sup" role="supplier" value={v.supplier} locked={billed} autoFocus={!v.supplier} onChange={(c) => { pickSupplier(c); if (c) focusFirstLine(); }} />
        </DocField>
        <DocField id="po-date" label="Order date">
          <DateField id="po-date" max={today} value={v.orderDate} onChange={(e) => patch({ orderDate: e.target.value })} />
        </DocField>
        <DocField id="po-exp" label="Expected on">
          <DateField id="po-exp" min={v.orderDate} value={v.expectedOn} onChange={(e) => patch({ expectedOn: e.target.value })} />
        </DocField>
        {features.includes("orders") && (
          <DocField id="po-order" label="Bought for this order" wide>
            <SearchSelect className="w-full" id="po-order" value={v.order} onChange={(e) => patch({ order: e.target.value })}>
              <NativeSelectOption value="">Not for a particular order</NativeSelectOption>
              {orders.map((o) => (
                <NativeSelectOption key={o.id} value={String(o.id)}>
                  {o.number} · {o.companyName}
                </NativeSelectOption>
              ))}
            </SearchSelect>
          </DocField>
        )}
        <DocField id="po-ref" label="Their quotation no.">
          <Input id="po-ref" value={v.supplierRef} onChange={(e) => patch({ supplierRef: e.target.value })} maxLength={60} placeholder="Optional" />
        </DocField>
        <DocField id="po-terms" label="Pay within">
          <SupplierTermsSelect id="po-terms" value={v.termsDays} onChange={(termsDays) => patch({ termsDays })} />
        </DocField>
      </DocHead>

      <DocLines
        lines={v.lines}
        columns={columns}
        onAdd={addLine}
        onRemove={(key) => {
          if (v.lines.find((l) => l.key === key)?.billed) {
            toast.error("This line is on a bill already, so it stays.");
            return false;
          }
          patch({ lines: v.lines.filter((l) => l.key !== key) });
        }}
        onUndo={(line, at) => setV((cur) => (cur.lines.some((l) => l.key === line.key) ? cur : { ...cur, lines: [...cur.lines.slice(0, at), line, ...cur.lines.slice(at)] }))}
        hint={
          <>
            {vat ? "Prices before VAT, as agreed with the supplier." : null}
            {sellFirst && (
              <Button type="button" size="xs" variant="outline" className="ms-1" onClick={() => setWaiting(true)} title="Sold lines with no supplier bill yet">
                <PackageSearch /> Order what was sold
              </Button>
            )}
          </>
        }
        item={(l) => (
          <ItemField value={l.description} sku={l.itemSku} placeholder="Item, code, or what you are ordering" onText={(s) => set(l.key, { description: s })} onPick={(it) => pickItem(l, it)} onUnlink={() => (l.billed ? void toast.error("This line is on a bill already, so it stays the same item.") : set(l.key, { itemId: null, itemSku: null, ...NO_UNITS }))}>
            {l.itemId ? <UnitField line={l} qty={num(l.qty)} locked={l.billed ? "This line is on a bill already, so its unit stays" : undefined} onChange={(to, from) => set(l.key, { unit: to.name, unitPer: to.per, unitCost: priceInUnit(l.unitCost, { list: from.purchasePrice, per: from.per }, { list: to.purchasePrice, per: to.per }, book.decimals) })} /> : null}
            {l.billed ? <span>{qtyText({ qty: l.billed, unit: l.unit })} came already</span> : null}
            {l.saleNote && <span title="The sale this line is ordered for">for {l.saleNote}</span>}
          </ItemField>
        )}
      />

      {waiting && <WaitingPanel open onClose={() => setWaiting(false)} onAdd={addSold} taken={taken} />}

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
        <div className="grid gap-3 sm:grid-cols-2">
          <DocField id="po-notes" label="Notes for the supplier (printed)">
            <Textarea id="po-notes" rows={2} value={v.notes} onChange={(e) => patch({ notes: e.target.value })} maxLength={2000} placeholder="Packing, warranty, delivery hours…" />
          </DocField>
          <DocField id="po-to" label="Deliver to (printed, when it is not your own address)">
            <Textarea id="po-to" rows={2} value={v.deliverTo} onChange={(e) => patch({ deliverTo: e.target.value })} maxLength={400} placeholder="Optional" />
          </DocField>
        </div>
      </DocFoot>
    </DocScreen>
  );
}
