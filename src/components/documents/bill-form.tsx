"use client";

import { DateField } from "@/components/date-field";
import { PackageSearch, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createBill } from "@/app/(app)/bills/actions";
import { editBill } from "@/app/(app)/bills/correct-actions";
import { useBook, useCompany, useMoney, useVat } from "@/components/app/company-context";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import { LockedNotice, ReasonField } from "@/components/corrections-ui";
import { SerialsField, serialList, type PickedItem } from "@/components/item-picker";
import { CategorySelect, saleOf, SaleSelect, SupplierTermsSelect, type OrderOption } from "@/components/purchases-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor } from "@/lib/invoicing";
import { baseQty, priceInUnit, qtyText } from "@/lib/item-units";
import { exact, roundMoney } from "@/lib/money";
import { billTax, costsWithVat, lineCost } from "@/lib/purchases";
import { longDay } from "@/lib/quotation";
import { NO_VAT, purchaseCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { DocField, DocFoot, DocHead, DocScreen, TotalRow } from "./doc-screen";
import { DocLines, focusFirstLine, focusLastLine, LineAmount, type LineColumn } from "./doc-lines";
import { Choice, newKey, num, TaxCodeSelect } from "./fields";
import { ItemField } from "./item-field";
import { NO_UNITS, pickedUnit, UnitField, unitSent, unitsOf, type LineUnits } from "./unit-field";
import { useDraft } from "./use-draft";
import { WaitingPanel } from "./waiting-panel";
import type { WaitingToBill } from "@/app/(app)/bills/waiting-actions";

type Line = { key: number; id?: number; description: string; qty: string; unitCost: string; taxCode: string; itemId: number | null; itemSku: string | null; trackSerials: boolean; serials: string; /** The line of the purchase order, and what of it is still to come. */ poItemId?: number; toCome?: string | number; /** The sale line it was bought for, and which sale that is. */ invoiceItemId?: number | null; saleNote?: string; /** The sold line it came from in the side panel (bought for it, or sold short). */ soldLine?: number } & LineUnits;

/** Everything typed on the form: what a draft keeps. */
export interface BillDraft {
  kind: "bill" | "opening";
  supplier: PickedContact | null;
  /** The purchase order it is made from. */
  po?: { id: number; number: string } | null;
  supplierRef: string;
  billDate: string;
  termsDays: number;
  /** "o12" for a customer order, "i34" for a direct invoice. */
  sale: string;
  category: string;
  vatTyped: string;
  addVat: boolean;
  notes: string;
  lines: Line[];
}

/** What a purchase order starts a bill with (lib/purchase-orders-bill.ts). */
interface FromOrder {
  po: { id: number; number: string };
  termsDays: number;
  lines: ({ poItemId: number; toCome: number; description: string; unitCost: number; taxCode: string; itemId: number | null; itemSku: string | null; trackSerials: boolean } & LineUnits)[];
}

/** A saved bill being corrected, as the form starts with it. */
export interface BillEdit {
  id: number;
  number: string;
  version: number;
  supplierRef: string;
  billDate: string;
  termsDays: number;
  category: string;
  orderId: number | null;
  invoiceId: number | null;
  notes: string;
  /** The VAT on their invoice, when it is not what the lines come to. */
  vatTyped: number | null;
  lines: ({ id: number; description: string; qty: number; unitCost: number; taxCode: string; itemId: number | null; itemSku: string | null; trackSerials: boolean; serials: string[] } & LineUnits)[];
  /** Why the supplier stays: the bill has payments. */
  supplierLocked: boolean;
  /** The books are locked up to this day, and the bill is inside: only what is not booked can change. */
  lockedUntil: string | null;
}

/** A supplier's invoice, new or being corrected: who, their number and date, the lines, VAT, and the sale it was bought for. */
export function BillForm({ orders, invoices, preset, draft = null, edit }: {
  orders: OrderOption[];
  invoices: OrderOption[];
  preset: { orderId?: number; invoiceId?: number; supplier?: PickedContact | null; kind?: "bill" | "opening"; /** What a new bill starts as: goods for a trader, services for a service provider. */ category?: string; /** Made from a purchase order. */ from?: FromOrder };
  /** A draft carried on with. */
  draft?: { id: number; data: BillDraft } | null;
  edit?: BillEdit;
}) {
  const { money } = useMoney();
  const book = useBook();
  const router = useRouter();
  const [pending, start] = useTransition();
  const { supplierTerms, rights, sellFirst } = useCompany();
  const [waiting, setWaiting] = useState(() => !!preset.invoiceId && sellFirst && !edit && !draft && !preset.from);
  const today = dubaiToday();
  const blank = (taxCode = "SR"): Line => ({ key: newKey(), description: "", qty: "1", unitCost: "", taxCode, itemId: null, itemSku: null, trackSerials: false, serials: "" });
  const [v, setV] = useState<BillDraft>(
    () =>
      (draft && { ...draft.data, lines: draft.data.lines.map((l) => ({ ...l, key: newKey() })) }) || {
        kind: preset.kind ?? "bill",
        supplier: preset.supplier ?? null,
        po: preset.from?.po ?? null,
        supplierRef: edit?.supplierRef ?? "",
        billDate: edit?.billDate ?? today,
        termsDays: edit?.termsDays ?? preset.from?.termsDays ?? preset.supplier?.supplierTerms ?? supplierTerms,
        sale: preset.orderId ? `o${preset.orderId}` : preset.invoiceId ? `i${preset.invoiceId}` : "",
        category: edit?.category ?? (preset.orderId || preset.invoiceId ? "cogs" : (preset.category ?? "cogs")),
        vatTyped: edit?.vatTyped != null ? String(edit.vatTyped) : "",
        addVat: false,
        notes: edit?.notes ?? "",
        lines: edit?.lines.map((l) => ({ ...l, key: newKey(), qty: String(l.qty), unitCost: String(roundMoney(l.unitCost, book.decimals)), taxCode: l.taxCode === NO_VAT ? "SR" : l.taxCode, serials: l.serials.join("\n") })) ??
          preset.from?.lines.map((l) => ({ ...l, key: newKey(), qty: String(l.toCome), toCome: qtyText({ ...l, qty: l.toCome }), unitCost: String(roundMoney(l.unitCost, book.decimals)), taxCode: l.taxCode === NO_VAT ? "SR" : l.taxCode, serials: "" })) ?? [blank()],
      },
  );
  const patch = (p: Partial<BillDraft>) => setV((cur) => ({ ...cur, ...p }));
  const set = (key: number, p: Partial<Line>) => setV((cur) => ({ ...cur, lines: cur.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }));
  const [reason, setReason] = useState("");

  // the bill's own day decides: registered, the VAT is claimed back; not registered, it is part of the cost
  const vat = useVat(v.billDate);
  const opening = v.kind === "opening";
  const parsed = v.lines
    .map((l) => ({ id: l.id, description: l.description.trim(), qty: num(l.qty), unitCost: num(l.unitCost), taxCode: opening || !vat ? NO_VAT : l.taxCode, itemId: opening ? null : l.itemId, ...(opening ? {} : unitSent(l)), serials: !opening && l.itemId && l.trackSerials ? serialList(l.serials) : [], poItemId: l.poItemId, invoiceItemId: opening ? null : l.invoiceItemId }))
    .filter((l) => l.description && l.qty > 0);
  const typedVat = !opening && v.vatTyped.trim() ? num(v.vatTyped) : null;
  const costly = !vat && v.addVat && !opening;
  const net = billTax(parsed, book).subtotal;
  const t = costly ? billTax(costsWithVat(parsed, book, typedVat), book) : billTax(parsed, book, vat ? typedVat : null);
  const charged = parsed.some((l) => l.taxCode === "SR");
  const missing = !v.supplier
    ? "Pick the supplier"
    : !opening && !v.supplierRef.trim()
      ? "Enter the number on their invoice"
      : !parsed.length || t.total <= 0
        ? "Add at least one line with a cost"
        : !v.billDate
          ? "Pick the date"
          : edit && reason.trim().length < 3
            ? "Say why it is changed"
            : null;
  const keep = useDraft("bill", { id: draft?.id ?? null, values: { ...v }, label: [v.supplier?.name, v.supplierRef.trim()].filter(Boolean).join(" · "), total: t.total, worth: !edit && (!!v.supplier || parsed.length > 0) });

  const addLine = () => {
    setV((cur) => ({ ...cur, lines: [...cur.lines, blank(cur.lines.at(-1)?.taxCode)] }));
    focusLastLine();
  };
  // a line from the item list: its name, last purchase price and VAT code; goods make it a goods bill
  const pickItem = (l: Line, it: PickedItem) => {
    const cost = pickedUnit(it).purchasePrice;
    set(l.key, { description: it.name, unitCost: cost != null ? String(cost) : l.unitCost, ...unitsOf(it), taxCode: purchaseCodes(book).includes(it.taxCode) ? it.taxCode : "SR", itemId: it.id, itemSku: it.sku, trackSerials: it.trackSerials, serials: "", invoiceItemId: null, saleNote: undefined });
    if (it.kind === "goods") patch({ category: "cogs" });
  };
  // sold lines from the side panel: each tied to its sale when it was bought for it (a short stock item just refills stock)
  const addSold = (sold: WaitingToBill[]) => {
    const lines = sold.map((w): Line => {
      const cost = w.item?.purchasePrice;
      return {
        key: newKey(),
        description: w.description,
        qty: String(w.qty),
        unitCost: cost != null ? String(cost) : "",
        taxCode: w.item && purchaseCodes(book).includes(w.item.taxCode) ? w.item.taxCode : "SR",
        itemId: w.itemId,
        itemSku: w.item?.sku ?? null,
        trackSerials: !!w.item?.trackSerials,
        serials: "",
        units: w.item?.units,
        unit: w.unit,
        unitPer: 1,
        invoiceItemId: w.kind === "buy" ? w.invoiceItemId : null,
        soldLine: w.invoiceItemId,
        saleNote: `${w.invoiceNumber} · ${w.customer}`,
      };
    });
    setV((cur) => ({ ...cur, category: "cogs", lines: [...cur.lines.filter((l) => l.description.trim() || l.itemId), ...lines] }));
  };
  const taken = new Set(v.lines.flatMap((l) => (l.invoiceItemId || l.soldLine ? [l.invoiceItemId || l.soldLine!] : [])));

  const save = () =>
    start(async () => {
      try {
        const values = { kind: v.kind, supplierId: v.supplier!.id, supplierRef: v.supplierRef.trim(), billDate: v.billDate, termsDays: v.termsDays, category: v.category, ...saleOf(v.sale), purchaseOrderId: v.po?.id ?? null, lines: parsed, vatPct: t.vatPct, vatAmount: charged || costly ? typedVat : null, addVat: costly, notes: v.notes };
        const r = edit ? await editBill(edit.id, values, { reason, version: edit.version }) : await createBill(values, await keep.finish());
        toast.success(edit ? `${edit.number} corrected` : "Bill saved");
        router.replace(`/bills/${r.id}`);
        router.refresh();
      } catch (e) {
        keep.resume();
        toast.error(errorText(e));
      }
    });

  const options = taxCodeOptions(purchaseCodes(book), book);
  const columns: LineColumn<Line>[] = [
    ...(!opening && vat ? [{ key: "vat", label: "VAT", width: "9rem", cell: (l: Line) => <TaxCodeSelect options={options} value={l.taxCode} onChange={(c) => set(l.key, { taxCode: c })} /> }] : []),
    { key: "qty", label: "Qty", width: "4.5rem", end: true, cell: (l) => <Input aria-label="Quantity" inputMode="decimal" className="text-end" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /> },
    { key: "cost", label: "Unit cost", needed: true, width: "6.5rem", end: true, cell: (l) => <Input aria-label={vat || costly ? "Unit cost before VAT" : "Unit cost"} inputMode="decimal" className="text-end" value={l.unitCost} onChange={(e) => set(l.key, { unitCost: e.target.value })} placeholder="0" /> },
    { key: "amount", label: "Amount", width: "8.5rem", end: true, cell: (l) => <LineAmount>{money(lineCost({ qty: num(l.qty), unitCost: num(l.unitCost) }, book.decimals))}</LineAmount> },
  ];

  return (
    <DocScreen
      why={missing}
      back={edit ? `/bills/${edit.id}` : "/bills"}
      title={edit ? `Correct ${edit.number}` : opening ? "Unpaid bill from before" : "New bill"}
      subtitle={edit ? "The number stays, the books follow, and the bill as it was is kept." : opening ? "What you still owe a supplier from before you started here" : v.po ? `What came of ${v.po.number}. Change the quantities if only a part came.` : "A supplier's invoice, to pay now or later"}
      total={money(t.total)}
      draft={edit ? undefined : keep.state}
      actions={
        <>
          {edit && <ReasonField value={reason} onChange={setReason} className="max-sm:order-first max-sm:basis-full sm:w-64" />}
          <Button size="sm" pending={pending} disabled={!!missing} onClick={save} title={missing ?? undefined}>
            <Save /> {edit ? "Save correction" : "Save bill"}
          </Button>
        </>
      }
      notices={edit?.lockedUntil ? <LockedNotice until={edit.lockedUntil} party="supplier" /> : undefined}
    >
      {!edit && !v.po && rights.includes("books.edit") && (
        <Choice
          big
          label="What is it"
          value={v.kind}
          options={[
            ["bill", "Supplier bill"],
            ["opening", "Unpaid from before (opening balance)"],
          ]}
          onChange={(kind) => patch({ kind })}
        />
      )}
      <DocHead>
        <DocField id="b-sup" label="Supplier" wide>
          <ContactPicker id="b-sup" role="supplier" value={v.supplier} locked={!!edit?.supplierLocked || !!v.po} autoFocus={!v.supplier} onChange={(s) => {
            patch({ supplier: s, ...(s && typeof s.supplierTerms === "number" ? { termsDays: s.supplierTerms } : {}) });
            // next: their invoice number (an opening balance needs none, so its lines come next)
            if (s) requestAnimationFrame(() => (opening ? focusFirstLine() : document.getElementById("b-ref")?.focus()));
          }} />
        </DocField>
        <DocField id="b-ref" label={`Their invoice no.${opening ? "" : " (required)"}`}>
          <Input id="b-ref" value={v.supplierRef} onChange={(e) => patch({ supplierRef: e.target.value })} maxLength={60} placeholder="As printed on it" />
        </DocField>
        <DocField id="b-date" label="Bill date">
          <DateField id="b-date" max={today} value={v.billDate} onChange={(e) => patch({ billDate: e.target.value })} />
        </DocField>
        <DocField id="b-order" label="Bought for this sale" wide>
          <SaleSelect id="b-order" value={v.sale} orders={orders} invoices={invoices} onChange={(sale) => patch({ sale, ...(sale ? { category: "cogs" } : {}) })} />
        </DocField>
        <DocField id="b-cat" label="Category">
          <CategorySelect id="b-cat" value={v.category} onChange={(category) => patch({ category })} />
        </DocField>
        <DocField id="b-terms" label="Pay within" hint={v.billDate ? `Due ${longDay(dueDateFor(v.billDate, v.termsDays))}` : undefined}>
          <SupplierTermsSelect id="b-terms" value={v.termsDays} onChange={(termsDays) => patch({ termsDays })} />
        </DocField>
      </DocHead>

      <DocLines
        itemLabel={opening ? "What is still owed (one line is enough)" : "Item"}
        lines={v.lines}
        columns={columns}
        onAdd={addLine}
        onRemove={(key) => patch({ lines: v.lines.filter((l) => l.key !== key) })}
        onUndo={(line, at) => setV((cur) => (cur.lines.some((l) => l.key === line.key) ? cur : { ...cur, lines: [...cur.lines.slice(0, at), line, ...cur.lines.slice(at)] }))}
        hint={
          <>
            {vat && !opening ? "Prices before VAT, as on the supplier's invoice." : null}
            {sellFirst && !opening && !v.po && (
              <Button type="button" size="xs" variant="outline" className="ms-1" onClick={() => setWaiting(true)} title="Sold lines with no supplier bill yet">
                <PackageSearch /> Add sold items waiting for a bill
              </Button>
            )}
          </>
        }
        item={(l) => (
          <ItemField
            items={!opening}
            value={l.description}
            sku={opening ? null : l.itemSku}
            placeholder={opening ? `Opening balance ${v.supplierRef}`.trim() : "Item, code, or what it is"}
            onText={(s) => set(l.key, { description: s })}
            onPick={(it) => pickItem(l, it)}
            onUnlink={() => set(l.key, { itemId: null, itemSku: null, trackSerials: false, serials: "", invoiceItemId: null, saleNote: undefined, ...NO_UNITS })}
          >
            {!opening && l.itemId ? <UnitField line={l} qty={num(l.qty)} onChange={(to, from) => set(l.key, { unit: to.name, unitPer: to.per, unitCost: priceInUnit(l.unitCost, { list: from.purchasePrice, per: from.per }, { list: to.purchasePrice, per: to.per }, book.decimals) })} /> : null}
            {l.poItemId && l.toCome != null && <span>{l.toCome} still to come</span>}
            {l.saleNote && <span title="The sale this line was bought for">for {l.saleNote}</span>}
          </ItemField>
        )}
        below={(l) => (!opening && l.itemId && l.trackSerials ? <SerialsField qty={baseQty({ qty: num(l.qty), unitPer: l.unitPer })} value={l.serials} onChange={(serials) => set(l.key, { serials })} label="Serial numbers received" /> : null)}
      />

      {waiting && <WaitingPanel open onClose={() => setWaiting(false)} onAdd={addSold} taken={taken} tick={preset.invoiceId} />}

      <DocFoot
        totals={
          <>
            {!opening && !vat && (
              <label className="mb-1 flex items-start gap-2" title="You are not registered for VAT, so VAT you pay cannot be claimed back: it is part of what the goods cost">
                <Checkbox className="mt-0.5" checked={v.addVat} onCheckedChange={(on) => patch({ addVat: on === true })} />
                <span>
                  These prices are before VAT: add it
                  <span className="block text-xs text-muted-foreground">It becomes part of the cost. Leave it off when the prices include VAT or there is none.</span>
                </span>
              </label>
            )}
            {(vat || costly) && !opening && <TotalRow label="Subtotal">{money(costly ? net : t.subtotal)}</TotalRow>}
            {!opening && (vat || costly) && (
              <TotalRow label="VAT">
                {charged || costly ? (
                  <Input
                    aria-label="VAT amount on their invoice"
                    title="Type the VAT amount only when their invoice shows a different figure"
                    inputMode="decimal"
                    className="h-7 w-28 text-end"
                    value={v.vatTyped}
                    onChange={(e) => patch({ vatTyped: e.target.value })}
                    placeholder={costly ? String(exact(billTax(costsWithVat(parsed, book), book).subtotal - net)) : String(t.vat)}
                  />
                ) : (
                  money(0)
                )}
              </TotalRow>
            )}
            {t.selfAssessed > 0 && (
              <TotalRow label={<span className="text-xs">Reverse charge VAT, ours to report</span>} title="Not paid to the supplier: we report it and reclaim it on the VAT return">
                <span className="text-xs text-muted-foreground">{money(t.selfAssessed)}</span>
              </TotalRow>
            )}
            <TotalRow label="Total" strong={(vat || costly) && !opening}>
              {money(t.total)}
            </TotalRow>
          </>
        }
      >
        <DocField id="b-notes" label="Note (inside the company only)">
          <Textarea id="b-notes" rows={2} value={v.notes} onChange={(e) => patch({ notes: e.target.value })} maxLength={1000} placeholder="Optional" />
        </DocField>
      </DocFoot>
    </DocScreen>
  );
}
