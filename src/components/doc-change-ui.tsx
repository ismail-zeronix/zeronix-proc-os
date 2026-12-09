"use client";

import { History, MessageSquareWarning, Pencil, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateReceipt } from "@/app/(app)/accounts/actions";
import { updateSupplierPayment } from "@/app/(app)/accounts/purchase-actions";
import { updateCreditNote, updateDebitNote } from "@/app/(app)/accounts/note-actions";
import { rejectChange, requestChange, withdrawChange } from "@/app/(app)/accounts/change-actions";
import { AccountPicker, pickedAccount, type BankOption } from "@/components/account-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dubaiToday } from "@/lib/dates";
import { DOC_LABEL, isVoidRequest, type DocType, type FieldChange } from "@/lib/doc-edit-rules";
import { PAYMENT_METHODS } from "@/lib/invoicing";
import { longDay, money } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";

/**
 * Editing saved Accounts documents in the browser: the "Request a change" dialog (anyone who may not edit), the strip
 * that shows a pending request, Reject and Withdraw, the History dialog, and the receipt edit dialog (admins).
 */

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
        after?.();
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

/** For someone who may not edit: tell an admin what is wrong. */
export function RequestChangeButton({ docType, docId, number, compact = false }: { docType: DocType; docId: number; number: string; /** An icon button, for list rows. */ compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, run] = useRun();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setNote("");
        setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          compact ? (
            <Button variant="ghost" size="icon-sm" aria-label={`Request a change to ${number}`} title="Request a change" />
          ) : (
            <Button variant="outline" size="sm" />
          )
        }
      >
        <MessageSquareWarning />
        {!compact && " Request a change"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change {number}?</DialogTitle>
          <DialogDescription>
            Only an admin can change a saved {DOC_LABEL[docType].toLowerCase()}. Say what is wrong and what it should be; the admins are told, and you hear back once it is changed or not.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="cr-note">What should change</Label>
          <Textarea id="cr-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. Line 2 unit price should be 1,250, not 1,520" />
        </div>
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={note.trim().length < 5} onClick={() => run(() => requestChange({ docType, docId, note }), "Sent to the admins", () => setOpen(false))}>
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface PendingRequest {
  id: number;
  note: string;
  byName: string | null;
  requestedAt: string;
  mine: boolean;
}

/** The yellow strip on a document with requests waiting: the admin edits (or rejects), the requester can withdraw. */
export function ChangeRequestStrip({ requests, isAdmin, number, editPath }: { requests: PendingRequest[]; isAdmin: boolean; number: string; /** Where the admin edits it; the request id is added (null: it can no longer be edited). */ editPath: string | null }) {
  if (!requests.length) return null;
  return (
    <div className="grid gap-1.5">
      {requests.map((r) => {
        // a request to void it is answered with the Void button or a Reject, not with an edit
        const href = editPath && !isVoidRequest(r.note) ? `${editPath}${editPath.includes("?") ? "&" : "?"}request=${r.id}` : null;
        return (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <MessageSquareWarning className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">Change requested</span> by {r.mine ? "you" : (r.byName ?? "a colleague")}, {longDay(r.requestedAt.slice(0, 10))}: {r.note}
            </span>
            {isAdmin && href && (
              <Button size="xs" nativeButton={false} render={<Link href={href} />}>
                <Pencil /> Edit
              </Button>
            )}
            {isAdmin && <RejectRequestButton requestId={r.id} number={number} />}
            {r.mine && <WithdrawRequestButton requestId={r.id} />}
          </div>
        );
      })}
    </div>
  );
}

export function RejectRequestButton({ requestId, number }: { requestId: number; number: string }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const [pending, run] = useRun();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setWhy("");
        setOpen(o);
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="xs" />}>
        <X /> Reject
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Leave {number} as it is?</DialogTitle>
          <DialogDescription>The person who asked sees your reason.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="cr-why">Why not</Label>
          <Input id="cr-why" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="e.g. The price is right: it was agreed on the call" />
        </div>
        <DialogFooter>
          <Button data-dialog-save variant="destructive" pending={pending} disabled={why.trim().length < 3} onClick={() => run(() => rejectChange(requestId, why), "Request rejected", () => setOpen(false))}>
            Reject request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WithdrawRequestButton({ requestId }: { requestId: number }) {
  const [pending, run] = useRun();
  return (
    <Button variant="ghost" size="xs" pending={pending} onClick={() => run(() => withdrawChange(requestId), "Request withdrawn")}>
      <Undo2 /> Withdraw
    </Button>
  );
}

export interface RevisionView {
  revision: number;
  reason: string;
  editedAt: string;
  byName: string | null;
  changes: FieldChange[];
}

/** "Edited 2×": who changed the document, when, why, and each field old → new. */
export function HistoryButton({ revisions, text = "Each edit by an admin, newest first. The ledger keeps the old entries too, reversed." }: { revisions: RevisionView[]; text?: string }) {
  if (!revisions.length) return null;
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="sm" title="What was changed after it was saved" />}>
        <History /> Edited {revisions.length}×
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>History</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        <ol className="grid gap-3">
          {revisions.map((r) => (
            <li key={r.revision} className="rounded-lg border p-2.5 text-sm">
              <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Edit {r.revision}</span>
                <span>{longDay(r.editedAt.slice(0, 10))}</span>
                <span>by {r.byName ?? "-"}</span>
              </div>
              <p className="mt-1">{r.reason}</p>
              {r.changes.length ? (
                <table className="mt-2 w-full text-xs">
                  <tbody className="divide-y">
                    {r.changes.map((c) => (
                      <tr key={c.field} className="align-top">
                        <td className="w-32 py-1 pr-2 text-muted-foreground">{c.field}</td>
                        <td className="py-1 pr-2 wrap-break-word text-red-700 line-through decoration-red-700/40 dark:text-red-400">{c.before}</td>
                        <td className="py-1 wrap-break-word text-emerald-700 dark:text-emerald-400">{c.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">Saved without a change.</p>
              )}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

export interface ReceiptForEdit {
  id: number;
  number: string;
  paidOn: string;
  amount: number;
  method: "cash" | "bank";
  bankAccountId: number | null;
  reference: string;
  notes: string;
}

/**
 * An admin corrects a saved payment: a customer receipt (updateReceipt) or a payment made to a supplier
 * (updateSupplierPayment). What it paid stays; the amount cannot go below that.
 */
export function ReceiptEditDialog({ receipt, accounts, request = null, defaultOpen = false, compact = true, party = "customer" }: { receipt: ReceiptForEdit; accounts: BankOption[]; request?: { id: number; note: string; byName: string | null } | null; defaultOpen?: boolean; compact?: boolean; party?: "customer" | "supplier" }) {
  const save = party === "supplier" ? updateSupplierPayment : updateReceipt;
  const [open, setOpen] = useState(defaultOpen);
  const blank = () => ({ paidOn: receipt.paidOn, amount: String(receipt.amount), method: receipt.method, reference: receipt.reference, notes: receipt.notes, reason: request ? `As asked by ${request.byName ?? "a colleague"}: ${request.note}`.slice(0, 300) : "" });
  const [f, setF] = useState(blank);
  const [bankAccountId, setBankAccountId] = useState<number | null>(receipt.bankAccountId);
  const [pending, run] = useRun();
  const amount = Number(f.amount);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setF(blank());
          setBankAccountId(receipt.bankAccountId);
        }
        setOpen(o);
      }}
    >
      <DialogTrigger render={compact ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${receipt.number}`} title="Edit (admin)" /> : <Button variant="outline" size="sm" />}>
        <Pencil />
        {!compact && " Edit"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {receipt.number}</DialogTitle>
          <DialogDescription>Keeps its number. The ledger entry is reversed and posted again. To change what it pays, take it off or apply it from the {party === "supplier" ? "bill" : "invoice"}.</DialogDescription>
        </DialogHeader>
        {request && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <span className="font-medium">{request.byName ?? "A colleague"} asked:</span> {request.note}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="re-amount">Amount (AED)</Label>
            <Input id="re-amount" type="number" min={0.01} step={0.01} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="re-date">{party === "supplier" ? "Date paid" : "Date received"}</Label>
            <Input id="re-date" type="date" max={dubaiToday()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Paid by</span>
          <div className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5" role="radiogroup" aria-label="Paid by">
            {PAYMENT_METHODS.map((m) => (
              <button key={m.key} type="button" role="radio" aria-checked={f.method === m.key} onClick={() => setF({ ...f, method: m.key })} className={`h-7 rounded-md px-3 text-xs font-medium ${f.method === m.key ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <AccountPicker id="re-acc" accounts={accounts} method={f.method} value={bankAccountId} onChange={setBankAccountId} />
        <div className="grid gap-1.5">
          <Label htmlFor="re-ref">{f.method === "bank" ? "Bank reference (required)" : "Reference"}</Label>
          <Input id="re-ref" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} maxLength={120} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="re-notes">Note</Label>
          <Input id="re-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={500} placeholder="optional" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="re-why">Why is it changed?</Label>
          <Input id="re-why" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={300} placeholder="e.g. Wrong amount typed" />
        </div>
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-muted-foreground">Was {money(receipt.amount)} on {longDay(receipt.paidOn)}</span>
          <Button
            data-dialog-save
            pending={pending}
            disabled={!(amount > 0) || f.reason.trim().length < 3 || (f.method === "bank" && !f.reference.trim())}
            onClick={() => run(() => save(receipt.id, { paidOn: f.paidOn, amount, method: f.method, reference: f.reference, notes: f.notes, bankAccountId: pickedAccount(accounts, f.method, bankAccountId), reason: f.reason, requestId: request?.id ?? null }), `${receipt.number} changed`, () => setOpen(false))}
          >
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface NoteForEdit {
  id: number;
  number: string;
  issueDate: string;
  eventDate: string | null;
  reason: string;
  supplierRef: string;
  total: number;
  lines: { lineId: number; description: string; qty: number; unitPrice: number; taxCode: string }[];
}

/**
 * An admin corrects a credit note (updateCreditNote) or a debit note (updateDebitNote): its date, reason and how much
 * each of its lines gives back. VAT is worked out again on save.
 */
export function NoteEditDialog({ party, note, request = null, defaultOpen = false }: { party: "customer" | "supplier"; note: NoteForEdit; request?: { id: number; note: string; byName: string | null } | null; defaultOpen?: boolean }) {
  const supplier = party === "supplier";
  const save = supplier ? updateDebitNote : updateCreditNote;
  const [open, setOpen] = useState(defaultOpen);
  const blank = () => ({
    issueDate: note.issueDate,
    eventDate: note.eventDate ?? note.issueDate,
    noteReason: note.reason,
    supplierRef: note.supplierRef,
    lines: note.lines.map((l) => ({ ...l, qty: String(l.qty), price: String(l.unitPrice) })),
    reason: request ? `As asked by ${request.byName ?? "a colleague"}: ${request.note}`.slice(0, 300) : "",
  });
  const [f, setF] = useState(blank);
  const [pending, run] = useRun();
  const net = f.lines.reduce((n, l) => n + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const setLine = (i: number, patch: { qty?: string; price?: string }) => setF({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const can = net > 0 && f.noteReason.trim().length >= 3 && f.reason.trim().length >= 3;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setF(blank());
        setOpen(o);
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Edit ${note.number}`} title="Edit (admin)" />}>
        <Pencil />
      </DialogTrigger>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {note.number}</DialogTitle>
          <DialogDescription>Keeps its number. VAT is worked out again and the ledger entry is reversed and posted again. Lines cannot be added: issue another note for that.</DialogDescription>
        </DialogHeader>
        {request && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <span className="font-medium">{request.byName ?? "A colleague"} asked:</span> {request.note}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ne-date">Date</Label>
            <Input id="ne-date" type="date" max={dubaiToday()} value={f.issueDate} onChange={(e) => setF({ ...f, issueDate: e.target.value })} />
          </div>
          {supplier ? (
            <div className="grid gap-1.5">
              <Label htmlFor="ne-ref">Their reference</Label>
              <Input id="ne-ref" value={f.supplierRef} onChange={(e) => setF({ ...f, supplierRef: e.target.value })} maxLength={60} />
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="ne-event">Returned / agreed on</Label>
              <Input id="ne-event" type="date" max={f.issueDate} value={f.eventDate} onChange={(e) => setF({ ...f, eventDate: e.target.value })} />
            </div>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ne-reason">Reason on the note</Label>
          <Input id="ne-reason" value={f.noteReason} onChange={(e) => setF({ ...f, noteReason: e.target.value })} maxLength={300} />
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-2 py-1.5 text-left font-medium">Line</th>
                <th className="w-20 px-2 py-1.5 text-right font-medium">Qty</th>
                <th className="w-28 px-2 py-1.5 text-right font-medium">{supplier ? "Unit cost" : "Unit price"}</th>
              </tr>
            </thead>
            <tbody>
              {f.lines.map((l, i) => (
                <tr key={l.lineId} className="border-b last:border-0">
                  <td className="px-2 py-1 text-xs">{l.description}</td>
                  <td className="px-2 py-1">
                    <Input className="h-8 text-right tabular-nums" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} aria-label={`${l.description} quantity`} />
                  </td>
                  <td className="px-2 py-1">
                    <Input className="h-8 text-right tabular-nums" inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} aria-label={`${l.description} price`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ne-why">Why is it changed?</Label>
          <Input id="ne-why" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={300} placeholder="e.g. Wrong quantity" />
        </div>
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-muted-foreground">
            Was {money(note.total)} with VAT · now {money(Math.round(net * 100) / 100)} before VAT
          </span>
          <Button
            data-dialog-save
            pending={pending}
            disabled={!can}
            onClick={() =>
              run(
                () =>
                  save(note.id, {
                    issueDate: f.issueDate,
                    eventDate: supplier ? undefined : f.eventDate,
                    noteReason: f.noteReason,
                    supplierRef: supplier ? f.supplierRef : undefined,
                    lines: f.lines.map((l) => ({ itemId: l.lineId, qty: Number(l.qty) || 0, unitPrice: Number(l.price) || 0 })),
                    reason: f.reason,
                    requestId: request?.id ?? null,
                  }),
                `${note.number} changed`,
                () => setOpen(false),
              )
            }
          >
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
