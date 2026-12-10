"use client";

import { Building2, Check, Home, Plus } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { activity, cartAsked, cartContact, cartId, cartNoReminders, cartStage, newCartId, offerDiscount, setOffer, useOffer } from "@/lib/activity";
import { cart, cartTotal, useCart } from "@/lib/cart";
import { COUNTRIES, splitPhone, UAE, type Country } from "@/lib/countries";
import { deliveryFee, freeDeliveryProgress } from "@/lib/delivery";
import { locateCountry } from "@/lib/locate";
import { exportUnit } from "@/lib/price";
import { useStoreInfo, type Payment } from "@/lib/store-info";
import { cn } from "@/lib/utils";
import { focusFirst, fullPhone, hasErrors, invalidProps, rules, validate, type Errors, type Rule } from "@/lib/validate";
import { CartView } from "./cart-view";
import { EmailCode } from "./email-code";
import { aed, Field, FreeDeliveryBar, input, priceText, Totals, TrustNotes } from "./fields";
import { PLACING_MIN_MS, PlacingOrder } from "./placing-order";
import { checkSession, SIGNED_OUT } from "./session-watch";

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
type Delivery = "delivery" | "pickup" | "export";
const DELIVERY_LABEL: Record<Delivery, string> = { delivery: "Deliver in the UAE", pickup: "Collect from our office", export: "Outside the UAE" };
const ABROAD = COUNTRIES.filter((c) => c.code !== UAE.code);
/** The order form: the button in the summary beside it submits it. */
const FORM = "checkout";
type Form = {
  name: string;
  email: string;
  phone: string;
  company: string;
  trn: string;
  /** "" = not chosen yet: worked out from where they are. */
  delivery: Delivery | "";
  emirate: string;
  area: string;
  street: string;
  /** Outside the UAE: the country ("" = where they are), the city, and the cargo agent in Dubai if they have one. */
  country: string;
  city: string;
  agentName: string;
  agentPhone: string;
  agentAddress: string;
  payment: Payment;
  notes: string;
  website: string;
};

/**
 * One-page checkout, kept short (owner 2026-12-10: the emailed code before ordering cost orders). No account needed:
 * name, mobile and email, then delivery (emirate and one address line, a saved address in one tap, collection, or
 * outside the UAE) and how to pay. Company/TRN and notes stay behind a link until wanted. Signing in is optional
 * ("Sign in" opens the emailed-code step in place, email-code.tsx) and fills in saved details. The email and mobile go
 * to the cart the moment they are valid, so sales can call a shopper who stops (Website › Abandoned carts).
 * Outside the UAE: no VAT, no delivery charge, handed to the buyer's cargo agent in Dubai, paid after they inspect it.
 * The country, the phone code and that choice start from where the shopper is (lib/locate.ts). Every field is checked
 * with the site's rules (lib/validate.ts) and says what is wrong right under it. On phones a bar at the bottom keeps
 * the total and "Place order" in reach. Placing the order shows the "placing your order" screen for a moment.
 */
