"use client";

import { Gift } from "lucide-react";
import { useEffect, useState } from "react";
import { activity, setOffer, useOffer, type CartOfferInfo } from "@/lib/activity";
import { cart, type CartItem } from "@/lib/cart";

/**
 * /cart?recover=… is the button in a cart reminder email (Website › Abandoned carts): the saved lines come back into
 * this browser's cart and the offer is kept for the checkout. The link is taken off the address bar afterwards.
 */
export function RecoverCart() {
  const offer = useOffer();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const url = new URL(location.href);
    const token = url.searchParams.get("recover");
    const stop = url.searchParams.get("stop");
    if (!token && !stop) return;
    url.searchParams.delete("recover");
    url.searchParams.delete("stop");
    history.replaceState(history.state, "", url.pathname + url.search);
    if (stop) {
      // "No more cart reminders, please" in a reminder email
      fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop", token: stop }) })
        .then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
        .then(({ ok, data }) => setNote(ok ? { ok: true, text: "Done: we will not send you reminder emails about your cart again." } : { ok: false, text: data?.error ?? "This link no longer works. Reply to the email and we stop the reminders." }))
        .catch(() => setNote({ ok: false, text: "We could not reach the shop. Please try the link again." }));
      return;
    }
    fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "recover", token }) })
      .then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
      .then(({ ok, data }) => {
        if (!ok) return setNote({ ok: false, text: data?.error ?? "This link no longer works." });
        const items: CartItem[] = Array.isArray(data.items) ? data.items : [];
        if (items.length) cart.restore(items);
        const o = data.offer as CartOfferInfo | null;
        if (o?.token) setOffer(o);
        activity("cart_recovered", o?.label ? `From the reminder email · ${o.label}` : "From the reminder email");
        setNote({ ok: true, text: items.length ? "Your cart is back." : "Your cart is ready." });
      })
      .catch(() => setNote({ ok: false, text: "We could not load your cart. Please try the link again." }));
  }, []);

  if (!note && !offer) return null;
  return (
    <p className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm ${note && !note.ok ? "bg-red-50 text-red-800" : "bg-surface text-brand-900"}`}>
      <Gift className="size-4 shrink-0" />
      <span>
        {note?.text}
        {offer && (note?.ok ?? true) && (
          <>
            {note ? " " : ""}
            <span className="font-semibold">{offer.label}</span> is applied at checkout until {new Date(offer.until).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.
          </>
        )}
      </span>
    </p>
  );
}
