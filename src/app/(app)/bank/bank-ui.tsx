"use client";

import { SearchSelect } from "@/components/search-select";
import { DateField } from "@/components/date-field";
import { ArrowLeftRight, Ban, Check, Landmark, RotateCcw, Undo2 } from "lucide-react";
import { useState, type ReactElement } from "react";
import { createExpense } from "@/app/(app)/bills/actions";
import type { BankOption } from "@/components/account-picker";
import { useBook, useMoney, useVat } from "@/components/app/company-context";
import { useSave } from "@/components/app/use-save";
import { TaxCodeSelect } from "@/components/documents/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { MOVE_LABELS, OWNER_ACCOUNTS, OWNER_LABELS, type MoveKind, type OwnerAccount } from "@/lib/bank-moves";
import { dubaiToday } from "@/lib/dates";
import { accountFits, paymentMethodOf } from "@/lib/ledger/settings-rules";
import { roundMoney } from "@/lib/money";
import { billTax } from "@/lib/purchases";
import { longDay } from "@/lib/quotation";
import { chargedRate, NO_VAT, purchaseCodes, taxCodeOptions } from "@/lib/tax/doc-tax";
import { cancelBankMove, clearCheque, createBankMove, returnCheque, unclearCheque } from "./actions";

type What = MoveKind | "charge";

/** An entry started from a line of a bank statement: what it is and what the bank says about it. */
export interface MoveStart {
  what: What;
  on: string;
  /** As on the statement: a charge has its VAT in it. */
  amount: number;
  in: boolean;
  reference: string;
}

const ABOUT: Record<What, string> = {
  transfer: "From one of your accounts to another, or cash taken from or put in the bank. Nothing is earned or spent.",
  owner_in: "The owner's own money in the company. It is not income.",
  owner_out: "Money the owner takes for themselves. It is not an expense.",
  charge: "A fee the bank took. Saved as an expense, with its VAT.",
  interest: "Interest the bank paid you. It counts as other income.",
};

const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

/** One of our accounts, with no "pick one" when there is only one it can be. */
function AccountSelect({ id, label, accounts, value, onChange }: { id: string; label: string; accounts: BankOption[]; value: number | null; onChange: (id: number) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <SearchSelect id={id} className="w-full" value={String(value ?? "")} onChange={(e) => onChange(Number(e.target.value))}>
        {value == null && <NativeSelectOption value="">Pick an account</NativeSelectOption>}
        {accounts.map((a) => (
          <NativeSelectOption key={a.id} value={String(a.id)}>
            {a.name}
          </NativeSelectOption>
        ))}
      </SearchSelect>
    </div>
  );
}

/**
 * Money that moved without an invoice or a bill: a transfer, owner money, a bank charge or interest. A charge is saved as
 * an expense (category Bank charges), so its VAT and its place in the reports are the same as any other cost.
 */
