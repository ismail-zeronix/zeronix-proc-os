"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deliveryFee, EMIRATES, markedUp, PAYMENT_LABEL, PAYMENT_METHODS, type DeliveryRules, type StoreSettings } from "@/lib/website/store-core";
import { saveStoreAction } from "./actions";

/**
 * Suggested charges (owner asked 2026-12-02, from what UAE shops charge: Noon free from AED 100, Virgin Megastore AED 20
 * under AED 200, Microless AED 14 under about AED 500, Sharaf DG free from AED 500, Jumbo AED 20 under AED 2,000): AED 20
 * in Dubai, Sharjah and Ajman, free from AED 500; further emirates cost more to reach, so AED 30 to Abu Dhabi and AED 35
 * to the northern emirates, free from AED 1,000.
 */
const SUGGESTED_DELIVERY: DeliveryRules = {
  fee: 20,
  freeAbove: 500,
  emirateFees: { "Abu Dhabi": 30, "Umm Al Quwain": 35, "Ras Al Khaimah": 35, Fujairah: 35 },
  emirateFreeAbove: { "Abu Dhabi": 1000, "Umm Al Quwain": 1000, "Ras Al Khaimah": 1000, Fujairah: 1000 },
};

/** One emirate's own amount: empty = the normal one. */
function setOwn(own: Partial<Record<string, number>>, emirate: string, value: string): Partial<Record<string, number>> {
  const next = { ...own };
  if (value === "") delete next[emirate];
  else next[emirate] = Math.max(0, Number(value) || 0);
  return next;
}

