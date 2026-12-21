"use client";

import { DateField } from "@/components/date-field";
import { useState } from "react";
import { Block } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ROLES, type RoleKey } from "@/modules/roles";
import { cancelDeletionAction, deleteTenantAction, enterAction, inviteAction, recordPaymentAction, scheduleDeletionAction, setBillingAction, setStatusAction } from "../../actions";
import { InviteLink } from "../../invite-link";
import { useRun } from "../../use-run";

/** Look inside the company: read only by default; changes need a reason the owner will see. */
export function SupportBox({ orgId, active }: { orgId: number; active: boolean }) {
  const [reason, setReason] = useState("");
  const [pending, go] = useRun();
  return (
    <Block title="Support visit" hint="Opens the company in this browser as its owner, for one hour, with a red strip on top. The owner sees every visit.">
      <div className="grid gap-2">
        <Textarea placeholder="Why (needed for changes, kept): for example ticket 12, a wrong VAT setting" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={!active} pending={pending} onClick={() => go(() => enterAction(orgId, true, reason))}>
            Look, read only
          </Button>
          <Button variant="destructive" disabled={!active || reason.trim().length < 5} pending={pending} onClick={() => go(() => enterAction(orgId, false, reason))}>
            Enter with changes on
          </Button>
        </div>
      </div>
    </Block>
  );
}

export function StatusBox({ orgId, status }: { orgId: number; status: string }) {
  const [reason, setReason] = useState("");
  const [pending, go] = useRun();
  const pause = status === "active";
  return (
    <Block title={pause ? "Pause" : "Start again"} hint={pause ? "Signs everyone out and stops its background work. Nothing is deleted." : "Its people can sign in again."}>
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-48 flex-1" placeholder="Why (kept)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        <Button variant={pause ? "destructive" : "default"} disabled={reason.trim().length < 3} pending={pending} onClick={() => go(() => setStatusAction(orgId, pause ? "suspended" : "active", reason), pause ? "Paused" : "Active again", () => setReason(""))}>
          {pause ? "Pause the company" : "Start again"}
        </Button>
      </div>
    </Block>
  );
}

/** Closing: its data as a ZIP first, then (paused) a deletion 30 days ahead that can be cancelled, then the final delete. */
export function CloseBox({ orgId, name, paused, deleteAfter, due, nobodyJoined }: { orgId: number; name: string; paused: boolean; deleteAfter: string | null; due: boolean; nobodyJoined: boolean }) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [pending, go] = useRun();
  const canDelete = paused && (due || nobodyJoined);
  const nameOk = typed.trim().toLowerCase() === name.trim().toLowerCase();
  return (
    <Block title="Close the company" hint="Download its data first. Paused, it can be deleted 30 days later; until then that can be cancelled.">
      <div className="grid gap-2 text-sm">
        <a href={`/platform/tenants/${orgId}/export`} className="w-fit font-medium text-primary hover:underline">
          Download all its data (ZIP)
        </a>
        {!paused ? (
          <p className="text-muted-foreground">Pause the company first.</p>
        ) : (
          <>
            {deleteAfter && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-danger-fg">To be deleted from {deleteAfter}.</span>
                <Button size="sm" variant="outline" pending={pending} onClick={() => go(() => cancelDeletionAction(orgId), "Deletion cancelled")}>
                  Cancel the deletion
                </Button>
              </div>
            )}
            <Input placeholder={`Type its name to confirm: ${name}`} value={typed} onChange={(e) => setTyped(e.target.value)} />
            {!deleteAfter && (
              <div className="flex flex-wrap gap-2">
                <Input className="min-w-48 flex-1" placeholder="Why (kept)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
                <Button variant="destructive" disabled={!nameOk || reason.trim().length < 3} pending={pending} onClick={() => go(() => scheduleDeletionAction(orgId, typed, reason), (r) => `To be deleted from ${r.deleteAfter}`, () => setTyped(""))}>
                  Delete in 30 days
                </Button>
              </div>
            )}
            {canDelete && (
              <>
                <Button variant="destructive" className="w-fit" disabled={!nameOk} pending={pending} onClick={() => go(() => deleteTenantAction(orgId, typed))}>
                  Delete for good now
                </Button>
                <p className="text-xs text-danger-fg">{nobodyJoined && !due ? "Nobody ever joined, so it can go now." : "The 30 days are over."} This cannot be undone.</p>
              </>
            )}
          </>
        )}
      </div>
    </Block>
  );
}

