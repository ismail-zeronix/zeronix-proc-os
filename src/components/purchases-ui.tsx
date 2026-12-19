"use client";

import { Ban, HandCoins, Pencil, Receipt, Save, Undo2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createExpense,
  recordSupplierPayment,
  voidBill,
  voidSupplierPayment,
} from "@/app/(app)/bills/actions";
import { editExpense } from "@/app/(app)/bills/correct-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { ReasonField } from "@/components/corrections-ui";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { dubaiToday } from "@/lib/dates";
import { PAYMENT_METHODS } from "@/lib/invoicing";
import { billTax, CATEGORIES } from "@/lib/purchases";
import { NO_VAT, purchaseCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import { termsWith, useLists, useMoney, useBook, useVat } from "@/components/app/company-context";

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

export interface OrderOption {
  id: number;
  number: string;
  companyName: string;
}

/** "o12" for a customer order, "i34" for a direct invoice with no order. */
export const saleOf = (value: string) => ({ orderId: value.startsWith("o") ? Number(value.slice(1)) : null, invoiceId: value.startsWith("i") ? Number(value.slice(1)) : null });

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

export function SupplierTermsSelect({ id, value, onChange }: { id: string; value: number; onChange: (v: number) => void }) {
  const options = termsWith(useLists().terms, value);
  return (
    <NativeSelect className="w-full" id={id} value={String(value)} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map((t) => (
        <NativeSelectOption key={t} value={String(t)}>
          {t === 0 ? "Cash / on receipt" : `${t} days`}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

export function CategorySelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <NativeSelect className="w-full" id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {CATEGORIES.map((c) => (
        <NativeSelectOption key={c.key} value={c.key}>
          {c.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

export function SaleSelect({ id, value, onChange, orders, invoices }: { id: string; value: string; onChange: (v: string) => void; orders: OrderOption[]; invoices: OrderOption[] }) {
  return (
    <NativeSelect className="w-full" id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <NativeSelectOption value="">Not for a particular sale</NativeSelectOption>
      {orders.map((o) => (
        <NativeSelectOption key={`o${o.id}`} value={`o${o.id}`}>
          {o.number} · {o.companyName}
        </NativeSelectOption>
      ))}
      {invoices.map((i) => (
        <NativeSelectOption key={`i${i.id}`} value={`i${i.id}`}>
          {i.number} · {i.companyName}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function TaxCodeSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const book = useBook();
  const TAX_OPTIONS = taxCodeOptions(purchaseCodes(book), book);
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

export interface ExpenseEdit {
  id: number;
  number: string;
  version: number;
  paidOn: string;
  category: string;
  supplier: PickedContact | null;
  paidTo: string;
  description: string;
  amount: number;
  taxCode: string;
  method: "cash" | "bank";
  reference: string;
  bankAccountId: number | null;
  orderId: number | null;
  invoiceId: number | null;
  notes: string;
}

/** Money spent on the spot: the expense and its payment in one step. With `edit`, a saved one is corrected. */
export function ExpenseDialog({ orders, invoices, defaultOpen = false, accounts = [], edit }: { orders: OrderOption[]; invoices: OrderOption[]; defaultOpen?: boolean; accounts?: BankOption[]; edit?: ExpenseEdit }) {
  const { money } = useMoney();
  const book = useBook();
  const [open, setOpen] = useState(defaultOpen);
  const [pending, run] = useRun();
  const [reason, setReason] = useState("");
  const blank = edit
    ? { ...edit, amount: String(edit.amount), taxCode: edit.taxCode === NO_VAT ? "OS" : edit.taxCode, orderId: edit.orderId ? `o${edit.orderId}` : edit.invoiceId ? `i${edit.invoiceId}` : "" }
    : { paidOn: dubaiToday(), category: "transport", supplier: null as PickedContact | null, paidTo: "", description: "", amount: "", taxCode: "OS", method: "cash" as "cash" | "bank", reference: "", orderId: "", notes: "" };
  const [f, setF] = useState(blank);
  const [bankAccountId, setBankAccountId] = useState<number | null>(edit?.bankAccountId ?? null);
  const vat = useVat(f.paidOn);
  const t = billTax([{ qty: 1, unitCost: num(f.amount), taxCode: vat ? f.taxCode : NO_VAT }], book);
  const can = num(f.amount) > 0 && f.description.trim().length >= 2 && (!!f.supplier || !!f.paidTo.trim()) && (f.method === "cash" || !!f.reference.trim()) && (!edit || reason.trim().length >= 3);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setF(blank);
          setReason("");
          setBankAccountId(edit?.bankAccountId ?? null);
        }
      }}
    >
      <DialogTrigger
        render={
          edit ? (
            <Button size="sm" variant="outline">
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
          <DialogTitle>{edit ? `Correct ${edit.number}` : "New expense"}</DialogTitle>
          <DialogDescription>{edit ? "Its payment changes with it. The expense as it was is kept." : "Paid on the spot. For a supplier invoice paid later, use Bills."}</DialogDescription>
        </DialogHeader>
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
          <ContactPicker id="ex-sup" role="supplier" value={f.supplier} onChange={(supplier) => setF({ ...f, supplier })} placeholder="A supplier, or type the name below" />
          {!f.supplier && <Input aria-label="Who was paid" value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} placeholder="e.g. ENOC, DEWA, landlord, staff name" maxLength={120} />}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ex-desc">What for</Label>
          <Input id="ex-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Fuel for delivery van, October" maxLength={300} />
        </div>
        <div className={`grid gap-3 ${vat ? "grid-cols-2" : ""}`}>
          <div className="grid gap-1.5">
            <Label htmlFor="ex-amt">{vat ? "Amount before VAT" : "Amount paid, with any VAT in it"}</Label>
            <Input id="ex-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="Amount" />
          </div>
          {vat && (
            <div className="grid gap-1.5">
              <Label htmlFor="ex-vat">VAT on the receipt</Label>
              <TaxCodeSelect id="ex-vat" value={f.taxCode} onChange={(v) => setF({ ...f, taxCode: v })} />
            </div>
          )}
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
          <Label htmlFor="ex-order">For this sale (optional)</Label>
          <SaleSelect id="ex-order" value={f.orderId} orders={orders} invoices={invoices} onChange={(v) => setF({ ...f, orderId: v })} />
        </div>
        {edit && <ReasonField value={reason} onChange={setReason} className="w-full" />}
        <DialogFooter>
          <Button
            pending={pending}
            disabled={!can}
            onClick={() =>
              run(
                () => {
                  const values = {
                    paidOn: f.paidOn,
                    category: f.category,
                    supplierId: f.supplier?.id ?? null,
                    paidTo: f.paidTo,
                    description: f.description,
                    amount: num(f.amount),
                    taxCode: f.taxCode,
                    method: f.method,
                    reference: f.reference,
                    bankAccountId: pickedAccount(accounts, f.method, bankAccountId),
                    ...saleOf(f.orderId),
                    notes: f.notes,
                  };
                  return edit ? editExpense(edit.id, values, { reason, version: edit.version }) : createExpense(values);
                },
                edit ? `${edit.number} corrected` : "Expense saved",
                () => setOpen(false),
              )
            }
          >
            <Save /> {edit ? "Save correction" : "Save expense"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PayBillDialog({ billId, number, balance, billDate, accounts = [] }: { billId: number; number: string; balance: number; billDate: string; accounts?: BankOption[] }) {
  const { money } = useMoney();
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
            <Label htmlFor="pb-amount">Amount</Label>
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