export function CheckoutForm({ whatsapp = "" }: { whatsapp?: string }) {
  const router = useRouter();
  const items = useCart();
  const store = useStoreInfo();
  const formRef = useRef<HTMLFormElement>(null);
  /** The signed-in email, null = not signed in, undefined = still asking. */
  const [signedIn, setSignedIn] = useState<string | null | undefined>(undefined);
  const [located, setLocated] = useState<Country | null>(null);
  const [code, setCode] = useState<Country | null>(null);
  const [f, setF] = useState<Form>({ name: "", email: "", phone: "", company: "", trn: "", delivery: "", emirate: "Dubai", area: "", street: "", country: "", city: "", agentName: "", agentPhone: "", agentAddress: "", payment: "request", notes: "", website: "" });
  const [noReminders, setNoReminders] = useState(false);
  const [errors, setErrors] = useState<Errors<keyof Form>>({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [book, setBook] = useState<Saved[]>([]);
  const [picked, setPicked] = useState<string>("new");
  /** The optional sign-in step is open (it takes the form's place until done or closed). */
  const [signingIn, setSigningIn] = useState(false);
  const [showBiz, setShowBiz] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const offer = useOffer();
  const typedEmail = useRef("");
  const typed = useRef(f);
  useEffect(() => {
    typed.current = f;
  }, [f]);

  const phoneCountry = code ?? located ?? UAE;
  const phone = fullPhone(phoneCountry, f.phone);
  // a UAE number means a UAE buyer, whatever their connection says (a VPN)
  const delivery: Delivery = f.delivery || (book.length || !located || located.code === UAE.code || phone.startsWith("+971") ? "delivery" : "export");
  const abroad = delivery === "export";
  const country = f.country || (located && located.code !== UAE.code ? located.code : "");
  const canSignIn = !signedIn && store?.signIn !== false;
  const gated = canSignIn && signingIn;
  const usingSaved = book.length > 0 && picked !== "new";
  /** The rules for the fields on screen now (the address only for a delivery). */
  const fieldRules = (): Partial<Record<keyof Form, Rule>> => ({
    name: rules.name,
    ...(signedIn ? {} : { email: rules.email }),
    phone: rules.phone(phoneCountry),
    company: rules.text("the company name", 0, 160),
    ...(abroad
      ? {
          country: rules.oneOf(ABROAD.map((c) => c.code), "Please choose your country"),
          city: rules.text("your city", 2, 120),
          agentName: rules.text("the agent's name", 0, 120),
          agentPhone: rules.phone(UAE, true),
          agentAddress: rules.text("the agent's address", 0, 300),
        }
      : { trn: rules.trn }),
    ...(delivery === "delivery" && !usingSaved ? { street: rules.text("the address (area and building)", 3, 200) } : {}),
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
    cartContact({ name: f.name.trim() }, true);
    const email = f.email.trim().toLowerCase();
    if (!signedIn && !rules.email(email) && email !== typedEmail.current) {
      typedEmail.current = email;
      activity("email_typed", email);
    }
  };
  // sales see an email or a mobile a moment after it is right, without waiting for a button
  const goodEmail = rules.email(f.email) ? "" : f.email.trim();
  const goodPhone = rules.phone(phoneCountry)(f.phone) ? "" : phone;
  useEffect(() => {
    if (goodEmail || goodPhone) cartContact({ ...(goodEmail ? { email: goodEmail } : {}), ...(goodPhone ? { phone: goodPhone } : {}) });
  }, [goodEmail, goodPhone]);
  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    cartStage("checkout");
    activity("checkout", "Opened the checkout");
  }, [hasItems]);

  useEffect(() => {
    void locateCountry().then(setLocated);
  }, []);

  const loadAccount = useCallback(() => {
    fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        const c = a?.customer;
        if (!c) return setSignedIn(null);
        setSignedIn(c.email);
        cartContact({ email: c.email, name: c.name ?? "", phone: c.phone ?? "" }, true);
        const saved: Saved[] = (c.addresses ?? []).filter((a: Saved) => a.emirate);
        const d = saved.find((a) => a.isDefault) ?? saved[0];
        setBook(saved);
        const had = c.phone ? splitPhone(c.phone) : null;
        // what was typed before signing in (or before the sign-in ended) wins over what is saved
        const now = typed.current;
        if (d && !now.area && !now.street) setPicked(d.id);
        if (had && !now.phone) setCode(had.country);
        setF((x) => {
          // a saved address keeps its two parts; otherwise one address line
          const address = x.area || x.street ? {} : d ? { emirate: d.emirate, area: d.area, street: d.street } : { emirate: c.address?.emirate || x.emirate, area: "", street: [c.address?.street, c.address?.area].filter(Boolean).join(", ") };
          return { ...x, ...address, name: x.name || c.name, email: c.email, phone: x.phone || (had?.national ?? ""), company: x.company || c.company, trn: x.trn || c.trn };
        });
      })
      .catch(() => setSignedIn(null));
  }, []);
  useEffect(loadAccount, [loadAccount]);
  // the sign-in ran out while the page was open: they can still order as they are, with what they typed
  useEffect(() => {
    const out = () => {
      setSignedIn(null);
      setError("You were signed out. You can still place your order: please check your email address.");
    };
    window.addEventListener(SIGNED_OUT, out);
    return () => window.removeEventListener(SIGNED_OUT, out);
  }, []);

  const pick = (a: Saved | null) => {
    setPicked(a ? a.id : "new");
    patch(a ? { emirate: a.emirate, area: a.area, street: a.street } : { area: "", street: "" });
  };
  if (!items.length && !sending) return <CartView />;
  const pct = Number(offer?.code) || 0;
  const unit = (price: string) => (abroad ? exportUnit(price) : Number(price));
  const total = abroad ? items.reduce((s, i) => s + Math.round(exportUnit(i.price) * 100) * i.qty, 0) / 100 : cartTotal(items);
  // the ways to pay the store offers; one no longer offered falls back
  const payments = store?.payments ?? ["request"];
  const payment: Payment = payments.includes(f.payment) ? f.payment : (payments[0] ?? "request");
  const rules_ = store?.delivery;
  // what delivery in the UAE costs, also shown on its button while another choice is picked
  const uaeFee = offer?.code === "free-delivery" ? 0 : deliveryFee(rules_, cartTotal(items), "delivery", f.emirate);
  const fee = delivery === "delivery" ? uaeFee : 0;
  const discount = abroad ? Math.round((total - items.reduce((s, i) => s + exportUnit(i.price, pct) * i.qty, 0)) * 100) / 100 : offerDiscount(items, offer);
  const progress = delivery === "delivery" && offer?.code !== "free-delivery" ? freeDeliveryProgress(rules_, total, f.emirate) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const found = validate({ ...f, country } as unknown as Record<keyof Form, string>, fieldRules());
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
        phone,
        company: f.company.trim(),
        trn: abroad ? "" : f.trn.replace(/[\s-]/g, ""),
        delivery,
        address: abroad
          ? { emirate: "", area: f.city.trim(), street: "", country, agent: { name: f.agentName.trim(), phone: fullPhone(UAE, f.agentPhone), address: f.agentAddress.trim() } }
          : delivery === "delivery"
            ? { emirate: f.emirate, area: f.area.trim(), street: f.street.trim() }
            : { emirate: "", area: "", street: "" },
        payment: abroad ? "cod" : payment,
        notes: f.notes.trim(),
        website: f.website,
        cartKey: cartId(),
        ...(offer ? { offer: offer.token } : {}),
      }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setSending(false);
      // an older portal still asking for a sign-in: the code step opens, and the form after it as it was
      if (res?.status === 401) {
        setSignedIn(null);
        setSigningIn(true);
        void checkSession();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return setError("Please sign in to place your order: what you typed is kept.");
      }
      // the reminder offer has ended or was used: it comes off, and the shopper sees the full total before trying again
      if (offer && res?.status === 409 && /offer/i.test(data?.error ?? "")) setOffer(null);
      return setError(res ? (data?.error ?? "We could not place the order. Please try again or call us.") : "We could not reach the shop. Check your connection and try again.");
    }
    activity("order", `${data.number} · AED ${data.total} · ${abroad ? "Export, paid after inspection" : PAY_LABEL[payment].title}${offer ? ` · ${offer.label}` : ""}`);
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
    const q = new URLSearchParams({ n: data.number, pay: data.payment, total: data.total, ...(abroad ? { d: "export" } : {}), ...(data.token ? { t: data.token } : {}) });
    router.push(`/checkout/done?${q}`);
  };

  const wa = whatsapp.replace(/\D/g, "");
  const waOrder = `Hi Zeronix, I would like to order:\n${items.map((i) => `${i.qty} x ${i.name}`).join("\n")}\nTotal ${aed(total - discount + fee)}${abroad ? " without VAT (export)" : ""}${goodEmail ? `\nMy email: ${goodEmail}` : ""}`;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {sending && <PlacingOrder card={!abroad && payment === "card"} />}
      {signedIn === undefined || !located ? (
        <div role="status" aria-label="Loading" className="h-80 animate-pulse rounded-2xl border border-line/70 bg-surface-soft" />
      ) : gated ? (
        <section className="grid gap-4 rounded-2xl border border-line/70 bg-panel p-4 sm:p-6">
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <EmailCode
            title="Sign in"
            intro="For your saved addresses and orders. No password: we email you a 6-digit code."
            email={f.email}
            onEmail={(v) => patch({ email: v })}
            onAsked={cartAsked}
            onDone={() => (setError(""), setSigningIn(false), loadAccount())}
            help={<p className="text-xs text-muted-ink">No code? Check your spam folder, or go back and order without signing in.</p>}
          />
          <button type="button" onClick={() => (setSigningIn(false), setError(""))} className="justify-self-start text-sm font-semibold text-brand-800 hover:text-brand-950">
            ← Back to checkout, no account needed
          </button>
        </section>
      ) : (
      <form id={FORM} ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        <Step
          n={1}
          title="Your details"
          aside={
            signedIn ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-brand-900">
                <Check className="size-3.5" /> Signed in as {signedIn}
              </span>
            ) : canSignIn ? (
              <span className="text-xs text-muted-ink">
                No account needed ·{" "}
                <button type="button" onClick={() => (setSigningIn(true), setError(""), window.scrollTo({ top: 0, behavior: "smooth" }))} className="font-semibold text-brand-800 hover:text-brand-950">
                  Sign in
                </button>
              </span>
            ) : null
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <input name="name" autoComplete="name" maxLength={120} className={input} value={f.name} onChange={(e) => patch({ name: e.target.value })} onBlur={() => (blur("name")(), keepContact())} {...invalidProps("name", errors.name)} />
              <ErrorText name="name" error={errors.name} />
            </Field>
            <div className="grid content-start gap-1.5 text-sm">
              <span className="font-semibold text-ink">{abroad ? "Mobile (WhatsApp)" : "Mobile"}</span>
              <PhoneInput
                name="phone"
                country={phoneCountry}
                onCountry={(c) => (setCode(c), setErrors((x) => ({ ...x, phone: undefined })))}
                value={f.phone}
                onChange={(v) => patch({ phone: v })}
                onBlur={() => (blur("phone")(), keepContact())}
                error={errors.phone}
                inputClass={input}
              />
              <ErrorText name="phone" error={errors.phone} />
            </div>
            <Field label="Email" hint={signedIn || errors.email ? undefined : "For your order confirmation"} className="sm:col-span-2">
              <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} className={input} value={f.email} disabled={Boolean(signedIn)} onChange={(e) => patch({ email: e.target.value })} onBlur={() => (blur("email")(), keepContact())} {...invalidProps("email", errors.email)} />
              <ErrorText name="email" error={errors.email} />
            </Field>
            {showBiz || f.company || f.trn || errors.company || errors.trn ? (
              <>
                <Field label="Company (optional)">
                  <input name="company" autoComplete="organization" maxLength={160} className={input} value={f.company} onChange={(e) => patch({ company: e.target.value })} onBlur={blur("company")} {...invalidProps("company", errors.company)} />
                  <ErrorText name="company" error={errors.company} />
                </Field>
                {!abroad && (
                  <Field label="TRN (optional)" hint={errors.trn ? undefined : "For a tax invoice in your company's name"}>
                    <input name="trn" inputMode="numeric" maxLength={20} placeholder="100…" className={input} value={f.trn} onChange={(e) => patch({ trn: e.target.value })} onBlur={blur("trn")} {...invalidProps("trn", errors.trn)} />
                    <ErrorText name="trn" error={errors.trn} />
                  </Field>
                )}
              </>
            ) : (
              <button type="button" onClick={() => setShowBiz(true)} className="inline-flex items-center gap-1 justify-self-start text-sm font-semibold text-brand-800 hover:text-brand-950 sm:col-span-2">
                <Plus className="size-4" /> {abroad ? "Add a company name" : "Add company name and TRN (for a tax invoice)"}
              </button>
            )}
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
                  We may contact you about this order, and remind you once if you do not finish. Tick for no reminder emails.{" "}
                  <Link href="/privacy#shopping" target="_blank" className="font-semibold text-brand-800 hover:underline">
                    Privacy
                  </Link>
                </span>
              </label>
            )}
          </div>
        </Step>

        <Step n={2} title="Delivery">
          <div className="grid gap-2 sm:grid-cols-3">
            {(["delivery", "pickup", "export"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => (patch({ delivery: d }), setErrors({}))}
                aria-pressed={delivery === d}
                className={cn("rounded-xl border px-3 py-2.5 text-left text-sm", delivery === d ? "border-brand-900 bg-surface-soft font-semibold text-ink" : "border-line text-muted-ink hover:border-brand-700")}
              >
                <span className="block">{DELIVERY_LABEL[d]}</span>
                <span className="text-xs font-normal text-muted-ink">{d === "export" ? "No VAT, no delivery charge" : d === "delivery" && rules_ && uaeFee ? aed(uaeFee) : "Free"}</span>
              </button>
            ))}
          </div>
          {delivery === "delivery" && book.length > 0 && (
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
          {abroad ? (
            <>
              <p className="text-sm text-muted-ink">
                We deliver to your cargo agent in Dubai, and they ship to you. Shipping from Dubai is between you and your agent.
                {wa && (
                  <>
                    {" "}
                    Country not listed?{" "}
                    <a href={`https://wa.me/${wa}?text=${encodeURIComponent(waOrder)}`} target="_blank" rel="noreferrer" className="font-semibold text-brand-800 hover:underline">
                      Order on WhatsApp
                    </a>
                    .
                  </>
                )}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Country">
                  <select name="country" className={input} value={country} onChange={(e) => patch({ country: e.target.value })} {...invalidProps("country", errors.country)}>
                    <option value="">Choose your country</option>
                    {ABROAD.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ErrorText name="country" error={errors.country} />
                </Field>
                <Field label="City">
                  <input name="city" maxLength={120} autoComplete="address-level2" className={input} value={f.city} onChange={(e) => patch({ city: e.target.value })} onBlur={blur("city")} {...invalidProps("city", errors.city)} />
                  <ErrorText name="city" error={errors.city} />
                </Field>
              </div>
              <p className="text-sm">
                <b className="font-semibold text-ink">Your cargo agent in Dubai (optional)</b>
                <span className="block text-xs text-muted-ink">You can also send us these on WhatsApp later.</span>
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Agent name">
                  <input name="agentName" maxLength={120} className={input} value={f.agentName} onChange={(e) => patch({ agentName: e.target.value })} onBlur={blur("agentName")} {...invalidProps("agentName", errors.agentName)} />
                  <ErrorText name="agentName" error={errors.agentName} />
                </Field>
                <div className="grid content-start gap-1.5 text-sm">
                  <span className="font-semibold text-ink">Agent phone</span>
                  <PhoneInput name="agentPhone" country={UAE} value={f.agentPhone} onChange={(v) => patch({ agentPhone: v })} onBlur={blur("agentPhone")} error={errors.agentPhone} inputClass={input} />
                  <ErrorText name="agentPhone" error={errors.agentPhone} />
                </div>
                <Field label="Agent address in Dubai" className="sm:col-span-2">
                  <input name="agentAddress" maxLength={300} placeholder="Warehouse, street, Deira" className={input} value={f.agentAddress} onChange={(e) => patch({ agentAddress: e.target.value })} onBlur={blur("agentAddress")} {...invalidProps("agentAddress", errors.agentAddress)} />
                  <ErrorText name="agentAddress" error={errors.agentAddress} />
                </Field>
              </div>
            </>
          ) : delivery === "delivery" ? (
            <div className={cn("grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]", usingSaved && "hidden")}>
              <Field label="Emirate">
                <select name="emirate" className={input} value={f.emirate} onChange={(e) => patch({ emirate: e.target.value })}>
                  {EMIRATES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Address">
                <input name="street" maxLength={200} autoComplete="street-address" placeholder="Area, building, office or villa" className={input} value={f.street} onChange={(e) => patch({ street: e.target.value, area: "" })} onBlur={blur("street")} {...invalidProps("street", errors.street)} />
                <ErrorText name="street" error={errors.street} />
              </Field>
            </div>
          ) : (
            <p className="text-sm text-muted-ink">We will call you when your order is ready to collect.</p>
          )}
          {!abroad && store?.deliveryNote && <p className="text-xs text-muted-ink">{store.deliveryNote}</p>}
        </Step>

        <Step n={3} title="Payment">
          {abroad && (
            <div className="rounded-xl border border-brand-900 bg-surface-soft px-3 py-2.5 text-sm">
              <b className="block font-semibold text-ink">Pay after inspection at your cargo agent</b>
              <span className="text-xs text-muted-ink">We send you photos of your items on WhatsApp and deliver to your agent. They inspect the goods, then you pay.</span>
            </div>
          )}
          <div className={cn("grid gap-2", abroad && "hidden")} role="radiogroup" aria-label="How you pay">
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
          {showNotes || f.notes || errors.notes ? (
            <Field label="Notes (optional)">
              <textarea name="notes" rows={2} maxLength={1000} autoFocus={showNotes && !f.notes} className={`${input} h-auto py-2.5`} value={f.notes} onChange={(e) => patch({ notes: e.target.value })} onBlur={blur("notes")} placeholder={abroad ? "Plug type, a PO number…" : "Delivery times, a PO number…"} {...invalidProps("notes", errors.notes)} />
              <ErrorText name="notes" error={errors.notes} />
            </Field>
          ) : (
            <button type="button" onClick={() => setShowNotes(true)} className="inline-flex items-center gap-1 justify-self-start text-sm font-semibold text-brand-800 hover:text-brand-950">
              <Plus className="size-4" /> Add a note (delivery time, PO number)
            </button>
          )}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => setF((x) => ({ ...x, website: e.target.value }))} />
        </Step>
      </form>
      )}

      <aside className="grid gap-3 rounded-2xl border border-line/70 bg-panel p-4 sm:p-5 lg:sticky lg:top-16">
        <h2 className="font-heading text-base font-semibold text-ink">Your order</h2>
        <ul className="grid gap-2">
          {items.map((i) => (
            <li key={i.slug} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
              <span className="relative size-12 overflow-hidden rounded-inner border border-line/60 bg-panel">{i.image && <Image src={i.image} alt="" fill sizes="48px" className="object-contain p-0.5" />}</span>
              <span className="line-clamp-2 leading-snug">
                <span className="font-semibold tabular-nums">{i.qty} ×</span> {i.name}
              </span>
              <span className="tabular-nums">{priceText((unit(i.price) * i.qty).toFixed(2))}</span>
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
        <Totals abroad={abroad} goods={total} discount={discount ? { label: offer?.label ?? "Offer", amount: discount } : undefined} delivery={delivery === "pickup" ? "pickup" : abroad ? 0 : rules_ || offer?.code === "free-delivery" ? fee : undefined} />
        {!gated && error && (error !== CHECK_FIELDS || hasErrors(errors)) && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        {gated ? (
          <button type="button" onClick={() => (setSigningIn(false), setError(""))} className="inline-flex h-12 items-center justify-center rounded-lg border border-brand-900 px-6 text-[0.9375rem] font-semibold text-brand-900 transition-colors hover:bg-surface">
            Order without signing in
          </button>
        ) : (
        <button type="submit" form={FORM} disabled={sending} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-6 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
          {!abroad && payment === "card" ? (sending ? "Opening secure payment…" : "Pay now") : sending ? "Placing your order…" : "Place order"}
        </button>
        )}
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
        <TrustNotes abroad={abroad} />
      </aside>

      {/* phones and tablets: the total and the button always in reach (the tab bar is hidden on the checkout) */}
      {!gated && signedIn !== undefined && located && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <p className="min-w-0 flex-1 leading-tight">
              <span className="block text-base font-bold text-ink tabular-nums">{aed(total - discount + fee)}</span>
              <span className="block text-[0.6875rem] text-muted-ink">{abroad ? "Export, VAT 0%" : delivery === "delivery" && fee ? "Incl. VAT and delivery" : "Incl. VAT"}</span>
            </p>
            <button type="submit" form={FORM} disabled={sending} className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-900 px-6 text-sm font-semibold whitespace-nowrap text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
              {!abroad && payment === "card" ? "Pay now" : sending ? "Placing…" : "Place order"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
