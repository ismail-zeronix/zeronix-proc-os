"use client";

import { DateField } from "@/components/date-field";
import { Lock, LockOpen, Pencil, Plus } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveAccountMap, saveBankAccount, setLockDate } from "@/app/(app)/settings/book-actions";
import { Block } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { useSave } from "@/components/app/use-save";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { dubaiToday } from "@/lib/dates";
import type { BankAccountInput } from "@/lib/ledger/bank-accounts";
import { BANK_KIND_LABELS, type BankKind } from "@/lib/ledger/settings-rules";
import { longDay } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";
import { useMoney } from "@/components/app/company-context";

/* ---------- closed periods ---------- */

/** Closes the books up to a day. Moving it back opens finished work again, so that asks why. */
export function LockDatePart({ title, hint, lockDate }: { title: string; hint?: string; lockDate: string | null }) {
  const [day, setDay] = useState(lockDate ?? "");
  const [why, setWhy] = useState("");
  const [pending, save] = useSave();
  const changed = (day || null) !== lockDate;
  const back = !!lockDate && (!day || day < lockDate);
  return (
    <Block title={title} hint={hint}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex flex-1 items-center gap-1.5 text-sm">
          {lockDate ? <Lock className="size-4 text-warning-fg" /> : <LockOpen className="size-4 text-muted-foreground" />}
          {lockDate ? `Closed up to ${longDay(lockDate)}` : "Nothing is closed"}
        </p>
        <div className="flex items-center gap-2">
          <Label htmlFor="ld" className="text-xs text-muted-foreground">
            Close up to
          </Label>
          <DateField id="ld" max={dubaiToday()} value={day} onChange={(e) => setDay(e.target.value)} className="w-38" />
        </div>
      </div>
      {changed && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input aria-label="Why" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} className="min-w-48 flex-1" placeholder={back ? "Why open it again? (needed)" : "Note, for example: VAT return filed"} />
          <Button variant="ghost" onClick={() => setDay(lockDate ?? "")}>
            Cancel
          </Button>
          <Button pending={pending} disabled={back && why.trim().length < 3} onClick={() => save(() => setLockDate(day || null, why), day ? `Closed up to ${longDay(day)}` : "Open again", { after: () => setWhy("") })}>
            {back ? "Open again" : "Close the period"}
          </Button>
        </div>
      )}
    </Block>
  );
}

/* ---------- bank and cash ---------- */

export interface BankRow {
  id: number;
  name: string;
  kind: BankKind;
  bankName: string;
  accountNumber: string;
  iban: string;
  swift: string;
  holderName: string;
  isDefault: boolean;
  isActive: boolean;
  accountCode: string;
  balance: number;
}

