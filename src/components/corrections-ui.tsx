"use client";

import { DateField } from "@/components/date-field";
import { Pencil, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { editSupplierPayment } from "@/app/(app)/bills/correct-actions";
import { editReceipt } from "@/app/(app)/invoices/correct-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { useMoney } from "@/components/app/company-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dubaiToday } from "@/lib/dates";
import { MethodPicker, ReferenceField } from "@/components/paid-by";
import { SPOT_METHODS, spotMethod } from "@/lib/invoicing";
import { longDay } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";

/** Why a saved document is changed: asked every time, and kept with the version it replaces. */
export function ReasonField({ value, onChange, className = "w-full sm:w-64" }: { value: string; onChange: (v: string) => void; className?: string }) {
  return <Input aria-label="Why is it changed" className={className} value={value} onChange={(e) => onChange(e.target.value)} maxLength={300} placeholder="Why is it changed? (required)" />;
}

export function LockedNotice({ until, party }: { until: string; party: "customer" | "supplier" }) {
  return (
    <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-fg">
      The books are locked up to {longDay(until)}, so the {party}, date, items and amounts stay as they are. Only details that are not in the books can change, like the {party === "customer" ? "address or their PO number" : "supplier's invoice number or the note"}. For anything else, use a {party === "customer" ? "credit" : "debit"} note.
    </p>
  );
}

export interface PaymentEdit {
  id: number;
  number: string;
  version: number;
  paidOn: string;
  amount: number;
  method: string;
  reference: string;
  notes: string;
  bankAccountId: number | null;
}

/** Corrects a payment, received or made. What it pays follows the amount (lib/corrections.ts). */
export function EditPaymentDialog({ party, payment, accounts }: { party: "customer" | "supplier"; payment: PaymentEdit; accounts: BankOption[] }) {
  const { money } = useMoney();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const saved = { paidOn: payment.paidOn, amount: String(payment.amount), method: spotMethod(payment.method), reference: payment.reference, notes: payment.notes };
  const [f, setF] = useState(saved);
  const [account, setAccount] = useState<number | null>(payment.bankAccountId);
  const [reason, setReason] = useState("");
  const amount = Number(f.amount.replace(/,/g, "").trim());
  const can = amount > 0 && !!f.paidOn && (f.method !== "bank" || !!f.reference.trim()) && reason.trim().length >= 3;
  const save = () =>
    start(async () => {
      try {
        const values = { ...f, amount, bankAccountId: pickedAccount(accounts, f.method, account) };
        const why = { reason, version: payment.version };
        await (party === "customer" ? editReceipt(payment.id, values, why) : editSupplierPayment(payment.id, values, why));
        toast.success(`${payment.number} corrected`);
        setOpen(false);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // always from what is saved now, never from what was typed last time
        if (o) {
          setF(saved);
          setAccount(payment.bankAccountId);
          setReason("");
        }
        setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label={`Correct payment ${payment.number}`} title="Correct this payment">
            <Pencil />
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Correct {payment.number}</DialogTitle>
          <DialogDescription>
            Saved as {money(payment.amount)} on {longDay(payment.paidOn)}. A new amount changes what it pays; what is over stays as an advance.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ep-amount">Amount</Label>
            <Input id="ep-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ep-date">{party === "customer" ? "Date received" : "Date paid"}</Label>
            <DateField id="ep-date" max={dubaiToday()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          </div>
        </div>
        <MethodPicker methods={SPOT_METHODS} value={f.method} onChange={(method) => setF({ ...f, method })} />
        <AccountPicker id="ep-acc" accounts={accounts} method={f.method} value={account} onChange={setAccount} />
        <ReferenceField id="ep-ref" method={f.method} value={f.reference} onChange={(reference) => setF({ ...f, reference })} />
        <div className="grid gap-1.5">
          <Label htmlFor="ep-notes">Note</Label>
          <Input id="ep-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="optional" maxLength={500} />
        </div>
        <ReasonField value={reason} onChange={setReason} className="w-full" />
        <DialogFooter>
          <Button pending={pending} disabled={!can} onClick={save}>
            <Save /> Save correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
