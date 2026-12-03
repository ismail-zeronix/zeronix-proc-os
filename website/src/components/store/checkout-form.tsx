"use client";

import { Building2, Check, Home, Plus } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { activity, cartContact, cartId, cartNoReminders, cartStage, newCartId, offerDiscount, setOffer, useOffer } from "@/lib/activity";
import { cart, cartTotal, useCart } from "@/lib/cart";
import { splitPhone, UAE } from "@/lib/countries";
import { deliveryFee, freeDeliveryProgress } from "@/lib/delivery";
import { useStoreInfo, type Payment } from "@/lib/store-info";
import { cn } from "@/lib/utils";
import { focusFirst, fullPhone, hasErrors, invalidProps, rules, validate, type Errors, type Rule } from "@/lib/validate";
import { CartView } from "./cart-view";
import { aed, Field, FreeDeliveryBar, input, priceText, Totals, TrustNotes } from "./fields";
import { PLACING_MIN_MS, PlacingOrder } from "./placing-order";

type Saved = { id: string; label: string; emirate: string; area: string; street: string; isDefault: boolean };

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

/** The line by the button when fields are wrong; it goes once every field is fixed. */
const CHECK_FIELDS = "Please check the fields marked in red.";
const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
const PAY_LABEL: Record<Payment, { title: string; text: string }> = {
  card: { title: "Pay online now", text: "Card, Apple Pay or Google Pay on Nomod's secure payment page." },
  request: { title: "Order request", text: "We confirm your order and send a payment link or invoice." },
  cod: { title: "Cash or card on delivery", text: "Pay the driver when your order arrives." },
  bank: { title: "Bank transfer", text: "Bank details are shown after you order." },
};
type Form = {
  name: string;
  email: string;
  phone: string;
  company: string;
  trn: string;
  delivery: "delivery" | "pickup";
  emirate: string;
  area: string;
  street: string;
  payment: Payment;
  notes: string;
  website: string;
};

/**
 * One-page checkout in three numbered steps, UAE only (2026-12-03: no export option, kept simple): contact (company
 * and TRN optional; a UAE phone, +971 shown), delivery (a saved address in one tap, a new one, or collection) and how
 * to pay. Every field is checked with the site's rules (lib/validate.ts) and
 * says what is wrong right under it. Placing the order shows the "placing your order" screen for a moment before the
 * thank-you page. Signed-in customers start filled in.
 */
