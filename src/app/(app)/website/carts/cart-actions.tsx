"use client";

import { EyeOff, Mail, RotateCcw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CART_OFFERS, OFFER_DAYS, OFFER_LABEL, reminderDraft, type CartOffer } from "@/lib/website/carts-core";
import { dismissCartAction, sendCartReminderAction } from "./actions";

/**
 * "Email offer": a ready-made reminder for this cart. Picking an offer rewrites the subject and message (until they are
 * edited); Send now emails it from the store mailbox at once. The button in the email brings the cart back with the
 * offer applied at checkout for OFFER_DAYS days. Opens fresh every time.
 */
export function ReminderDialog({ cart, reminded }: { cart: { id: number; name: string; email: string; items: { name: string }[] }; reminded: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<CartOffer>("free-delivery");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [edited, setEdited] = useState(false);
  const [pending, start] = useTransition();

  const fill = (o: CartOffer) => {
    const d = reminderDraft(cart, o);
    setSubject(d.subject);
    setMessage(d.message);
  };
  const onOpenChange = (next: boolean) => {
    if (next) {
      setOffer("free-delivery");
      setEdited(false);
      fill("free-delivery");
    }
    setOpen(next);
  };
  const pick = (o: CartOffer) => {
    setOffer(o);
    if (!edited) fill(o);
  };
  const send = () =>
    start(async () => {
      const res = await sendCartReminderAction(cart.id, offer, subject, message);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(`Email sent to ${cart.email}`);
      setOpen(false);
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button size="sm" variant={reminded ? "outline" : "default"} />}>
        <Mail className="size-3.5" /> {reminded ? "Email again" : "Email offer"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Remind {cart.name || cart.email}</DialogTitle>
          <DialogDescription>
            Goes now from the store mailbox to {cart.email}, with the cart and a Complete my order button. The offer works for {OFFER_DAYS} days, on one order.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Offer</Label>
            <div className="flex flex-wrap gap-1.5">
              {CART_OFFERS.map((o) => (
                <button key={o || "none"} type="button" onClick={() => pick(o)} className={cn("rounded-md border px-2.5 py-1 text-sm", offer === o ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {OFFER_LABEL[o]}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cart-subject">Subject</Label>
            <Input id="cart-subject" value={subject} maxLength={200} onChange={(e) => (setSubject(e.target.value), setEdited(true))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cart-message">Message</Label>
            <Textarea id="cart-message" rows={9} value={message} maxLength={4000} onChange={(e) => (setMessage(e.target.value), setEdited(true))} />
            {edited && (
              <button type="button" className="justify-self-start text-xs text-primary hover:underline" onClick={() => (setEdited(false), fill(offer))}>
                Back to the ready-made text
              </button>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={send} disabled={pending || !subject.trim() || !message.trim()}>
            <Send className="size-3.5" /> {pending ? "Sending…" : "Send now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dismiss (hide from Abandoned) or bring back. */
export function DismissButton({ id, dismissed }: { id: number; dismissed: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await dismissCartAction(id, !dismissed);
          if (res.error !== undefined) return void toast.error(res.error);
          router.refresh();
        })
      }
    >
      {dismissed ? <RotateCcw className="size-3.5" /> : <EyeOff className="size-3.5" />} {dismissed ? "Bring back" : "Dismiss"}
    </Button>
  );
}
