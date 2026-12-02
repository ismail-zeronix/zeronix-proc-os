"use client";

import { Building2, Check, Globe2, Home, LoaderCircle, LocateFixed, MapPin, Plus } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cart, cartTotal, useCart } from "@/lib/cart";
import { deliveryFee, freeDeliveryProgress } from "@/lib/delivery";
import { useStoreInfo, type Payment } from "@/lib/store-info";
import { cn } from "@/lib/utils";
import { CartView } from "./cart-view";
import { aed, Field, FreeDeliveryBar, input, priceText, Totals, TrustNotes } from "./fields";
import { PLACING_MIN_MS, PlacingOrder } from "./placing-order";

type Saved = { id: string; label: string; emirate: string; area: string; street: string; isDefault: boolean };
type Loc = { lat: number; lng: number; accuracy?: number };

/** A numbered checkout step: 1 Your details, 2 Delivery, 3 Payment. */
function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-2xl border border-line/70 bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 font-heading text-base font-semibold text-ink">
          <span className="grid size-7 place-items-center rounded-full bg-band text-xs font-bold text-highlight">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}


const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
const PAY_LABEL: Record<Payment, { title: string; text: string }> = {
  card: { title: "Pay online now", text: "Card, Apple Pay or Google Pay on Nomod's secure payment page." },
  request: { title: "Order request", text: "We confirm your order and send a payment link or invoice." },
  cod: { title: "Cash or card on delivery", text: "Pay the driver when your order arrives." },
  bank: { title: "Bank transfer", text: "Bank details are shown after you order." },
};

/**
 * One-page checkout in three numbered steps: contact (company and TRN optional), delivery (a saved address in one tap,
 * or a new one, plus the shopper's location if they agree to share it) or collection, and how to pay. Placing the order
 * shows the "placing your order" screen for a moment before the thank-you page. Signed-in customers start filled in.
 */