/** Where money is kept. A row opens its details beside the page. */
export function BanksPart({ title, hint, rows }: { title: string; hint?: string; rows: BankRow[] }) {
  const { money } = useMoney();
  const [open, setOpen] = useState<BankRow | "new" | null>(null);
  return (
    <Block
      title={title}
      hint={hint}
      flush
      action={
        <Button size="sm" variant="outline" onClick={() => setOpen("new")}>
          <Plus /> Add
        </Button>
      }
    >
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => setOpen(r)} className={`flex w-full items-center gap-3 px-3 py-1.5 text-start text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted ${r.isActive ? "" : "opacity-60"}`}>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5 font-medium text-heading">
                  {r.name}
                  {r.isDefault && <Badge variant="secondary">Usual one</Badge>}
                  {!r.isActive && <Badge variant="outline">Off</Badge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{[BANK_KIND_LABELS[r.kind], r.bankName, r.iban || r.accountNumber].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="tabular-nums">{money(r.balance)}</span>
              <Pencil className="size-3.5 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {open && <BankPanel key={open === "new" ? "new" : open.id} row={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
    </Block>
  );
}

const BLANK: BankAccountInput = { name: "", kind: "bank", bankName: "", accountNumber: "", iban: "", swift: "", holderName: "", isDefault: false, isActive: true };

function BankPanel({ row, onClose }: { row?: BankRow; onClose: () => void }) {
  const [f, setF] = useState<BankAccountInput>(row ? { name: row.name, kind: row.kind, bankName: row.bankName, accountNumber: row.accountNumber, iban: row.iban, swift: row.swift, holderName: row.holderName, isDefault: row.isDefault, isActive: row.isActive } : BLANK);
  const [pending, save] = useSave();
  const atBank = f.kind === "bank" || f.kind === "card";
  const text = (k: "name" | "bankName" | "accountNumber" | "iban" | "swift" | "holderName", label: string, max: number, hint?: string) => (
    <div className="grid gap-1">
      <Label htmlFor={`ba-${k}`}>{label}</Label>
      <Input id={`ba-${k}`} value={f[k] ?? ""} maxLength={max} placeholder={hint} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <SidePanel
      open
      onClose={onClose}
      title={row ? row.name : "New bank or cash account"}
      hint={row ? `Account ${row.accountCode} in the books` : "It gets its own account in the books."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button pending={pending} disabled={f.name.trim().length < 2} onClick={() => save(() => saveBankAccount(row?.id ?? null, f), `${f.name.trim()} saved`, { after: onClose })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        {text("name", "Name", 120, "Main bank current account")}
        <div className="grid gap-1">
          <Label htmlFor="ba-kind">Kind</Label>
          <NativeSelect id="ba-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as BankKind })} className="w-full">
            {(Object.keys(BANK_KIND_LABELS) as BankKind[]).map((k) => (
              <NativeSelectOption key={k} value={k}>
                {BANK_KIND_LABELS[k]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {atBank && (
          <>
            {text("bankName", "Bank", 120)}
            {text("holderName", "In the name of", 120, "Your company")}
            {text("iban", "IBAN", 40)}
            <div className="grid grid-cols-2 gap-3">
              {text("accountNumber", "Account number", 60)}
              {text("swift", "SWIFT / BIC", 20)}
            </div>
          </>
        )}
        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2 text-sm">
          <span>
            <span className="block font-medium text-heading">The usual one for {atBank ? "bank transfers" : "cash"}</span>
            <span className="text-xs text-muted-foreground">{atBank ? "Chosen first on payments, and printed on invoices" : "Chosen first on payments"}</span>
          </span>
          <Switch checked={!!f.isDefault} onCheckedChange={(v) => setF({ ...f, isDefault: v })} />
        </label>
        {row && (
          <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2 text-sm">
            <span>
              <span className="block font-medium text-heading">In use</span>
              <span className="text-xs text-muted-foreground">Only an account with no money in it can be switched off</span>
            </span>
            <Switch checked={!!f.isActive} onCheckedChange={(v) => setF({ ...f, isActive: v })} />
          </label>
        )}
      </div>
    </SidePanel>
  );
}

/* ---------- posting accounts ---------- */

export interface MapRow {
  key: string;
  label: string;
  group: string;
  type: "income" | "expense";
  accountId: number | null;
  usualId: number | null;
}

/** Which account each kind of sale and expense goes to. Saved when chosen, with Undo. */
export function PostingPart({ title, hint, rows, accounts }: { title: string; hint?: string; rows: MapRow[]; accounts: { id: number; code: string; name: string; type: string; isGroup: boolean }[] }) {
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.accountId ?? r.usualId])) as Record<string, number | null>;
  const [map, showNow] = useOptimistic(saved);
  const [, start] = useTransition();
  const send = (next: Record<string, number | null>, said: string, undo?: Record<string, number | null>) =>
    start(async () => {
      showNow(next);
      try {
        await saveAccountMap(next);
        toast.success(said, undo ? { action: { label: "Undo", onClick: () => send(undo, "Put back") } } : undefined);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <Block title={title} hint={hint} flush>
      <div className="divide-y">
        {[...new Set(rows.map((r) => r.group))].map((g) => (
          <div key={g} className="px-3 py-1.5">
            <h3 className="py-1 text-xs font-medium text-muted-foreground">{g}</h3>
            {rows
              .filter((r) => r.group === g)
              .map((r) => (
                <div key={r.key} className="grid items-center gap-x-3 gap-y-1 py-0.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
                  <Label htmlFor={`m-${r.key}`} className="text-sm font-normal">
                    {r.label}
                  </Label>
                  <NativeSelect id={`m-${r.key}`} size="sm" className="w-full" value={String(map[r.key] ?? "")} onChange={(e) => send({ ...map, [r.key]: Number(e.target.value) || null }, `${r.label}: saved`, map)}>
                    {accounts
                      .filter((a) => a.type === r.type && !a.isGroup)
                      .map((a) => (
                        <NativeSelectOption key={a.id} value={String(a.id)}>
                          {a.code} {a.name}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                </div>
              ))}
          </div>
        ))}
      </div>
    </Block>
  );
}
