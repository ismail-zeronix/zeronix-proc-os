"use client";

import { SearchSelect } from "@/components/search-select";
import { DateField } from "@/components/date-field";
import { FilePen, Printer, Save, Send } from "lucide-react";
import { SplitButton } from "@/components/split-button";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { customerChoices, saveQuote } from "@/app/(app)/quotes/actions";
import { termsWith, useBook, useCompany, useLists, useMoney, useVat } from "@/components/app/company-context";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import type { PickedItem } from "@/components/item-picker";
import { QuoteDocument, type QuoteBrand, type QuoteDocData } from "@/components/quote-document";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { termsLabel } from "@/lib/invoicing";
import { priceInUnit, type UnitChoice } from "@/lib/item-units";
import { roundQty } from "@/lib/money";
import { paperLang } from "@/lib/paper-words";
import { lineTotal, marginOf, sellPrice, totals } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";
import { DocField, DocFoot, DocHead, DocScreen, TotalRow } from "./doc-screen";
import { DocLines, focusFirstLine, focusLastLine, LineAmount, type LineColumn } from "./doc-lines";
import { newKey, num, readNum } from "./fields";
import { ItemField } from "./item-field";
import { NO_UNITS, pickedUnit, UnitField, unitSent, unitsOf, type LineUnits } from "./unit-field";
import { useDraft } from "./use-draft";

type Choices = Awaited<ReturnType<typeof customerChoices>>;
type Line = { key: number; description: string; qty: string; cost: string; margin: string; price: string; supplierName: string; itemId: number | null; itemSku: string | null } & LineUnits;

/** Everything typed on the form: what a draft keeps. */
export interface QuoteDraft {
  company: PickedContact | null;
  dealId: string;
  personId: string;
  ownerId: string;
  validUntil: string;
  termsDays: number;
  vatPct: number;
  terms: string;
  notes: string;
  lines: Line[];
}

export interface QuoteFormValues {
  id: number | null;
  number: string;
  company: PickedContact | null;
  dealId: number | null;
  personId: number | null;
  ownerId: number;
  validUntil: string;
  termsDays: number;
  vatPct: number;
  terms: string;
  notes: string;
  lines: ({ description: string; qty: number; costAed: number | null; unitPriceAed: number; supplierName: string; itemId?: number | null; itemSku?: string | null } & LineUnits)[];
}

const show = (n: number | null | undefined) => (n == null ? "" : String(n));
/** A deal title without the company name it usually starts with ("Acme LLC - 20 laptops"), when the company is shown beside it. */
const dealShort = (title: string, company?: string) => (company && title.toLowerCase().startsWith(company.toLowerCase()) ? title.slice(company.length).replace(/^[\s\-–·:,]+/, "") || title : title);

/**
 * The quote page, for a new quote and for changing one: who it is for (any customer or lead, with or without a CRM
 * deal), salesperson, terms, the lines with cost and margin kept inside, the printed terms and the internal notes.
 */