export function CheckoutForm() {
  const router = useRouter();
  const items = useCart();
  const store = useStoreInfo();
  const [signedIn, setSignedIn] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", email: "", phone: "", company: "", trn: "", delivery: "delivery" as "delivery" | "pickup", emirate: "Dubai", area: "", street: "", payment: "request" as Payment, notes: "", website: "" });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [book, setBook] = useState<Saved[]>([]);
  const [picked, setPicked] = useState<string>("new");
  const [loc, setLoc] = useState<Loc | null>(null);
  const [locState, setLocState] = useState<"idle" | "asking" | "denied" | "unavailable">("idle");
  const patch = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        const c = a?.customer;
        if (!c) return;
        setSignedIn(c.email);
        const saved: Saved[] = (c.addresses ?? []).filter((a: Saved) => a.emirate);
        const d = saved.find((a) => a.isDefault) ?? saved[0];
        setBook(saved);
        if (d) setPicked(d.id);
        setF((x) => ({ ...x, name: x.name || c.name, email: c.email, phone: x.phone || c.phone, company: x.company || c.company, trn: x.trn || c.trn, emirate: d?.emirate || c.address?.emirate || x.emirate, area: x.area || d?.area || c.address?.area || "", street: x.street || d?.street || c.address?.street || "" }));
      })
      .catch(() => {});
  }, []);

  const pick = (a: Saved | null) => {
    setPicked(a ? a.id : "new");
    patch(a ? { emirate: a.emirate, area: a.area, street: a.street } : { area: "", street: "" });
  };
  const askLocation = () => {
    if (!("geolocation" in navigator)) return setLocState("unavailable");
    setLocState("asking");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLoc({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)), accuracy: Math.round(p.coords.accuracy) });
        setLocState("idle");
      },
      (err) => setLocState(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  if (!items.length && !sending) return <CartView />;
  const total = cartTotal(items);
  // a way to pay the store no longer offers falls back to the first one it does
  const payment: Payment = store && !store.payments.includes(f.payment) ? (store.payments[0] ?? "request") : f.payment;
  const rules = store?.delivery;
  const fee = deliveryFee(rules, total, f.delivery, f.emirate);
  const progress = f.delivery === "delivery" ? freeDeliveryProgress(rules, total, f.emirate) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    const started = Date.now();
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.map((i) => ({ slug: i.slug, qty: i.qty })),
        name: f.name,
        email: f.email,
        phone: f.phone,
        company: f.company,
        trn: f.trn,
        delivery: f.delivery,
        address: f.delivery === "delivery" ? { emirate: f.emirate, area: f.area, street: f.street } : { emirate: "", area: "", street: "" },
        payment,
        notes: f.notes,
        location: f.delivery === "delivery" ? loc : null,
        website: f.website,
      }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setSending(false);
      return setError(data?.error ?? "We could not place the order. Please try again or call us.");
    }
    // the "placing your order" screen stays up for a moment, even when the shop answers at once
    await new Promise((done) => setTimeout(done, Math.max(0, PLACING_MIN_MS - (Date.now() - started))));
    cart.clear();
    // online payment: on to Nomod's page; it sends the customer back to /checkout/done, which checks the payment
    if (data.payment === "card" && typeof data.payUrl === "string" && /^https?:\/\//.test(data.payUrl)) {
      window.location.assign(data.payUrl);
      return;
    }
    const q = new URLSearchParams({ n: data.number, pay: data.payment, total: data.total, ...(data.token ? { t: data.token } : {}) });
    router.push(`/checkout/done?${q}`);
  };

  return (
    <form onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {sending && <PlacingOrder card={payment === "card"} />}
      <div className="grid gap-4">
        <Step
          n={1}
          title="Your details"
          aside={
            signedIn ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-brand-900">
                <Check className="size-3.5" /> Signed in as {signedIn}
              </span>
            ) : store?.signIn ? (
              <Link href="/account?next=/checkout" className="text-xs font-semibold text-brand-800 hover:text-brand-950">
                Have an account? Sign in
              </Link>
            ) : null
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <input required minLength={2} autoComplete="name" className={input} value={f.name} onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            <Field label="Mobile">
              <input required type="tel" autoComplete="tel" placeholder="+971 5…" className={input} value={f.phone} onChange={(e) => patch({ phone: e.target.value })} />
            </Field>
            <Field label="Email" className="sm:col-span-2">
              <input required type="email" autoComplete="email" className={input} value={f.email} disabled={Boolean(signedIn)} onChange={(e) => patch({ email: e.target.value })} />
            </Field>
            <Field label="Company (optional)">
              <input autoComplete="organization" className={input} value={f.company} onChange={(e) => patch({ company: e.target.value })} />
            </Field>
            <Field label="TRN (optional)" hint="For a tax invoice in your company's name">
              <input inputMode="numeric" className={input} value={f.trn} onChange={(e) => patch({ trn: e.target.value })} />
            </Field>
          </div>
        </Step>

        <Step n={2} title="Delivery">
          <div className="grid grid-cols-2 gap-2">
            {(["delivery", "pickup"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => patch({ delivery: d })}
                className={cn("rounded-xl border px-3 py-2.5 text-left text-sm", f.delivery === d ? "border-brand-900 bg-surface-soft font-semibold text-ink" : "border-line text-muted-ink hover:border-brand-700")}
              >
                <span className="block">{d === "delivery" ? "Deliver to me" : "Collect from our office"}</span>
                <span className="text-xs font-normal text-muted-ink">{d === "pickup" || !rules ? "Free" : deliveryFee(rules, total, "delivery", f.emirate) ? aed(deliveryFee(rules, total, "delivery", f.emirate)) : "Free"}</span>
              </button>
            ))}
          </div>
          {f.delivery === "delivery" && book.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {book.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => pick(a)}
                  className={cn("flex gap-2.5 rounded-xl border p-3 text-left text-sm transition-colors", picked === a.id ? "border-brand-900 bg-surface-soft" : "border-line hover:border-brand-700")}
                >
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", picked === a.id ? "bg-brand-900 text-on-brand" : "bg-surface text-brand-900")}>
                    {picked === a.id ? <Check className="size-4" /> : /home/i.test(a.label) ? <Home className="size-4" /> : <Building2 className="size-4" />}
                  </span>
                  <span className="grid min-w-0">
                    <b className="font-semibold text-ink">{a.label || "Address"}</b>
                    <span className="line-clamp-2 text-xs text-muted-ink">{[a.street, a.area, a.emirate].join(", ")}</span>
                  </span>
                </button>
              ))}
              <button type="button" onClick={() => pick(null)} className={cn("flex items-center gap-2.5 rounded-xl border border-dashed p-3 text-left text-sm", picked === "new" ? "border-brand-900 bg-surface-soft" : "border-line hover:border-brand-700")}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-brand-900">
                  <Plus className="size-4" />
                </span>
                <b className="font-semibold text-ink">New address</b>
              </button>
            </div>
          )}
          {f.delivery === "delivery" ? (
            <div className={cn("grid gap-3 sm:grid-cols-2", book.length > 0 && picked !== "new" && "hidden")}>
              <Field label="Emirate">
                <select className={input} value={f.emirate} onChange={(e) => patch({ emirate: e.target.value })}>
                  {EMIRATES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Area">
                <input required placeholder="Business Bay" className={input} value={f.area} onChange={(e) => patch({ area: e.target.value })} />
              </Field>
              <Field label="Building, street, office or villa" className="sm:col-span-2">
                <input required autoComplete="street-address" className={input} value={f.street} onChange={(e) => patch({ street: e.target.value })} />
              </Field>
            </div>
          ) : (
            <p className="text-sm text-muted-ink">We will call you when your order is ready to collect.</p>
          )}
          {f.delivery === "delivery" && (
            <div className={cn("flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm", loc ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-surface-soft/60")}>
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", loc ? "bg-emerald-600 text-white" : "bg-band text-highlight")}>{loc ? <Check className="size-4" /> : <MapPin className="size-4" />}</span>
              <span className="grid min-w-0 flex-1">
                <b className="font-semibold text-ink">{loc ? "Location added for the driver" : "Share your location for a smoother delivery"}</b>
                <span className="text-xs text-muted-ink">
                  {loc
                    ? `Accurate to about ${loc.accuracy ?? "?"} m. Only used for this delivery.`
                    : locState === "denied"
                      ? "Location is blocked in your browser. The address above is enough."
                      : locState === "unavailable"
                        ? "We could not get your location. The address above is enough."
                        : "Optional. Helps our driver find you; your address is still needed."}
                </span>
              </span>
              {!loc && locState !== "denied" && (
                <button type="button" onClick={askLocation} disabled={locState === "asking"} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-900 px-3 text-xs font-semibold text-brand-900 hover:bg-surface disabled:opacity-60">
                  {locState === "asking" ? <LoaderCircle className="size-3.5 animate-spin" /> : <LocateFixed className="size-3.5" />} {locState === "asking" ? "Finding you…" : "Use my location"}
                </button>
              )}
              {loc && (
                <button type="button" onClick={() => setLoc(null)} className="text-xs font-semibold text-muted-ink hover:text-ink">
                  Remove
                </button>
              )}
            </div>
          )}
          {f.delivery === "delivery" && (
            <p className="flex gap-2 text-xs text-muted-ink">
              <Globe2 className="mt-0.5 size-3.5 shrink-0 text-brand-700" />
              <span>
                We deliver across the seven emirates. Outside the UAE?{" "}
                <Link href="/export" className="font-semibold text-brand-900 hover:underline">
                  Message us
                </Link>{" "}
                and we ship through your cargo agent in Dubai.
              </span>
            </p>
          )}
          {store?.deliveryNote && <p className="text-xs text-muted-ink">{store.deliveryNote}</p>}
        </Step>

        <Step n={3} title="Payment">
          <div className="grid gap-2">
            {(store?.payments ?? ["request"]).map((p) => (
              <label key={p} className={cn("flex cursor-pointer gap-3 rounded-xl border px-3 py-2.5 text-sm", payment === p ? "border-brand-900 bg-surface-soft" : "border-line hover:border-brand-700")}>
                <input type="radio" name="payment" className="mt-1 accent-brand-900" checked={payment === p} onChange={() => patch({ payment: p })} />
                <span>
                  <span className="block font-semibold text-ink">{PAY_LABEL[p].title}</span>
                  <span className="text-xs text-muted-ink">{PAY_LABEL[p].text}</span>
                </span>
              </label>
            ))}
          </div>
          <Field label="Notes (optional)">
            <textarea rows={2} maxLength={1000} className={`${input} h-auto py-2.5`} value={f.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="Delivery times, a PO number…" />
          </Field>
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => patch({ website: e.target.value })} />
        </Step>
      </div>

      <aside className="grid gap-3 rounded-2xl border border-line/70 bg-panel p-4 sm:p-5 lg:sticky lg:top-16">
        <h2 className="font-heading text-base font-semibold text-ink">Your order</h2>
        <ul className="grid gap-2">
          {items.map((i) => (
            <li key={i.slug} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
              <span className="relative size-12 overflow-hidden rounded-inner border border-line/60 bg-panel">{i.image && <Image src={i.image} alt="" fill sizes="48px" className="object-contain p-0.5" />}</span>
              <span className="line-clamp-2 leading-snug">
                <span className="font-semibold tabular-nums">{i.qty} ×</span> {i.name}
              </span>
              <span className="tabular-nums">{priceText((Number(i.price) * i.qty).toFixed(2))}</span>
            </li>
          ))}
        </ul>
        {progress && <FreeDeliveryBar {...progress} />}
        <Totals goods={total} delivery={f.delivery === "pickup" ? "pickup" : rules ? fee : undefined} />
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button type="submit" disabled={sending} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-6 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
          {payment === "card" ? (sending ? "Opening secure payment…" : "Pay now") : sending ? "Placing your order…" : "Place order"}
        </button>
        <p className="text-center text-xs text-muted-ink">
          By placing your order you agree to our{" "}
          <Link href="/terms" target="_blank" className="font-semibold text-brand-800 hover:underline">
            terms
          </Link>
          ,{" "}
          <Link href="/returns" target="_blank" className="font-semibold text-brand-800 hover:underline">
            returns
          </Link>{" "}
          and{" "}
          <Link href="/shipping" target="_blank" className="font-semibold text-brand-800 hover:underline">
            delivery
          </Link>{" "}
          policies.
        </p>
        <Link href="/cart" className="text-center text-xs font-semibold text-brand-800 hover:text-brand-950">
          Edit cart
        </Link>
        <TrustNotes />
      </aside>
    </form>
  );
}