export function InviteBox({ orgId, hasOwner }: { orgId: number; hasOwner: boolean }) {
  const first: RoleKey = hasOwner ? "admin" : "owner";
  const [f, setF] = useState<{ email: string; name: string; role: RoleKey }>({ email: "", name: "", role: first });
  const [link, setLink] = useState<{ url: string; expiresAt: string; emailedTo: string | null } | null>(null);
  const [pending, go] = useRun();
  return (
    <Block title="Invite someone" hint="A link that works once, for 72 hours: an owner who lost theirs, or a new person.">
      <div className="grid gap-2">
        {link && <InviteLink url={link.url} expiresAt={link.expiresAt} emailedTo={link.emailedTo} />}
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto]">
          <Input placeholder="Email" type="email" aria-label="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input placeholder="Name" aria-label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <NativeSelect aria-label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as RoleKey })} className="w-full">
            {ROLES.filter((r) => r.key !== "owner" || !hasOwner).map((r) => (
              <NativeSelectOption key={r.key} value={r.key}>
                {r.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button
            pending={pending}
            disabled={!f.email.includes("@")}
            onClick={() =>
              go(
                () => inviteAction(orgId, f),
                undefined,
                (r) => {
                  setLink({ url: r.url, expiresAt: r.expiresAt, emailedTo: r.emailed ? f.email.trim().toLowerCase() : null });
                  setF({ email: "", name: "", role: "admin" });
                },
              )
            }
          >
            Make the link
          </Button>
        </div>
      </div>
    </Block>
  );
}

/** Billing by our own invoice: record a payment when it comes, or set the plan, dates and price by hand. */
export function BillingBox({ orgId, plan, trialEndsOn, paidUntil, priceMonthly, note, stateLabel, tone, pausedUnpaid }: { orgId: number; plan: "trial" | "paid" | "free"; trialEndsOn: string | null; paidUntil: string | null; priceMonthly: number | null; note: string; stateLabel: string; tone: "ok" | "warn" | "bad"; pausedUnpaid: boolean }) {
  const [months, setMonths] = useState(1);
  const [reference, setReference] = useState("");
  const [f, setF] = useState({ plan, trialEndsOn: trialEndsOn ?? "", paidUntil: paidUntil ?? "", price: priceMonthly == null ? "" : String(priceMonthly), note });
  const [pending, go] = useRun();
  const color = tone === "bad" ? "text-danger-fg" : tone === "warn" ? "text-warning-fg" : "text-heading";
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Block title="Payment received" hint="Moves “paid until” on, and starts a company again that was paused for not paying.">
        <div className="grid gap-2">
          <p className={`text-sm font-medium ${color}`}>
            {stateLabel}
            {pausedUnpaid && <span className="ms-2 text-xs text-danger-fg">Paused: not paid</span>}
          </p>
          {plan === "free" ? (
            <p className="text-sm text-muted-foreground">It is free, without an end.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor="pay-months" className="text-xs">
                  For
                </Label>
                <NativeSelect id="pay-months" value={String(months)} onChange={(e) => setMonths(Number(e.target.value))}>
                  {[1, 3, 6, 12].map((m) => (
                    <NativeSelectOption key={m} value={String(m)}>
                      {m} month{m === 1 ? "" : "s"}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid min-w-40 flex-1 gap-1">
                <Label htmlFor="pay-ref" className="text-xs">
                  Reference (our invoice, the transfer)
                </Label>
                <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={200} />
              </div>
              <Button pending={pending} onClick={() => go(() => recordPaymentAction(orgId, months, reference), (r) => `Paid until ${r.paidUntil}`, (r) => (setReference(""), setF((x) => ({ ...x, plan: "paid", paidUntil: r.paidUntil }))))}>
                Record it
              </Button>
            </div>
          )}
        </div>
      </Block>
      <Block title="Plan and price" hint="Reminders go to the owner 7, 3 and 1 days before the date. Not paid, it pauses 7 days after.">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-1">
            <Label htmlFor="b-plan" className="text-xs">
              Plan
            </Label>
            <NativeSelect id="b-plan" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value as typeof f.plan })} className="w-full">
              <NativeSelectOption value="trial">Trial</NativeSelectOption>
              <NativeSelectOption value="paid">Paid</NativeSelectOption>
              <NativeSelectOption value="free">Free, no end</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="b-price" className="text-xs">
              Price a month, USD (optional)
            </Label>
            <Input id="b-price" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, "") })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="b-trial" className="text-xs">
              Trial ends (empty: no end)
            </Label>
            <DateField id="b-trial" value={f.trialEndsOn} onChange={(e) => setF({ ...f, trialEndsOn: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="b-paid" className="text-xs">
              Paid until
            </Label>
            <DateField id="b-paid" value={f.paidUntil} onChange={(e) => setF({ ...f, paidUntil: e.target.value })} />
          </div>
          <div className="grid gap-1 sm:col-span-2">
            <Label htmlFor="b-note" className="text-xs">
              Note (only the platform team sees it)
            </Label>
            <Input id="b-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} />
          </div>
          <Button
            variant="outline"
            className="w-fit"
            pending={pending}
            onClick={() => go(() => setBillingAction(orgId, { plan: f.plan, trialEndsOn: f.trialEndsOn || null, paidUntil: f.paidUntil || null, priceMonthly: f.price.trim() ? Number(f.price) : null, note: f.note }), "Saved")}
          >
            Save
          </Button>
        </div>
      </Block>
    </div>
  );
}