export function CheckoutForm() {
  const router = useRouter();
  const items = useCart();
  const store = useStoreInfo();
  const formRef = useRef<HTMLFormElement>(null);
  const [signedIn, setSignedIn] = useState<string | null>(null);
  const [f, setF] = useState<Form>({ name: "", email: "", phone: "", company: "", trn: "", delivery: "delivery", emirate: "Dubai", area: "", street: "", payment: "request", notes: "", website: "" });
  const [noReminders, setNoReminders] = useState(false);
  const [errors, setErrors] = useState<Errors<keyof Form>>({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [book, setBook] = useState<Saved[]>([]);
  const [picked, setPicked] = useState<string>("new");
  const offer = useOffer();
  const typedEmail = useRef("");

  const usingSaved = book.length > 0 && picked !== "new";
  /** The rules for the fields on screen now (the address only for a delivery). */
  const fieldRules = (): Partial<Record<keyof Form, Rule>> => ({
    name: rules.name,
    ...(signedIn ? {} : { email: rules.email }),
    phone: rules.phone(UAE),
    company: rules.text("the company name", 0, 160),
    trn: rules.trn,
    ...(f.delivery === "delivery" ? { area: rules.text("the area", 2, 120), street: rules.text("the building and street", 3, 200) } : {}),
    notes: rules.text("the notes", 0, 1000),
  });
  /** A field's message, worked out again as it is typed (only once it has one) and when the cursor leaves it. */
  const recheck = (key: keyof Form, values: Form, always: boolean) =>
    setErrors((e) => {
      if (!always && !e[key]) return e;
      if (!e[key] && !String(values[key] ?? "").trim()) return e; // an untouched empty field waits for "Place order"
      const rule = fieldRules()[key];
      return { ...e, [key]: rule ? rule(String(values[key] ?? "")) : undefined };
    });
  const patch = (p: Partial<Form>) => {
    const next = { ...f, ...p };
    setF(next);
    for (const k of Object.keys(p) as (keyof Form)[]) recheck(k, next, false);
  };
  const blur = (key: keyof Form) => () => recheck(key, f, true);

  // the details as typed go with the cart (Website › Abandoned carts); a new email address shows in their chat
  const keepContact = () => {
    cartContact({ name: f.name.trim(), phone: fullPhone(UAE, f.phone), email: rules.email(f.email) ? "" : f.email.trim() });
    const email = f.email.trim().toLowerCase();
    if (!signedIn && !rules.email(email) && email !== typedEmail.current) {
      typedEmail.current = email;
      activity("email_typed", email);
    }
  };
  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    cartStage("checkout");
    activity("checkout", "Opened the checkout");
  }, [hasItems]);

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        const c = a?.customer;
        if (!c) return;
        setSignedIn(c.email);
        cartContact({ email: c.email, name: c.name ?? "", phone: c.phone ?? "" }, true);
        const saved: Saved[] = (c.addresses ?? []).filter((a: Saved) => a.emirate);
        const d = saved.find((a) => a.isDefault) ?? saved[0];
        setBook(saved);
        if (d) setPicked(d.id);
        // a saved number from outside the UAE is left out: the checkout takes UAE numbers only
        const phone = c.phone ? splitPhone(c.phone) : null;
        const uaePhone = phone?.country.code === UAE.code ? phone.national : "";
        setF((x) => ({ ...x, name: x.name || c.name, email: c.email, phone: x.phone || uaePhone, company: x.company || c.company, trn: x.trn || c.trn, emirate: d?.emirate || c.address?.emirate || x.emirate, area: x.area || d?.area || c.address?.area || "", street: x.street || d?.street || c.address?.street || "" }));
      })
      .catch(() => {});
  }, []);

  const pick = (a: Saved | null) => {
    setPicked(a ? a.id : "new");
    patch(a ? { emirate: a.emirate, area: a.area, street: a.street } : { area: "", street: "" });
  };
  if (!items.length && !sending) return <CartView />;
  const total = cartTotal(items);
  // the ways to pay the store offers; one no longer offered falls back
  const payments = store?.payments ?? ["request"];
  const payment: Payment = payments.includes(f.payment) ? f.payment : (payments[0] ?? "request");
  const rules_ = store?.delivery;
  const fee = offer?.code === "free-delivery" ? 0 : deliveryFee(rules_, total, f.delivery, f.emirate);
  const discount = offerDiscount(items, offer);
  const progress = f.delivery === "delivery" && offer?.code !== "free-delivery" ? freeDeliveryProgress(rules_, total, f.emirate) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const found = validate(f as unknown as Record<keyof Form, string>, fieldRules());
    setErrors(found);
    if (hasErrors(found)) {
      // a saved address that fails the rules opens its fields, so the shopper can see and fix it
      if (found.area || found.street) setPicked("new");
      setError(CHECK_FIELDS);
      requestAnimationFrame(() => focusFirst(formRef.current, found));
      return;
    }
    setSending(true);
    const started = Date.now();
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.map((i) => ({ slug: i.slug, qty: i.qty })),
        name: f.name.trim(),
        email: f.email.trim(),
        phone: fullPhone(UAE, f.phone),
        company: f.company.trim(),
        trn: f.trn.replace(/[\s-]/g, ""),
        delivery: f.delivery,
        address: f.delivery === "delivery" ? { emirate: f.emirate, area: f.area.trim(), street: f.street.trim() } : { emirate: "", area: "", street: "" },
        payment,
        notes: f.notes.trim(),
        website: f.website,
        cartKey: cartId(),
        ...(offer ? { offer: offer.token } : {}),
      }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setSending(false);
      // the reminder offer has ended or was used: it comes off, and the shopper sees the full total before trying again
      if (offer && res?.status === 409 && /offer/i.test(data?.error ?? "")) setOffer(null);
      return setError(res ? (data?.error ?? "We could not place the order. Please try again or call us.") : "We could not reach the shop. Check your connection and try again.");
    }
    activity("order", `${data.number} · AED ${data.total} · ${PAY_LABEL[payment]?.title ?? payment}${offer ? ` · ${offer.label}` : ""}`);
    // the "placing your order" screen stays up for a moment, even when the shop answers at once
    await new Promise((done) => setTimeout(done, Math.max(0, PLACING_MIN_MS - (Date.now() - started))));
    cart.clear();
    newCartId();
    setOffer(null);
    // online payment: on to Nomod's page; it sends the customer back to /checkout/done, which checks the payment
    if (data.payment === "card" && typeof data.payUrl === "string" && /^https?:\/\//.test(data.payUrl)) {
      activity("pay", `${data.number} · sent to the payment page`);
      window.location.assign(data.payUrl);
      return;
    }
    const q = new URLSearchParams({ n: data.number, pay: data.payment, total: data.total, ...(data.token ? { t: data.token } : {}) });
    router.push(`/checkout/done?${q}`);
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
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
              <input name="name" autoComplete="name" maxLength={120} className={input} value={f.name} onChange={(e) => patch({ name: e.target.value })} onBlur={() => (blur("name")(), keepContact())} {...invalidProps("name", errors.name)} />
              <ErrorText name="name" error={errors.name} />
            </Field>
            <div className="grid content-start gap-1.5 text-sm">
              <span className="font-semibold text-ink">Mobile</span>
              <PhoneInput
                name="phone"
                country={UAE}
                value={f.phone}
                onChange={(v) => patch({ phone: v })}
                onBlur={() => (blur("phone")(), keepContact())}
                error={errors.phone}
                inputClass={input}
              />
              <ErrorText name="phone" error={errors.phone} />
            </div>
            <Field label="Email" className="sm:col-span-2">
              <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} className={input} value={f.email} disabled={Boolean(signedIn)} onChange={(e) => patch({ email: e.target.value })} onBlur={() => (blur("email")(), keepContact())} {...invalidProps("email", errors.email)} />
              <ErrorText name="email" error={errors.email} />
            </Field>
            <Field label="Company (optional)">
              <input name="company" autoComplete="organization" maxLength={160} className={input} value={f.company} onChange={(e) => patch({ company: e.target.value })} onBlur={blur("company")} {...invalidProps("company", errors.company)} />
              <ErrorText name="company" error={errors.company} />
            </Field>
            <Field label="TRN (optional)" hint={errors.trn ? undefined : "For a tax invoice in your company's name"}>
              <input name="trn" inputMode="numeric" maxLength={20} placeholder="100…" className={input} value={f.trn} onChange={(e) => patch({ trn: e.target.value })} onBlur={blur("trn")} {...invalidProps("trn", errors.trn)} />
              <ErrorText name="trn" error={errors.trn} />
            </Field>
            {!signedIn && (
              <label className="flex items-start gap-2 text-xs text-muted-ink sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-brand-900"
                  checked={noReminders}
                  onChange={(e) => {
                    setNoReminders(e.target.checked);
                    cartNoReminders(e.target.checked);
                  }}
                />
                <span>
                  We keep your cart for you and may email you once if you do not finish your order. Tick here for no reminder emails.{" "}
                  <Link href="/privacy#shopping" target="_blank" className="font-semibold text-brand-800 hover:underline">
                    Privacy
                  </Link>
                </span>
              </label>
            )}
          </div>
        </Step>

        <Step n={2} title="Delivery">
          <div className="grid grid-cols-2 gap-2">
            {(["delivery", "pickup"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => patch({ delivery: d })}
                aria-pressed={f.delivery === d}
                className={cn("rounded-xl border px-3 py-2.5 text-left text-sm", f.delivery === d ? "border-brand-900 bg-surface-soft font-semibold text-ink" : "border-line text-muted-ink hover:border-brand-700")}
              >
                <span className="block">{d === "delivery" ? "Deliver to me" : "Collect from our office"}</span>
                <span className="text-xs font-normal text-muted-ink">{d === "pickup" || !rules_ ? "Free" : deliveryFee(rules_, total, "delivery", f.emirate) ? aed(deliveryFee(rules_, total, "delivery", f.emirate)) : "Free"}</span>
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
            <div className={cn("grid gap-3 sm:grid-cols-2", usingSaved && "hidden")}>
              <Field label="Emirate">
                <select name="emirate" className={input} value={f.emirate} onChange={(e) => patch({ emirate: e.target.value })}>
                  {EMIRATES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Area">
                <input name="area" maxLength={120} placeholder="Business Bay" className={input} value={f.area} onChange={(e) => patch({ area: e.target.value })} onBlur={blur("area")} {...invalidProps("area", errors.area)} />
                <ErrorText name="area" error={errors.area} />
              </Field>
              <Field label="Building, street, office or villa" className="sm:col-span-2">
                <input name="street" maxLength={200} autoComplete="street-address" className={input} value={f.street} onChange={(e) => patch({ street: e.target.value })} onBlur={blur("street")} {...invalidProps("street", errors.street)} />
                <ErrorText name="street" error={errors.street} />
              </Field>
            </div>
          ) : (
            <p className="text-sm text-muted-ink">We will call you when your order is ready to collect.</p>
          )}
          {store?.deliveryNote && <p className="text-xs text-muted-ink">{store.deliveryNote}</p>}
        </Step>

        <Step n={3} title="Payment">
          <div className="grid gap-2" role="radiogroup" aria-label="How you pay">
            {payments.map((p) => (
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
            <textarea name="notes" rows={2} maxLength={1000} className={`${input} h-auto py-2.5`} value={f.notes} onChange={(e) => patch({ notes: e.target.value })} onBlur={blur("notes")} placeholder="Delivery times, a PO number…" {...invalidProps("notes", errors.notes)} />
            <ErrorText name="notes" error={errors.notes} />
          </Field>
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => setF((x) => ({ ...x, website: e.target.value }))} />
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
        {offer && (
          <p className="flex items-start justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-sm text-brand-900">
            <span>
              <span className="font-semibold">Your offer: {offer.label}</span>
              <span className="block text-xs text-muted-ink">Until {new Date(offer.until).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </span>
            <button type="button" onClick={() => setOffer(null)} className="text-xs font-semibold text-brand-800 hover:text-brand-950">
              Remove
            </button>
          </p>
        )}
        {progress && <FreeDeliveryBar {...progress} />}
        <Totals goods={total} discount={discount ? { label: offer?.label ?? "Offer", amount: discount } : undefined} delivery={f.delivery === "pickup" ? "pickup" : rules_ || offer?.code === "free-delivery" ? fee : undefined} />
        {error && (error !== CHECK_FIELDS || hasErrors(errors)) && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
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
          policies, and to our{" "}
          <Link href="/privacy#shopping" target="_blank" className="font-semibold text-brand-800 hover:underline">
            privacy policy
          </Link>
          .
        </p>
        <Link href="/cart" className="text-center text-xs font-semibold text-brand-800 hover:text-brand-950">
          Edit cart
        </Link>
        <TrustNotes />
      </aside>
    </form>
  );
}