export function QuoteForm({ initial, initialChoices, draft = null, people, defaultMargin, backHref, subtitle, brand, createdAt }: {
  initial: QuoteFormValues;
  initialChoices: Choices | null;
  /** A draft carried on with. */
  draft?: { id: number; data: QuoteDraft } | null;
  people: { id: number; name: string }[];
  defaultMargin: number;
  backHref: string;
  /** Extra words under the title (e.g. "already sent: send it again after saving"). */
  subtitle?: string;
  brand: QuoteBrand;
  /** The day printed on a saved quote. */
  createdAt?: Date;
}) {
  const { money } = useMoney();
  const book = useBook();
  const router = useRouter();
  const lists = useLists();
  // cost and margin only for whoever may see them (Settings › People and roles); the others never receive them
  const me = useCompany();
  const costs = me.rights.includes("margin.see");
  // leads and deals only for a company with CRM switched on
  const crm = me.features.includes("crm");
  const vat = useVat();
  const [pending, start] = useTransition();
  const [choices, setChoices] = useState<Choices | null>(initialChoices);
  const blank = (): Line => ({ key: newKey(), description: "", qty: "1", cost: "", margin: "", price: "", supplierName: "", itemId: null, itemSku: null });
  const [v, setV] = useState<QuoteDraft>(
    () =>
      (draft && { ...draft.data, lines: draft.data.lines.map((l) => ({ ...l, key: newKey() })) }) || {
        company: initial.company,
        dealId: show(initial.dealId),
        personId: show(initial.personId),
        ownerId: String(initial.ownerId),
        validUntil: initial.validUntil,
        termsDays: initial.termsDays,
        vatPct: initial.vatPct,
        terms: initial.terms,
        notes: initial.notes,
        lines: initial.lines.length
          ? initial.lines.map((l) => ({ key: newKey(), description: l.description, qty: String(l.qty), cost: show(l.costAed), margin: show(marginOf(l.costAed, l.unitPriceAed)), price: String(l.unitPriceAed), supplierName: l.supplierName, itemId: l.itemId ?? null, itemSku: l.itemSku ?? null, unit: l.unit, unitPer: l.unitPer, units: l.units }))
          : [blank()],
      },
  );
  const patch = (p: Partial<QuoteDraft>) => setV((cur) => ({ ...cur, ...p }));
  const set = (key: number, p: Partial<Line>) => setV((cur) => ({ ...cur, lines: cur.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }));
  // not registered for VAT: no rate to choose, whatever an older quote carries
  const vatPct = vat ? v.vatPct : 0;

  const pickCompany = (c: PickedContact | null) => {
    if (!c) {
      setChoices(null);
      return patch({ company: null, dealId: "", personId: "" });
    }
    start(async () => {
      try {
        const ch = await customerChoices(c.id);
        setChoices(ch);
        // their details were only corrected: the deal and person picked stay
        if (c.id === v.company?.id) return patch({ company: c });
        patch({ company: c, dealId: "", personId: show(ch.contacts[0]?.id), ...(ch.termsDays !== null ? { termsDays: ch.termsDays } : {}) });
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const pickDeal = (id: string) => {
    const d = choices?.deals.find((x) => String(x.id) === id);
    patch({ dealId: id, ...(d?.personId ? { personId: String(d.personId) } : {}), ...(d?.ownerId ? { ownerId: String(d.ownerId) } : {}) });
  };

  const onCost = (l: Line, s: string) => {
    const c = readNum(s);
    const p = readNum(l.price);
    // a price typed before the cost stays: the margin follows from it, not the other way round
    if (c != null && p != null && readNum(l.margin) == null) return set(l.key, { cost: s, margin: show(marginOf(c, p)) });
    const m = readNum(l.margin) ?? (c != null ? defaultMargin : null);
    set(l.key, c != null && m != null ? { cost: s, margin: String(m), price: String(sellPrice(c, m, book.decimals)) } : { cost: s });
  };
  const onMargin = (l: Line, s: string) => {
    const c = readNum(l.cost);
    const m = readNum(s);
    set(l.key, c != null && m != null ? { margin: s, price: String(sellPrice(c, m, book.decimals)) } : { margin: s });
  };
  const onPrice = (l: Line, s: string) => {
    const p = readNum(s);
    const m = p != null ? marginOf(readNum(l.cost), p) : null;
    set(l.key, m != null ? { price: s, margin: String(m) } : { price: s });
  };
  /** A line from the item list: its name (and specs), its selling price and, for who may see it, its cost. */
  const fromItem = (it: PickedItem): Partial<Line> => {
    const u = pickedUnit(it);
    const cost = u.purchasePrice;
    const price = u.salePrice ?? (cost != null ? sellPrice(cost, defaultMargin, book.decimals) : null);
    // an item with no price or cost yet (one just saved from this line): what was typed stays
    return { description: it.description ? `${it.name}, ${it.description}` : it.name, ...(cost != null ? { cost: show(cost) } : {}), ...(price != null ? { price: show(price) } : {}), ...(cost != null && price != null ? { margin: show(marginOf(cost, price)) } : {}), supplierName: "", itemId: it.id, itemSku: it.sku, ...unitsOf(it) };
  };
  /** A carton in place of a piece: its own price and cost, or what was typed, times as many. */
  const onUnit = (l: Line, to: UnitChoice, from: UnitChoice) => {
    const cost = costs ? priceInUnit(l.cost, { list: from.purchasePrice, per: from.per }, { list: to.purchasePrice, per: to.per }, book.decimals) : l.cost;
    const price = priceInUnit(l.price, { list: from.salePrice, per: from.per }, { list: to.salePrice, per: to.per }, book.decimals);
    const c = readNum(cost);
    const p = readNum(price);
    set(l.key, { unit: to.name, unitPer: to.per, cost, price, ...(c != null && p != null ? { margin: show(marginOf(c, p)) } : {}) });
  };
  const addLine = () => {
    setV((cur) => ({ ...cur, lines: [...cur.lines, blank()] }));
    focusLastLine();
  };

  const priced = v.lines
    .map((l) => ({ description: l.description.trim(), qty: roundQty(num(l.qty)), costAed: costs ? readNum(l.cost) : undefined, unitPriceAed: num(l.price), supplierName: l.supplierName, itemId: l.itemId, ...unitSent(l) }))
    .filter((l) => l.description && l.qty > 0);
  const t = totals(priced.map((l) => ({ qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed })), vatPct, book.decimals);
  const profitPct = t.profit != null && t.soldWithCost > 0 ? Math.round((t.profit / t.soldWithCost) * 1000) / 10 : null;
  const missing = !v.company ? "Pick the customer" : !priced.length ? "Add at least one line" : priced.some((l) => l.unitPriceAed <= 0) ? "Every line needs a price" : !v.validUntil ? "Pick the day it runs out" : null;
  const keep = useDraft("quote", { id: draft?.id ?? null, values: { ...v }, label: v.company?.name ?? "", total: t.total, worth: !initial.id && (!!v.company || priced.length > 0) });

  const save = (then?: "send" | "print") => {
    const tab = then === "print" ? window.open("about:blank", "_blank") : null;
    start(async () => {
      try {
        const values = { companyId: v.company!.id, dealId: v.dealId ? Number(v.dealId) : null, personId: v.personId ? Number(v.personId) : null, ownerId: Number(v.ownerId), validUntil: v.validUntil, termsDays: v.termsDays, vatPct, lines: priced, terms: v.terms, notes: v.notes };
        const r = await saveQuote(initial.id, values, initial.id ? null : await keep.finish());
        toast.success(initial.id ? `Quote ${r.number} saved` : `Quote ${r.number} made`);
        router.replace(`/quotes/${r.id}${then === "send" ? "?then=send" : ""}`);
        if (tab) tab.location.href = `/print/quote/${r.id}?autoprint=1`;
        router.refresh();
      } catch (e) {
        tab?.close();
        keep.resume();
        toast.error(errorText(e));
      }
    });
  };

  const deal = choices?.deals.find((d) => String(d.id) === v.dealId);
  const person = choices?.contacts.find((c) => String(c.id) === v.personId);
  const columns: LineColumn<Line>[] = [
    { key: "qty", label: "Qty", width: "4.5rem", end: true, cell: (l) => <Input aria-label="Quantity" inputMode="decimal" className="text-end" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /> },
    ...(costs
      ? [
          { key: "cost", label: "Unit cost", width: "6rem", end: true, cell: (l: Line) => <Input aria-label="Unit cost" inputMode="decimal" className="text-end" placeholder="0" value={l.cost} onChange={(e) => onCost(l, e.target.value)} /> },
          { key: "margin", label: "Margin %", width: "4.5rem", end: true, cell: (l: Line) => <Input aria-label="Margin %" inputMode="decimal" className="text-end" placeholder="%" value={l.margin} onChange={(e) => onMargin(l, e.target.value)} /> },
        ]
      : []),
    { key: "price", label: "Unit price", needed: true, width: "6.5rem", end: true, cell: (l) => <Input aria-label="Unit price" inputMode="decimal" className="text-end" placeholder="0" value={l.price} onChange={(e) => onPrice(l, e.target.value)} /> },
    { key: "amount", label: "Amount", width: "8.5rem", end: true, cell: (l) => <LineAmount>{money(lineTotal({ qty: num(l.qty), unitPrice: num(l.price) }, book.decimals))}</LineAmount> },
  ];
  const doc: QuoteDocData = {
    number: initial.number || "New",
    createdAt: createdAt ?? new Date(),
    validUntil: v.validUntil || dubaiToday(),
    noVat: !vat,
    vatPct,
    subtotal: t.subtotal,
    vatAmount: t.vat,
    total: t.total,
    terms: v.terms,
    items: priced.map((l, i) => ({ id: i, description: l.description, qty: l.qty, unit: l.unit, unitPrice: l.unitPriceAed })),
    company: { name: v.company?.name ?? "The customer", nameAr: choices?.company.nameAr, address: choices?.company.address ?? "", trn: choices?.company.trn ?? "", country: choices?.company.country ?? "", phone: choices?.company.phone ?? "" },
    contact: person ? { name: person.name, jobTitle: person.jobTitle, email: person.email, phone: person.phone } : null,
    author: { name: people.find((p) => String(p.id) === v.ownerId)?.name ?? "", email: "", jobTitle: "", phone: "", mobile: "" },
  };

  return (
    <DocScreen
      why={missing}
      back={backHref}
      title={initial.number ? `Edit ${initial.number}` : "New quote"}
      subtitle={
        <>
          {v.company ? v.company.name : crm ? "Pick the customer or lead" : "Pick the customer"}
          {deal ? ` · ${dealShort(deal.title, v.company?.name)}` : v.company && crm ? " · instant quote, no deal" : ""}
          {subtitle ? ` · ${subtitle}` : ""}
        </>
      }
      total={money(t.total)}
      draft={initial.id ? undefined : keep.state}
      actions={
        <SplitButton
          pending={pending}
          disabled={!!missing}
          onClick={() => save()}
          title={missing ?? undefined}
          choices={[
            { label: initial.id ? "Save and send" : "Make and send", icon: <Send />, onSelect: () => save("send") },
            { label: initial.id ? "Save and print" : "Make and print", icon: <Printer />, onSelect: () => save("print") },
            ...(initial.id ? [] : [{ label: "Keep as draft for later", icon: <FilePen />, onSelect: () => router.push("/quotes") }]),
          ]}
        >
          <Save /> {initial.id ? "Save quote" : "Make quote"}
        </SplitButton>
      }
      paper={<QuoteDocument q={doc} brand={{ ...brand, lang: paperLang(choices?.company.paperLang, brand.lang) }} />}
    >
      <DocHead>
        <DocField id="qf-co" label="Customer" wide>
          <ContactPicker id="qf-co" role="customer" value={v.company} onChange={(c) => { pickCompany(c); if (c) focusFirstLine(); }} locked={!!initial.id} autoFocus={!initial.id && !v.company} />
        </DocField>
        <DocField id="qf-contact" label="Contact">
          <SearchSelect className="w-full" id="qf-contact" disabled={!choices} value={v.personId} onChange={(e) => patch({ personId: e.target.value })}>
            <NativeSelectOption value="">No contact</NativeSelectOption>
            {choices?.contacts.map((c) => (
              <NativeSelectOption key={c.id} value={String(c.id)}>
                {c.name}
                {c.jobTitle ? ` · ${c.jobTitle}` : ""}
              </NativeSelectOption>
            ))}
          </SearchSelect>
        </DocField>
        {crm && (
          <DocField id="qf-deal" label="CRM deal">
            <SearchSelect className="w-full" id="qf-deal" disabled={!choices} value={v.dealId} onChange={(e) => pickDeal(e.target.value)}>
              <NativeSelectOption value="">None: instant quote</NativeSelectOption>
              {choices?.deals.map((d) => (
                <NativeSelectOption key={d.id} value={String(d.id)}>
                  {d.title} · {d.stageLabel}
                </NativeSelectOption>
              ))}
            </SearchSelect>
          </DocField>
        )}
        <DocField id="qf-owner" label="Salesperson">
          <SearchSelect className="w-full" id="qf-owner" value={v.ownerId} onChange={(e) => patch({ ownerId: e.target.value })}>
            {people.map((p) => (
              <NativeSelectOption key={p.id} value={String(p.id)}>
                {p.name}
              </NativeSelectOption>
            ))}
          </SearchSelect>
        </DocField>
        <DocField id="qf-valid" label="Valid until">
          <DateField id="qf-valid" min={dubaiToday()} value={v.validUntil} onChange={(e) => patch({ validUntil: e.target.value })} />
        </DocField>
        <DocField id="qf-terms" label="Payment terms">
          <NativeSelect className="w-full" id="qf-terms" value={String(v.termsDays)} onChange={(e) => patch({ termsDays: Number(e.target.value) })}>
            {termsWith(lists.terms, v.termsDays).map((d) => (
              <NativeSelectOption key={d} value={String(d)}>
                {termsLabel(d)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </DocField>
        {vat && (
          <DocField id="qf-vat" label="VAT">
            <NativeSelect className="w-full" id="qf-vat" value={String(vatPct)} onChange={(e) => patch({ vatPct: Number(e.target.value) })}>
              <NativeSelectOption value="5">Standard 5%</NativeSelectOption>
              <NativeSelectOption value="0">Zero-rated</NativeSelectOption>
            </NativeSelect>
          </DocField>
        )}
      </DocHead>

      <DocLines
        lines={v.lines}
        columns={columns}
        onAdd={addLine}
        onRemove={(key) => patch({ lines: v.lines.filter((l) => l.key !== key) })}
        onUndo={(line, at) => setV((cur) => (cur.lines.some((l) => l.key === line.key) ? cur : { ...cur, lines: [...cur.lines.slice(0, at), line, ...cur.lines.slice(at)] }))}
        hint={costs ? "Cost and margin are never on the quote." : undefined}
        item={(l) => (
          <ItemField value={l.description} sku={l.itemSku} placeholder="Item, code, or what you are selling" onText={(s) => set(l.key, { description: s })} onPick={(it) => set(l.key, fromItem(it))} onUnlink={() => set(l.key, { itemId: null, itemSku: null, ...NO_UNITS })}>
            {l.itemId ? <UnitField line={l} qty={num(l.qty)} onChange={(to, from) => onUnit(l, to, from)} /> : null}
            {l.supplierName ? <span>from {l.supplierName}</span> : null}
          </ItemField>
        )}
      />

      <DocFoot
        totals={
          <>
            {vat && <TotalRow label="Subtotal">{money(t.subtotal)}</TotalRow>}
            {vat && <TotalRow label={vatPct ? `VAT ${vatPct}%` : "VAT (zero-rated)"}>{money(t.vat)}</TotalRow>}
            <TotalRow label="Total" strong={vat}>
              {money(t.total)}
            </TotalRow>
            {costs && t.profit != null && (
              <TotalRow label={<span className="text-xs">Profit (internal)</span>} title="Inside the company only: never shown on the quote">
                <span className="text-xs text-muted-foreground">
                  {money(t.profit)}
                  {profitPct != null ? ` · ${profitPct}%` : ""}
                </span>
              </TotalRow>
            )}
          </>
        }
      >
        <DocField id="qf-tc" label="Terms and conditions (printed on the quote)">
          <Textarea id="qf-tc" rows={4} value={v.terms} onChange={(e) => patch({ terms: e.target.value })} maxLength={4000} />
        </DocField>
        <DocField id="qf-notes" label="Internal notes (never printed)">
          <Textarea id="qf-notes" rows={2} value={v.notes} onChange={(e) => patch({ notes: e.target.value })} maxLength={2000} placeholder="Delivery promise, supplier stock, anything the team should know" />
        </DocField>
      </DocFoot>
    </DocScreen>
  );
}