export function NewMoveDialog({ accounts, here, charges, defaultOpen = false, start, onClose, onMade }: { accounts: BankOption[]; /** The account whose page this is. */ here?: number; /** May this person enter expenses? */ charges: boolean; defaultOpen?: boolean; /** Opened from a bank line: filled in, with no button of its own. */ start?: MoveStart; onClose?: () => void; onMade?: (made: { sourceType: "bank_move" | "expense"; id: number }) => void }) {
  const { money } = useMoney();
  const book = useBook();
  const banks = accounts.filter((a) => paymentMethodOf(a.kind) === "bank");
  const first = here ?? (banks.find((a) => a.isDefault) ?? banks[0] ?? accounts[0])?.id ?? null;
  const other = (accounts.find((a) => a.id !== first && a.isDefault) ?? accounts.find((a) => a.id !== first))?.id ?? null;
  const blank = { what: (accounts.length > 1 ? "transfer" : "owner_in") as What, on: dubaiToday(), amount: "", from: first, to: other, account: first, owner: "owner_current" as OwnerAccount, tax: "SR", reference: "", notes: "" };
  const first0 = start ? { ...blank, what: start.what, on: start.on, amount: String(start.amount), reference: start.reference, ...(start.in && start.what === "transfer" ? { from: other, to: first } : {}) } : blank;
  const [open, setOpen] = useState(defaultOpen || !!start);
  const [f, setF] = useState(first0);
  const [pending, save] = useSave();
  const set = (x: Partial<typeof blank>) => setF({ ...f, ...x });
  const vat = useVat(f.on);
  // the bank takes its fee and the VAT in one sum: what was the fee itself
  const inclusive = !!start && f.what === "charge" && vat;
  const amount = inclusive ? roundMoney(num(f.amount) / (1 + chargedRate(f.tax, book) / 100), book.decimals) : num(f.amount);
  const t = billTax([{ qty: 1, unitCost: amount, taxCode: vat ? f.tax : NO_VAT }], book);
  const transfer = f.what === "transfer";
  const ready = amount > 0 && !!f.on && (transfer ? !!f.from && !!f.to && f.from !== f.to : !!f.account);
  const kinds: What[] = ["transfer", "owner_in", "owner_out", ...(charges ? (["charge"] as const) : []), "interest"];
  const label = (k: What) => (k === "charge" ? "Bank charge" : MOVE_LABELS[k]);

  const go = () => {
    const account = accounts.find((a) => a.id === f.account);
    const run = () =>
      f.what === "charge"
        ? createExpense({
            paidOn: f.on,
            category: "bank",
            paidTo: account?.name ?? "Bank",
            description: f.notes.trim().length > 1 ? f.notes : "Bank charge",
            amount,
            taxCode: f.tax,
            method: account && paymentMethodOf(account.kind) === "cash" ? "cash" : "bank",
            reference: f.reference || "Bank charge",
            bankAccountId: f.account,
          })
        : createBankMove({
            kind: f.what,
            movedOn: f.on,
            amount,
            fromAccountId: transfer ? f.from : f.what === "owner_out" ? f.account : null,
            toAccountId: transfer ? f.to : f.what === "owner_out" ? null : f.account,
            ownerAccount: f.owner,
            reference: f.reference,
            notes: f.notes,
          });
    save(run, onMade ? undefined : (r) => `${r.number} saved`, {
      after: (r) => {
        setOpen(false);
        onClose?.();
        onMade?.({ sourceType: f.what === "charge" ? "expense" : "bank_move", id: r.id });
      },
    });
  };

  const trigger: ReactElement = (
    <DialogTrigger
      render={
        <Button size="sm">
          <ArrowLeftRight /> Transfer or other entry
        </Button>
      }
    />
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setF(first0);
        setOpen(o);
        if (!o) onClose?.();
      }}
    >
      {!start && trigger}
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Money moved</DialogTitle>
          <DialogDescription>{ABOUT[f.what]}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="bm-what">What happened</Label>
          <NativeSelect id="bm-what" className="w-full" value={f.what} onChange={(e) => set({ what: e.target.value as What, owner: "owner_current" })}>
            {kinds.map((k) => (
              <NativeSelectOption key={k} value={k}>
                {label(k)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {transfer ? (
          <div className="grid grid-cols-2 gap-3">
            <AccountSelect id="bm-from" label="From" accounts={accounts} value={f.from} onChange={(from) => set({ from })} />
            <AccountSelect id="bm-to" label="To" accounts={accounts} value={f.to} onChange={(to) => set({ to })} />
          </div>
        ) : (
          <AccountSelect id="bm-acc" label={f.what === "owner_in" || f.what === "interest" ? "Into" : "Out of"} accounts={accounts} value={f.account} onChange={(account) => set({ account })} />
        )}
        {transfer && f.from === f.to && <p className="text-xs text-danger-fg">Pick two different accounts.</p>}
        {(f.what === "owner_in" || f.what === "owner_out") && (
          <div className="grid gap-1.5">
            <Label htmlFor="bm-owner">In the books under</Label>
            <NativeSelect id="bm-owner" className="w-full" value={f.owner} onChange={(e) => set({ owner: e.target.value as OwnerAccount })}>
              {OWNER_ACCOUNTS.filter((k) => f.what === "owner_in" || k !== "share_capital").map((k) => (
                <NativeSelectOption key={k} value={k}>
                  {OWNER_LABELS[k]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="bm-amount">{inclusive ? "Amount with its VAT" : f.what === "charge" && vat ? "Amount before VAT" : "Amount"}</Label>
            <Input id="bm-amount" inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bm-date">Date</Label>
            <DateField id="bm-date" max={dubaiToday()} value={f.on} onChange={(e) => set({ on: e.target.value })} />
          </div>
        </div>
        {f.what === "charge" && vat && (
          <div className="grid grid-cols-2 items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bm-vat">VAT</Label>
              <TaxCodeSelect id="bm-vat" value={f.tax} onChange={(tax) => set({ tax })} options={taxCodeOptions(purchaseCodes(book), book)} />
            </div>
            <p className="pb-1.5 text-end text-sm tabular-nums">
              <span className="text-xs text-muted-foreground">Leaves the bank</span> {money(t.total)}
            </p>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="bm-ref">Bank reference</Label>
          <Input id="bm-ref" value={f.reference} onChange={(e) => set({ reference: e.target.value })} placeholder="optional" maxLength={120} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="bm-notes">Note</Label>
          <Input id="bm-notes" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="optional" maxLength={300} />
        </div>
        <DialogFooter>
          <Button pending={pending} disabled={!ready} onClick={go}>
            <Check /> Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CancelMove({ id, number }: { id: number; number: string }) {
  const [pending, save] = useSave();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Cancel ${number}`}
      title="Cancel this entry (made by mistake)"
      pending={pending}
      onClick={() => {
        const why = prompt(`Cancel ${number}? It stays on the list, and its effect is undone. Why?`);
        if (why) save(() => cancelBankMove(id, why), `${number} cancelled`);
      }}
    >
      <Ban />
    </Button>
  );
}

/* ---------- cheques ---------- */

export interface ChequeAction {
  id: number;
  direction: "in" | "out";
  number: string;
  who: string;
  amount: number;
  dueOn: string;
  clearedOn: string | null;
  /** Our account, for a cheque we gave. */
  account: string | null;
}

/** Deposit a customer's cheque, or say the bank has paid ours. */
export function ClearCheque({ cheque, accounts }: { cheque: ChequeAction; accounts: BankOption[] }) {
  const { money } = useMoney();
  const deposit = cheque.direction === "in";
  const options = accounts.filter((a) => accountFits(a.kind, "cheque"));
  const blank = { on: dubaiToday(), account: (options.find((a) => a.isDefault) ?? options[0])?.id ?? null };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [pending, save] = useSave();
  const early = cheque.dueOn > dubaiToday();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setF(blank);
        setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="xs" disabled={early} title={early ? `The cheque is dated ${longDay(cheque.dueOn)}` : undefined}>
            <Landmark /> {deposit ? "Deposit" : "Paid by bank"}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{deposit ? `Deposit cheque ${cheque.number}` : `Cheque ${cheque.number} paid`}</DialogTitle>
          <DialogDescription>
            {money(cheque.amount)} {deposit ? "from" : "to"} {cheque.who}. {deposit ? "From that day the money is in your bank." : `From that day the money is out of ${cheque.account ?? "your bank"}.`}
          </DialogDescription>
        </DialogHeader>
        {deposit && <AccountSelect id="cc-acc" label="Into" accounts={options} value={f.account} onChange={(account) => setF({ ...f, account })} />}
        <div className="grid gap-1.5">
          <Label htmlFor="cc-date">{deposit ? "Date deposited" : "Date on the bank statement"}</Label>
          <DateField id="cc-date" min={cheque.dueOn} max={dubaiToday()} value={f.on} onChange={(e) => setF({ ...f, on: e.target.value })} />
        </div>
        <DialogFooter>
          <Button pending={pending} disabled={!f.on || (deposit && !f.account)} onClick={() => save(() => clearCheque(cheque.id, { on: f.on, bankAccountId: f.account }), `Cheque ${cheque.number} ${deposit ? "deposited" : "paid"}`, { after: () => setOpen(false) })}>
            <Check /> {deposit ? "Deposited" : "Paid by the bank"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The bank sent it back: the invoice or bill is owed again. */
export function ReturnCheque({ cheque }: { cheque: ChequeAction }) {
  const { money } = useMoney();
  const blank = { on: dubaiToday(), reason: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [pending, save] = useSave();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setF(blank);
        setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="xs">
            <RotateCcw /> Returned
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cheque {cheque.number} returned</DialogTitle>
          <DialogDescription>
            {money(cheque.amount)} {cheque.direction === "in" ? `from ${cheque.who}. The money leaves your bank again, and what the cheque paid is owed to you again.` : `to ${cheque.who}. The money is back in your bank, and you owe them again.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="rc-date">Date it came back</Label>
          <DateField id="rc-date" min={cheque.clearedOn ?? cheque.dueOn} max={dubaiToday()} value={f.on} onChange={(e) => setF({ ...f, on: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="rc-why">Why</Label>
          <Input id="rc-why" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. not enough money in the account" maxLength={300} />
        </div>
        <p className="text-xs text-muted-foreground">If the bank charged you for it, enter that apart: Bank and cash › Transfer or other entry › Bank charge.</p>
        <DialogFooter>
          <Button variant="destructive" pending={pending} disabled={!f.on || f.reason.trim().length < 3} onClick={() => save(() => returnCheque(cheque.id, f), (r) => `Cheque ${r.number} returned: ${r.payment} no longer counts`, { after: () => setOpen(false) })}>
            <RotateCcw /> Mark as returned
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Marked as deposited or paid by mistake. */
export function UnclearCheque({ id, number }: { id: number; number: string }) {
  const [pending, save] = useSave();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Take back cheque ${number}`}
      title="Marked by mistake: take it back"
      pending={pending}
      onClick={() => {
        if (confirm(`Take back cheque ${number}? It waits again as if it had not been to the bank. Use Returned when the bank sent it back.`)) save(() => unclearCheque(id), `Cheque ${number} taken back`);
      }}
    >
      <Undo2 />
    </Button>
  );
}
