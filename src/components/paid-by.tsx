"use client";

import { DateField } from "@/components/date-field";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dubaiToday } from "@/lib/dates";
import type { FromBank } from "@/lib/from-bank";
import { ALL_METHODS, methodLabel, type PaymentMethod } from "@/lib/invoicing";

/** Cash, bank transfer, card or cheque, as one small switch. */
export function MethodPicker<M extends PaymentMethod>({ methods, value, onChange }: { methods: readonly M[]; value: M; onChange: (m: M) => void }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">Paid by</span>
      <div className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="Paid by">
        {methods.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={value === m} onClick={() => onChange(m)} className={`h-7 shrink-0 rounded-md px-3 text-xs font-medium ${value === m ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
            {methodLabel(m)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The words of a payment: only a transfer has to have its reference, so it can be found on the statement. */
export function ReferenceField({ id, method, value, onChange }: { id: string; method: PaymentMethod; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{method === "bank" ? "Bank reference (required)" : "Reference"}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={method === "bank" ? "transfer / FT number" : method === "card" ? "slip or approval number, optional" : "optional"} maxLength={120} />
    </div>
  );
}

export interface PaidByValue {
  method: PaymentMethod;
  bankAccountId: number | null;
  reference: string;
  chequeNumber: string;
  chequeBank: string;
  chequeDate: string;
}

export const paidByStart = (): PaidByValue => ({ method: "bank", bankAccountId: null, reference: "", chequeNumber: "", chequeBank: "", chequeDate: dubaiToday() });
/** Filled in from a line of a bank statement. */
export const paidByFrom = (b: FromBank, accounts: BankOption[]): PaidByValue => ({ ...paidByStart(), method: accounts.find((a) => a.id === b.account)?.kind === "card" ? "card" : "bank", bankAccountId: b.account, reference: b.reference || "Bank statement" });

/** Nothing the server would send back is missing. */
export const paidByReady = (v: PaidByValue) => (v.method === "cheque" ? !!v.chequeNumber.trim() && !!v.chequeDate : v.method !== "bank" || !!v.reference.trim());

export const paidBySent = (v: PaidByValue, accounts: BankOption[]) => ({
  method: v.method,
  reference: v.method === "cheque" ? "" : v.reference,
  bankAccountId: pickedAccount(accounts, v.method, v.bankAccountId),
  cheque: v.method === "cheque" ? { number: v.chequeNumber, bank: v.chequeBank, dueOn: v.chequeDate } : null,
});

/** How a payment was made, with what each way needs: the account and the reference, or what is written on the cheque. */
export function PaidBy({ id, direction, accounts, value, onChange }: { id: string; /** in: from a customer. out: to a supplier. */ direction: "in" | "out"; accounts: BankOption[]; value: PaidByValue; onChange: (v: PaidByValue) => void }) {
  const set = (x: Partial<PaidByValue>) => onChange({ ...value, ...x });
  const cheque = value.method === "cheque";
  return (
    <>
      <MethodPicker methods={ALL_METHODS} value={value.method} onChange={(method) => set({ method })} />
      {(!cheque || direction === "out") && <AccountPicker id={`${id}-acc`} accounts={accounts} method={value.method} value={value.bankAccountId} onChange={(bankAccountId) => set({ bankAccountId })} />}
      {cheque ? (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-chq`}>Cheque number</Label>
              <Input id={`${id}-chq`} inputMode="numeric" value={value.chequeNumber} onChange={(e) => set({ chequeNumber: e.target.value })} maxLength={30} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-chq-date`}>Date on the cheque</Label>
              <DateField id={`${id}-chq-date`} value={value.chequeDate} onChange={(e) => set({ chequeDate: e.target.value })} />
            </div>
          </div>
          {direction === "in" && (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-chq-bank`}>Bank on the cheque</Label>
              <Input id={`${id}-chq-bank`} value={value.chequeBank} onChange={(e) => set({ chequeBank: e.target.value })} placeholder="optional" maxLength={80} />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {direction === "in" ? "The invoice counts as paid now. The money shows in your bank once you deposit the cheque (Accounting › Cheques)." : "The bill counts as paid now. The money leaves your bank once the cheque is paid (Accounting › Cheques)."}
          </p>
        </div>
      ) : (
        <ReferenceField id={`${id}-ref`} method={value.method} value={value.reference} onChange={(reference) => set({ reference })} />
      )}
    </>
  );
}