/** The shop: markup on imported prices, how customers pay, and which mailbox sends sign-in codes and order emails. */
export function StoreForm({
  store,
  mailboxes,
  owners,
  canEdit,
  online,
}: {
  store: StoreSettings;
  mailboxes: { userId: number; email: string; name: string }[];
  owners: { id: number; name: string }[];
  canEdit: boolean;
  /** Nomod: "live" key, "test" (dummy key, test page) or null (NOMOD_API_KEY not set). */
  online: "live" | "test" | null;
}) {
  const router = useRouter();
  const [f, setF] = useState(store);
  const [pending, start] = useTransition();
  const patch = (p: Partial<StoreSettings>) => setF((x) => ({ ...x, ...p }));
  const patchDelivery = (p: Partial<StoreSettings["delivery"]>) => setF((x) => ({ ...x, delivery: { ...x.delivery, ...p } }));

  return (
    <div className="grid gap-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr] sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="markup">Markup on imported prices</Label>
          <div className="flex items-center gap-2">
            <Input id="markup" type="number" min={0} max={200} step={0.5} value={f.markupPercent} disabled={!canEdit} onChange={(e) => patch({ markupPercent: Number(e.target.value) || 0 })} className="w-24" />
            <span className="text-muted-foreground">%</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Applied by Products › Import listing, rounded up to end in 9. Example: AED 4,149 becomes AED {Number(markedUp(4149, f.markupPercent)).toLocaleString("en-US")}. Prices you change by hand are not touched until the next import of that product.
        </p>
      </div>

      <div className="grid gap-1.5">
        <span className="font-medium">Ways to pay at checkout</span>
        {PAYMENT_METHODS.map((m) => (
          <label key={m} className="flex items-center gap-2">
            <Checkbox
              checked={f.payments.includes(m)}
              disabled={!canEdit}
              onCheckedChange={(on) => patch({ payments: on ? PAYMENT_METHODS.filter((x) => x === m || f.payments.includes(x)) : f.payments.filter((x) => x !== m) })}
            />
            {PAYMENT_LABEL[m]}
            {m === "card" && (
              <span className={online === "live" ? "text-xs text-emerald-700 dark:text-emerald-400" : "text-xs text-amber-700 dark:text-amber-400"}>
                {online === "live" ? "Nomod connected" : online === "test" ? "Test mode: dummy key, no real payments" : "Not offered until NOMOD_API_KEY is set on the server"}
              </span>
            )}
          </label>
        ))}
      </div>
      <div className="grid gap-1.5">
        <span className="font-medium">Selling area</span>
        <span className="text-xs text-muted-foreground">Online orders are delivered to UAE addresses, from anywhere. Shoppers who choose another country send an order request (no payment) that lands in Website › Leads.</span>
        <label className="flex items-center gap-2">
          <Checkbox checked={f.uaeOnlyPayments} disabled={!canEdit} onCheckedChange={(on) => patch({ uaeOnlyPayments: on === true })} />
          Also require a UAE internet connection for card and bank transfer (stricter)
        </label>
        <label className="flex items-center gap-2">
          <Checkbox checked={f.abroadWhatsApp} disabled={!canEdit} onCheckedChange={(on) => patch({ abroadWhatsApp: on === true })} />
          Show &quot;Outside the UAE? Order on WhatsApp&quot; in the cart and checkout
        </label>
      </div>
      {f.payments.includes("bank") && (
        <div className="grid gap-1.5">
          <Label htmlFor="bank">Bank details (shown after ordering and in the order email)</Label>
          <Textarea id="bank" rows={4} value={f.bankDetails} disabled={!canEdit} onChange={(e) => patch({ bankDetails: e.target.value })} placeholder={"Bank: …\nAccount name: …\nIBAN: AE…"} />
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="delivery">Delivery note</Label>
        <Input id="delivery" value={f.deliveryNote} disabled={!canEdit} onChange={(e) => patch({ deliveryNote: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="review">Google review link (a &quot;Review us on Google&quot; button in the delivered email)</Label>
        <Input id="review" type="url" value={f.reviewUrl} disabled={!canEdit} onChange={(e) => patch({ reviewUrl: e.target.value.trim() })} placeholder="https://g.page/r/…/review" />
      </div>
      <div className="grid gap-1.5 sm:max-w-xs">
        <Label htmlFor="returns">Return window (days)</Label>
        <Input id="returns" type="number" min={0} max={365} step={1} value={f.returnDays} disabled={!canEdit} onChange={(e) => patch({ returnDays: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
        <span className="text-xs text-muted-foreground">As your Delivery and warranty page says. Google shows it with your products. 0 = not shown.</span>
      </div>
      <div className="grid gap-3 rounded-md border p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-medium">Delivery charge (AED, VAT included)</span>
          {canEdit && (
            <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => patchDelivery(SUGGESTED_DELIVERY)} title="AED 20 in Dubai, Sharjah and Ajman (free from AED 500), AED 30 to Abu Dhabi and AED 35 to the northern emirates (free from AED 1,000)">
              Fill in suggested charges
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="fee">Normal charge per order</Label>
            <Input id="fee" type="number" min={0} step={1} value={f.delivery.fee} disabled={!canEdit} onChange={(e) => patchDelivery({ fee: Number(e.target.value) || 0 })} />
            <span className="text-xs text-muted-foreground">0 = free delivery (unless an emirate below has its own charge).</span>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="free">Normal free delivery from</Label>
            <Input id="free" type="number" min={0} step={50} value={f.delivery.freeAbove} disabled={!canEdit} onChange={(e) => patchDelivery({ freeAbove: Number(e.target.value) || 0 })} />
            <span className="text-xs text-muted-foreground">Orders at or above this total deliver free. 0 = no free-delivery amount.</span>
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">By emirate (empty = the normal amount)</span>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-3 font-medium">Emirate</th>
                  <th className="py-1 pr-3 font-medium">Charge</th>
                  <th className="py-1 pr-3 font-medium">Free from</th>
                  <th className="py-1 font-medium">A AED 300 order pays</th>
                </tr>
              </thead>
              <tbody>
                {EMIRATES.map((em) => (
                  <tr key={em} className="border-t">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{em}</td>
                    <td className="py-1.5 pr-3">
                      <Input aria-label={`Delivery charge to ${em}`} type="number" min={0} step={1} className="h-8 w-24" placeholder={String(f.delivery.fee)} value={f.delivery.emirateFees[em] ?? ""} disabled={!canEdit} onChange={(e) => patchDelivery({ emirateFees: setOwn(f.delivery.emirateFees, em, e.target.value) })} />
                    </td>
                    <td className="py-1.5 pr-3">
                      <Input aria-label={`Free delivery to ${em} from`} type="number" min={0} step={50} className="h-8 w-28" placeholder={String(f.delivery.freeAbove)} value={f.delivery.emirateFreeAbove?.[em] ?? ""} disabled={!canEdit} onChange={(e) => patchDelivery({ emirateFreeAbove: setOwn(f.delivery.emirateFreeAbove ?? {}, em, e.target.value) })} />
                    </td>
                    <td className="py-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{Number(deliveryFee(f.delivery, 300, "delivery", em)) ? `AED ${Number(deliveryFee(f.delivery, 300, "delivery", em))}` : "Free"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">An emirate&apos;s free-delivery amount of 0 means it never delivers free there. Collecting from the office is always free. The site&apos;s Shipping page, product pages and the Google feed follow this table by themselves.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="mailbox">Send store emails from</Label>
          <NativeSelect id="mailbox" value={f.mailUserId ?? ""} disabled={!canEdit} onChange={(e) => patch({ mailUserId: e.target.value ? Number(e.target.value) : null })}>
            <NativeSelectOption value="">Nobody (sign-in off, no order emails)</NativeSelectOption>
            {mailboxes.map((m) => (
              <NativeSelectOption key={m.userId} value={m.userId}>
                {m.email} ({m.name})
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-xs text-muted-foreground">A mailbox connected in the Mail app. Sends sign-in codes and order confirmations as &quot;Zeronix Tech&quot;.</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="notify">New orders go to</Label>
          <Input id="notify" type="email" value={f.notifyEmail} disabled={!canEdit} onChange={(e) => patch({ notifyEmail: e.target.value })} placeholder="sales@zeronix.ae" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="web-owner">Web orders go to (salesperson)</Label>
          <NativeSelect id="web-owner" value={f.webOrderOwnerId ?? ""} disabled={!canEdit} onChange={(e) => patch({ webOrderOwnerId: e.target.value ? Number(e.target.value) : null })}>
            <NativeSelectOption value="">Pick each time</NativeSelectOption>
            {owners.map((u) => (
              <NativeSelectOption key={u.id} value={u.id}>
                {u.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-xs text-muted-foreground">Suggested when a web order becomes a Sales order (Website › Orders › Create sales order).</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="export-owner">Export requests also go to</Label>
          <NativeSelect id="export-owner" value={f.exportOwnerId ?? ""} disabled={!canEdit} onChange={(e) => patch({ exportOwnerId: e.target.value ? Number(e.target.value) : null })}>
            <NativeSelectOption value="">Only the website chat team</NativeSelectOption>
            {owners.map((u) => (
              <NativeSelectOption key={u.id} value={u.id}>
                {u.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-xs text-muted-foreground">Gets the bell alert for each international order request, as well as the website chat team.</span>
        </div>
      </div>
      {canEdit && (
        <Button
          size="sm"
          className="justify-self-start"
          pending={pending}
          onClick={() =>
            start(async () => {
              const res = await saveStoreAction(f);
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(res.value.siteRefreshed ? "Store settings saved. The site shows them now." : "Store settings saved. The site picks them up within 10 minutes.");
              router.refresh();
            })
          }
        >
          Save
        </Button>
      )}
    </div>
  );
}
