"use client";

import { Ban, FolderInput, HandCoins, Pencil, Plus, Receipt, Save, Undo2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createExpense,
  moveBillSale,
  recordSupplierPayment,
  updateExpense,
  voidBill,
  voidSupplierPayment,
} from "@/app/(app)/accounts/purchase-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { NewSupplierDialog } from "@/components/party-pickers";
import { SupplierDialog } from "@/components/supplier-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { dubaiToday } from "@/lib/dates";
import { PAYMENT_METHODS } from "@/lib/invoicing";
import { billTax, CATEGORIES } from "@/lib/purchases";
import { PURCHASE_TAX_CODES, taxCodeOptions } from "@/lib/tax/doc-tax";
import { money } from "@/lib/quotation";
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

/** A saved bill that cannot give its sale a cost says so, long enough to read. */
export const warn = (r: unknown) => {
  const { warning } = r as { warning?: string | null };
  if (warning) toast.warning(warning, { duration: 15000 });
};

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

export interface SupplierOption {
  id: number;
  name: string;
  termsDays: number;
  /** For a purchase order's paper. */
  address?: string;
  trn?: string;
  phone?: string;
}
export interface OrderOption {
  id: number;
  number: string;
  companyName: string;
}

/** "o12" for a customer order, "i34" for a direct invoice with no order, "p56" for a project (its deal id). */
export const saleOf = (value: string) => ({ orderId: value.startsWith("o") ? Number(value.slice(1)) : null, invoiceId: value.startsWith("i") ? Number(value.slice(1)) : null, projectDealId: value.startsWith("p") ? Number(value.slice(1)) : null });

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

export function CategorySelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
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

export function SaleSelect({ id, value, onChange, orders, invoices, projects = [] }: { id: string; value: string; onChange: (v: string) => void; orders: OrderOption[]; invoices: OrderOption[]; projects?: OrderOption[] }) {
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
/** `canAdd`: false for people without Accounts, who cannot make a supplier here. */
export function SupplierSelect({ id, value, onChange, suppliers, allowNone, canAdd = true }: { id: string; value: string; onChange: (v: string, s?: SupplierOption) => void; suppliers: SupplierOption[]; allowNone?: string; canAdd?: boolean }) {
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
      {canAdd && <NewSupplierDialog
        onAdded={(s) => {
          setList([...list, s].sort((a, b) => a.name.localeCompare(b.name)));
          onChange(String(s.id), s);
        }}
        trigger={
          <Button type="button" variant="outline" size="icon" title="Add a supplier that is not in the list" aria-label="Add a supplier">
            <Plus />
          </Button>
        }
      />}
    </div>
  );
}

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

export function VoidSupplierPaymentButton({ paymentId, number, reason }: { paymentId: number; number: string; /** From a request to void it. */ reason?: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Void payment ${number}`}
      title="Void this payment (entered by mistake)"
      pending={pending}
      onClick={() => {
        const why = prompt(`Void ${number}? It stays on record, crossed out. Why?`, reason);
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
        <DialogDescription>Books its cost to another project, order or invoice. Amounts and payments stay as they are. Items moved to a project leave general stock.</DialogDescription>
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
        <Button pending={pending} disabled={sale === current || reason.trim().length < 3} onClick={() => run(() => moveBillSale(billId, { ...saleOf(sale), reason }), `${number} moved`, (r) => (warn(r), onDone()))}>
          <FolderInput /> Move
        </Button>
      </DialogFooter>
    </>
  );
}

export function VoidBillButton({ billId, number, expense, reason }: { billId: number; number: string; expense: boolean; /** From a request to void it. */ reason?: string }) {
  const [pending, run] = useRun();
  return (
    <Button
      variant="outline"
      size="sm"
      title={expense ? "Void this expense and its payment (entered by mistake)" : "Void this bill (entered by mistake). Void its payments first."}
      pending={pending}
      onClick={() => {
        const why = prompt(`Void ${number}? It stays on record, crossed out, and leaves every total. Why?`, reason);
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
