"use client";

import type { ComponentType } from "react";
import { DealPicker } from "@/components/deal-picker";
import { Field } from "@/components/line-table";
import { CustomerPicker } from "@/components/party-pickers";
import { CategorySelect, SaleSelect, SupplierSelect } from "@/components/purchases-ui";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { dubaiToday } from "@/lib/dates";
import { dueDateFor, saleTermsChoices, termsLabel, TERMS_OPTIONS } from "@/lib/invoicing";
import { longDay } from "@/lib/quotation";
import { isPurchase } from "./state";
import type { Ed } from "./types";

/** Two or more choices in one small box: one stop for Tab, the arrow keys switch. `icons`: the document tabs, the open one in blue. */
export function Choice<T extends string | number>({ label, value, options, onChange, icons, className = "" }: { label: string; value: T; options: readonly (readonly [T, string, string?])[]; onChange: (v: T) => void; icons?: Partial<Record<string, ComponentType<{ className?: string }>>>; className?: string }) {
  return (
    <div className={`inline-flex rounded-lg bg-muted p-0.5 text-sm ${className}`} role="radiogroup" aria-label={label}>
      {options.map(([v, text, full], i) => {
        const Icon = icons?.[String(v)];
        return (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          aria-label={full}
          title={full}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          onKeyDown={(e) => {
            const step = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const next = (i + step + options.length) % options.length;
            onChange(options[next][0]);
            (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
          }}
          className={`flex flex-auto items-center justify-center gap-1.5 rounded-md px-2.5 font-medium whitespace-nowrap sm:px-3 ${icons ? "py-1" : "py-0.5"} ${value !== v ? "text-muted-foreground hover:text-foreground" : icons ? "bg-primary text-primary-foreground shadow-sm" : "bg-background shadow-sm"}`}
        >
          {Icon && <Icon className="size-4 max-sm:hidden" />}
          {text}
        </button>
        );
      })}
    </div>
  );
}

function Terms({ ed, id, label }: { ed: Ed; id: string; label: string }) {
  const { s, set } = ed;
  const billDays: number[] = TERMS_OPTIONS.includes(s.termsDays as (typeof TERMS_OPTIONS)[number]) ? [...TERMS_OPTIONS] : [...TERMS_OPTIONS, s.termsDays].sort((a, b) => a - b);
  const days = isPurchase(s.type) ? billDays : saleTermsChoices(s.termsDays);
  const dated = s.type === "invoice" || s.type === "bill";
  return (
    <Field label={label} htmlFor={id} aside={dated && s.date ? `Due ${longDay(dueDateFor(s.date, s.termsDays)).replace(/ \d{4}$/, "")}` : undefined}>
      <NativeSelect className="w-full" id={id} value={String(s.termsDays)} onChange={(e) => set({ termsDays: Number(e.target.value) })}>
        {days.map((d) => (
          <NativeSelectOption key={d} value={String(d)}>
            {termsLabel(d)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

function SaleHeader({ ed }: { ed: Ed }) {
  const { p, s, set, info, fixed } = ed;
  const invoice = s.type === "invoice";
  const project = invoice && s.kind === "project";
  const today = dubaiToday();
  return (
    <div className="grid min-w-0 items-start gap-x-4 gap-y-2 @min-[52rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="grid min-w-0 content-start gap-1">
        <Field label={s.type === "quote" ? "Customer or lead" : "Customer"} htmlFor="doc-co">
          <CustomerPicker
            id="doc-co"
            value={s.company}
            onChange={ed.pickCompany}
            onEdited={ed.customerEdited}
            locked={ed.viewing || !!s.quote || !!p.edit?.customerLocked}
            canAdd={p.can.finance}
            notFound={p.can.finance ? "No customer matches. Add them with New customer." : "No customer matches. Add the company in CRM first."}
            placeholder={s.type === "quote" ? "Search customers and leads by name…" : undefined}
            autoFocus={!s.company && !p.edit}
            address={invoice ? { value: s.address, onChange: (address) => set({ address }), label: "Address on the invoice" } : undefined}
            trn={s.company ? (info?.trn ?? s.trn) : null}
          />
        </Field>
      </div>
      {/* always six fields, three to a row, so nothing moves when the customer or the tab changes */}
      <div className="grid min-w-0 grid-cols-2 content-start gap-x-3 gap-y-2 @min-[32rem]:grid-cols-3">
        {invoice && (
          <Field label="Invoice date" htmlFor="doc-date" title={p.rules.stockStart ? (ed.moves ? "Item lines take stock out." : project ? "A project invoice moves no stock." : "Before the stock start: no stock moves.") : undefined}>
            <Input id="doc-date" type="date" max={today} value={s.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
        )}
        {s.type === "quote" && (
          <Field label="Valid until" htmlFor="doc-valid">
            <Input id="doc-valid" type="date" min={p.edit?.dealLocked ? undefined : today} value={s.validUntil ?? ""} onChange={(e) => set({ validUntil: e.target.value })} />
          </Field>
        )}
        <Terms ed={ed} id="doc-terms" label={invoice ? "Terms" : "Payment terms"} />
        {!invoice && (
          <Field label="VAT">
            <Choice label="VAT" className="h-8 w-full" value={s.vatPct > 0 ? 5 : 0} options={[[5, "5%", "Standard 5%"], [0, "0%", "Zero-rated"]] as const} onChange={(vatPct) => set({ vatPct })} />
          </Field>
        )}
        {s.type !== "quote" && (
          <Field label="Customer PO / LPO" htmlFor="doc-ref">
            <Input id="doc-ref" value={s.customerRef} onChange={(e) => set({ customerRef: e.target.value })} maxLength={60} placeholder="Optional" />
          </Field>
        )}
        {invoice ? (
          <>
            <Field label="Invoice for">
              {fixed ? (
                <Input aria-label="Invoice for" disabled value={project ? "Project" : "Product sale"} />
              ) : (
                <Choice
                  label="Invoice type"
                  className="h-8 w-full"
                  value={s.kind}
                  options={
                    [
                      ["product", "Product", "Product sale"],
                      ["project", "Project", "Project"],
                    ] as const
                  }
                  onChange={ed.pickKind}
                />
              )}
            </Field>
            <Field label={project ? "Project" : "Deal"} htmlFor="doc-deal" title={fixed ? undefined : project ? "Its bills, expenses and invoices add up in Accounts › Projects." : "Optional. An open deal invoiced here moves to Won."}>
              {fixed && !s.deal ? <Input id="doc-deal" disabled value={project ? "No project" : "No deal"} /> : <DealPicker id="doc-deal" kind={s.kind} companyId={s.company?.id ?? null} value={s.deal} locked={fixed} onChange={ed.pickDeal} />}
            </Field>
            <Field label="Delivery date" htmlFor="doc-supply" aside={s.supplyDate || ed.viewing ? undefined : "If different"} title="Only when the goods were delivered on another day than the invoice date">
              <Input id="doc-supply" type="date" value={s.supplyDate} onChange={(e) => set({ supplyDate: e.target.value })} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Salesperson" htmlFor="doc-owner" title="The quote is signed by them">
              <NativeSelect className="w-full" id="doc-owner" disabled={s.type === "order" && !!p.edit} value={String(s.ownerId ?? "")} onChange={(e) => set({ ownerId: Number(e.target.value) || null })}>
                {p.people.map((x) => (
                  <NativeSelectOption key={x.id} value={String(x.id)}>
                    {x.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Deal" htmlFor="doc-deal">
              <NativeSelect
                className="w-full"
                id="doc-deal"
                disabled={!s.company || !info || !!p.edit?.dealLocked}
                value={String(s.deal?.id ?? "")}
                onChange={(e) => {
                  const d = info?.deals.find((x) => String(x.id) === e.target.value);
                  const company = s.company!;
                  set(d ? { deal: { id: d.id, title: d.title, kind: "product", companyId: company.id, companyName: company.name, projectNumber: null }, ...(d.contactId ? { contactId: d.contactId } : {}), ...(d.ownerId && p.people.some((x) => x.id === d.ownerId) ? { ownerId: d.ownerId } : {}) } : { deal: null });
                }}
              >
                <NativeSelectOption value="">No deal</NativeSelectOption>
                {s.deal && !info?.deals.some((d) => d.id === s.deal!.id) && <NativeSelectOption value={String(s.deal.id)}>{s.deal.title}</NativeSelectOption>}
                {info?.deals.map((d) => (
                  <NativeSelectOption key={d.id} value={String(d.id)}>
                    {d.title} · {d.stageLabel}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Contact" htmlFor="doc-contact">
              <NativeSelect className="w-full" id="doc-contact" disabled={!s.company || !info} value={String(s.contactId ?? "")} onChange={(e) => set({ contactId: Number(e.target.value) || null })}>
                <NativeSelectOption value="">No contact</NativeSelectOption>
                {s.contactId && !info && <NativeSelectOption value={String(s.contactId)}>Contact</NativeSelectOption>}
                {info?.contacts.map((c) => (
                  <NativeSelectOption key={c.id} value={String(c.id)}>
                    {c.name}
                    {c.jobTitle ? ` · ${c.jobTitle}` : ""}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </>
        )}
      </div>
    </div>
  );
}

function BillHeader({ ed }: { ed: Ed }) {
  const { p, s, set } = ed;
  const { suppliers, orders, invoices, projects } = p.purchase!;
  return (
    <div className="grid min-w-0 gap-x-3 gap-y-2 @min-[30rem]:grid-cols-2 @min-[54rem]:grid-cols-4">
      <Field label="Supplier" htmlFor="b-sup" className="@min-[54rem]:col-span-2">
        <SupplierSelect id="b-sup" value={s.supplierId} suppliers={suppliers} onChange={(v, x) => set({ supplierId: v, ...(x ? { termsDays: x.termsDays } : {}) })} />
      </Field>
      <Field
        label={s.proforma ? "Their proforma no." : "Their invoice no."}
        htmlFor="b-ref"
        aside={
          p.edit || s.opening ? undefined : (
            <label className="inline-flex h-4 items-center gap-1 align-top" title="A proforma stays a draft. When the tax invoice comes, untick this and type its number and date.">
              <input type="checkbox" tabIndex={-1} className="size-3" checked={s.proforma} onChange={(e) => set({ proforma: e.target.checked })} /> Proforma
            </label>
          )
        }
      >
        <Input id="b-ref" value={s.supplierRef} onChange={(e) => set({ supplierRef: e.target.value })} maxLength={60} placeholder="As printed on the bill" />
      </Field>
      <Field label="Bill date" htmlFor="b-date" aside={!s.opening && !ed.viewing && p.rules.stockStart ? (ed.moves ? "Items come into stock" : s.sale.startsWith("p") ? "Cost of the project, not stock" : "Before the stock start") : undefined}>
        <Input id="b-date" type="date" max={dubaiToday()} value={s.date} onChange={(e) => set({ date: e.target.value })} />
      </Field>
      <Terms ed={ed} id="b-terms" label="Pay within" />
      <Field label="Category" htmlFor="b-cat">
        <CategorySelect id="b-cat" value={s.category} onChange={(category) => set({ category })} />
      </Field>
      <Field label="Bought for a project or sale" htmlFor="b-order" className="@min-[54rem]:col-span-2">
        <SaleSelect id="b-order" value={s.sale} orders={orders} invoices={invoices} projects={projects} onChange={ed.pickSale} />
      </Field>
    </div>
  );
}

/** A purchase order: who supplies it, when, and the sale it is bought for. Its bill gets all of it. */
function PoHeader({ ed }: { ed: Ed }) {
  const { p, s, set } = ed;
  const { suppliers, orders, invoices, projects } = p.purchase!;
  return (
    <div className="grid min-w-0 gap-x-3 gap-y-2 @min-[30rem]:grid-cols-2 @min-[54rem]:grid-cols-4">
      <Field label="Supplier" htmlFor="b-sup" className="@min-[54rem]:col-span-2">
        <SupplierSelect id="b-sup" value={s.supplierId} suppliers={suppliers} canAdd={p.can.finance} onChange={(v, x) => set({ supplierId: v, ...(x ? { termsDays: x.termsDays } : {}) })} />
      </Field>
      <Field label="Order date" htmlFor="po-date">
        <Input id="po-date" type="date" value={s.date} onChange={(e) => set({ date: e.target.value })} />
      </Field>
      <Field label="Delivery expected" htmlFor="po-expected" aside={s.expectedOn || ed.viewing ? undefined : "Optional"}>
        <Input id="po-expected" type="date" min={s.date || undefined} value={s.expectedOn} onChange={(e) => set({ expectedOn: e.target.value })} />
      </Field>
      <Terms ed={ed} id="b-terms" label="Pay within" />
      <Field label="Bought for a project or sale" htmlFor="b-order" className="@min-[30rem]:col-span-2 @min-[54rem]:col-span-3">
        <SaleSelect id="b-order" value={s.sale} orders={orders} invoices={invoices} projects={projects} onChange={ed.pickSale} />
      </Field>
    </div>
  );
}

export function DocDetails({ ed }: { ed: Ed }) {
  return ed.s.type === "bill" ? <BillHeader ed={ed} /> : ed.s.type === "po" ? <PoHeader ed={ed} /> : <SaleHeader ed={ed} />;
}
