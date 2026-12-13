"use client";

import { Globe2, MessageCircle } from "lucide-react";
import { SafeImage as Image } from "@/components/brand/safe-image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { activity, cartContact, cartStage, newCartId } from "@/lib/activity";
import { cart, cartTotal, useCart } from "@/lib/cart";
import { COUNTRIES, splitPhone, UAE, type Country } from "@/lib/countries";
import { deliverTo, useDeliveryCountry } from "@/lib/delivery-country";
import { gaEvent } from "@/lib/ga";
import { firstTouch, sessionUtm, track } from "@/lib/track";
import { cn } from "@/lib/utils";
import { focusFirst, fullPhone, hasErrors, invalidProps, rules, validate, type Errors, type Rule } from "@/lib/validate";
import { CartView } from "./cart-view";
import { aed, Field, input, priceText, RequestTotals } from "./fields";

/**
 * The checkout when delivering outside the UAE (owner 2026-12-13): an order request, never a payment. Name, contact,
 * destination and how the goods should travel; the portal prices every item again, stores the request once (the
 * requestKey survives double clicks and retries) and our export team sends a quotation from the CRM. The cart is cleared
 * only after the request is stored. Choosing the UAE as the country switches back to the normal checkout.
 */

export const REQUEST_DONE = "zx-request-done";
const KEY = "zx-request-key";

type Shipping = "zeronix" | "agent" | "collect" | "discuss";
const SHIPPING: { key: Shipping; label: string; hint: string }[] = [
  { key: "zeronix", label: "Zeronix arranges international shipping", hint: "We quote the freight to your door or nearest port." },
  { key: "agent", label: "My own cargo agent in Dubai", hint: "We deliver to your forwarder in Dubai." },
  { key: "collect", label: "I collect from Zeronix in Dubai", hint: "You or someone you send picks the order up." },
  { key: "discuss", label: "Discuss with the sales team", hint: "Not sure yet? We talk it through with you." },
];

type Form = {
  name: string;
  customerType: "individual" | "business";
  company: string;
  email: string;
  phone: string;
  whatsapp: string;
  city: string;
  address: string;
  postalCode: string;
  taxNumber: string;
  notes: string;
  shipping: Shipping;
  agentCompany: string;
  agentContact: string;
  agentPhone: string;
  agentAddress: string;
  website: string;
};

const DESTINATIONS = COUNTRIES.filter((c) => c.code !== "AE");

function requestKey(): string {
  try {
    const had = sessionStorage.getItem(KEY);
    if (had) return had;
    const k = crypto.randomUUID();
    sessionStorage.setItem(KEY, k);
    return k;
  } catch {
    return crypto.randomUUID();
  }
}

export function RequestForm({ whatsapp = "" }: { whatsapp?: string }) {
  const router = useRouter();
  const items = useCart();
  const country = useDeliveryCountry();
  const formRef = useRef<HTMLFormElement>(null);
  // the phone codes follow the destination until the shopper picks one
  const [phonePick, setPhoneCountry] = useState<Country | null>(null);
  const [waPick, setWaCountry] = useState<Country | null>(null);
  const phoneCountry = phonePick ?? country;
  const waCountry = waPick ?? country;
  const [f, setF] = useState<Form>({ name: "", customerType: "individual", company: "", email: "", phone: "", whatsapp: "", city: "", address: "", postalCode: "", taxNumber: "", notes: "", shipping: "zeronix", agentCompany: "", agentContact: "", agentPhone: "", agentAddress: "", website: "" });
  const [errors, setErrors] = useState<Errors<keyof Form>>({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const patch = (p: Partial<Form>) => {
    setF((x) => ({ ...x, ...p }));
    setErrors((x) => ({ ...x, ...Object.fromEntries(Object.keys(p).map((k) => [k, undefined])) }));
  };

  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    cartStage("checkout");
    activity("checkout", `Opened the order request (${country.name})`);
    track("international_checkout_started", country.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasItems]);

  // a signed-in customer's details fill in; what was typed wins
  useEffect(() => {
    fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        const c = a?.customer;
        if (!c) return;
        const had = c.phone ? splitPhone(c.phone) : null;
        if (had) setPhoneCountry(had.country);
        setF((x) => ({ ...x, name: x.name || c.name || "", email: x.email || c.email, phone: x.phone || had?.national || "", company: x.company || c.company || "", customerType: c.company ? "business" : x.customerType }));
      })
      .catch(() => {});
  }, []);

  const phone = fullPhone(phoneCountry, f.phone);
  const goodEmail = rules.email(f.email) ? "" : f.email.trim();
  const goodPhone = rules.phone(phoneCountry)(f.phone) ? "" : phone;
  useEffect(() => {
    if (goodEmail || goodPhone) cartContact({ ...(goodEmail ? { email: goodEmail } : {}), ...(goodPhone ? { phone: goodPhone } : {}) });
  }, [goodEmail, goodPhone]);

  if (!items.length && !sending) return <CartView whatsapp={whatsapp} />;
  const total = cartTotal(items);
  const business = f.customerType === "business";

  const fieldRules = (): Partial<Record<keyof Form, Rule>> => ({
    name: rules.name,
    email: rules.email,
    phone: rules.phone(phoneCountry),
    whatsapp: rules.phone(waCountry, true),
    city: rules.required("Please enter the destination city"),
    company: business ? rules.required("Please enter the company name") : rules.text("the company name", 0, 160),
    notes: rules.text("your notes", 0, 3000),
  });
  const blur = (k: keyof Form) => () => {
    const r = fieldRules()[k];
    if (r && String(f[k]).trim()) setErrors((x) => ({ ...x, [k]: r(String(f[k])) }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    const found = validate(f as unknown as Record<keyof Form, string>, fieldRules());
    setErrors(found);
    if (hasErrors(found)) {
      setError("Please check the fields marked in red.");
      requestAnimationFrame(() => focusFirst(formRef.current, found));
      return;
    }
    setSending(true);
    const first = firstTouch();
    const now = sessionUtm();
    const res = await fetch("/api/order-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: f.name.trim(),
        company: f.company.trim(),
        email: f.email.trim(),
        phone,
        users: null,
        budget: "",
        timeline: "",
        notes: f.notes.trim(),
        industry: "",
        items: items.map((i) => ({ slug: i.slug, name: i.name, qty: i.qty })),
        sourcePage: "/checkout",
        cta: "Submit order request",
        utm: Object.keys(now).length ? now : (first?.utm ?? {}),
        landingPath: first?.path ?? "",
        firstReferrer: first?.ref ?? "",
        visitorKey: "",
        requestKey: requestKey(),
        export: {
          country: country.code,
          city: f.city.trim(),
          address: f.address.trim(),
          postalCode: f.postalCode.trim(),
          customerType: f.customerType,
          whatsapp: f.whatsapp.trim() ? fullPhone(waCountry, f.whatsapp) : "",
          taxNumber: business ? f.taxNumber.trim() : "",
          shipping: f.shipping,
          agent: f.shipping === "agent" ? { company: f.agentCompany.trim(), contact: f.agentContact.trim(), phone: f.agentPhone.trim(), address: f.agentAddress.trim() } : { company: "", contact: "", phone: "", address: "" },
        },
        website: f.website,
      }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok || !data?.reference) {
      setSending(false);
      return setError(res ? (data?.error ?? "We could not send your request. Please try again or chat with us.") : "We could not reach the shop. Check your connection and try again.");
    }
    activity("order", `Order request ${data.reference} · ${country.name} · est. AED ${total.toFixed(2)}`);
    track("international_order_request_submitted", country.code);
    gaEvent("generate_lead", { form_name: "international_order_request" });
    try {
      sessionStorage.setItem(REQUEST_DONE, JSON.stringify(data));
      sessionStorage.removeItem(KEY);
    } catch {
      /* the done page then shows only the thank-you */
    }
    cart.clear();
    newCartId();
    router.push("/checkout/request-done");
  };

  const wa = whatsapp.replace(/\D/g, "");
  const waText = `Hi Zeronix, I would like an export quotation for ${country.name}:\n${items.map((i) => `${i.qty} x ${i.name}`).join("\n")}`;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        <div className="flex gap-3 rounded-2xl border border-brand-700/30 bg-surface-soft p-4 text-sm text-ink">
          <Globe2 className="mt-0.5 size-5 shrink-0 text-brand-800" />
          <p>
            <b className="font-semibold">International orders are handled by our export sales team.</b> Submit your order request and we will confirm product availability, export pricing, shipping options, taxes and delivery terms. No payment is required to submit your order request.
          </p>
        </div>

        <Section title="Your details">
          <div className="flex gap-2" role="radiogroup" aria-label="Customer type">
            {(["individual", "business"] as const).map((t) => (
              <label key={t} className={cn("flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold", f.customerType === t ? "border-brand-900 bg-surface-soft text-brand-900" : "border-line text-ink hover:border-brand-700")}>
                <input type="radio" name="customerType" className="sr-only" checked={f.customerType === t} onChange={() => patch({ customerType: t })} />
                {t === "individual" ? "Individual" : "Business"}
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <input name="name" autoComplete="name" maxLength={120} className={input} value={f.name} onChange={(e) => patch({ name: e.target.value })} onBlur={blur("name")} {...invalidProps("name", errors.name)} />
              <ErrorText name="name" error={errors.name} />
            </Field>
            <Field label={business ? "Company name" : "Company (optional)"}>
              <input name="company" autoComplete="organization" maxLength={160} className={input} value={f.company} onChange={(e) => patch({ company: e.target.value })} onBlur={blur("company")} {...invalidProps("company", errors.company)} />
              <ErrorText name="company" error={errors.company} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} className={input} value={f.email} onChange={(e) => patch({ email: e.target.value })} onBlur={blur("email")} {...invalidProps("email", errors.email)} />
              <ErrorText name="email" error={errors.email} />
            </Field>
            <div className="grid content-start gap-1.5 text-sm">
              <span className="font-semibold text-ink">Phone</span>
              <PhoneInput name="phone" country={phoneCountry} onCountry={setPhoneCountry} value={f.phone} onChange={(v) => patch({ phone: v })} onBlur={blur("phone")} error={errors.phone} inputClass={input} />
              <ErrorText name="phone" error={errors.phone} />
            </div>
            <div className="grid content-start gap-1.5 text-sm">
              <span className="font-semibold text-ink">WhatsApp (if different)</span>
              <PhoneInput name="whatsapp" country={waCountry} onCountry={setWaCountry} value={f.whatsapp} onChange={(v) => patch({ whatsapp: v })} onBlur={blur("whatsapp")} error={errors.whatsapp} inputClass={input} />
              <ErrorText name="whatsapp" error={errors.whatsapp} />
            </div>
            {business && (
              <Field label="Tax or registration number (optional)">
                <input name="taxNumber" maxLength={40} className={input} value={f.taxNumber} onChange={(e) => patch({ taxNumber: e.target.value })} />
              </Field>
            )}
          </div>
        </Section>

        <Section title="Destination">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Country" hint="Delivering in the UAE? Choose United Arab Emirates to order and pay online.">
              <select name="country" className={input} value={country.code} onChange={(e) => deliverTo.set(e.target.value, "manual")}>
                <option value={UAE.code}>{UAE.name} (order online)</option>
                {DESTINATIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="City">
              <input name="city" autoComplete="address-level2" maxLength={120} className={input} value={f.city} onChange={(e) => patch({ city: e.target.value })} onBlur={blur("city")} {...invalidProps("city", errors.city)} />
              <ErrorText name="city" error={errors.city} />
            </Field>
            <Field label="Address (optional)" className="sm:col-span-2">
              <input name="address" autoComplete="street-address" maxLength={300} className={input} value={f.address} onChange={(e) => patch({ address: e.target.value })} />
            </Field>
            <Field label="Postal code (optional)">
              <input name="postalCode" autoComplete="postal-code" maxLength={20} className={input} value={f.postalCode} onChange={(e) => patch({ postalCode: e.target.value })} />
            </Field>
          </div>
        </Section>

        <Section title="Shipping preference">
          <div className="grid gap-2" role="radiogroup" aria-label="Shipping preference">
            {SHIPPING.map((s) => (
              <label key={s.key} className={cn("flex cursor-pointer gap-3 rounded-xl border px-3 py-2.5 text-sm", f.shipping === s.key ? "border-brand-900 bg-surface-soft" : "border-line hover:border-brand-700")}>
                <input type="radio" name="shipping" className="mt-1 accent-brand-900" checked={f.shipping === s.key} onChange={() => patch({ shipping: s.key })} />
                <span>
                  <span className="block font-semibold text-ink">{s.label}</span>
                  <span className="block text-xs text-muted-ink">{s.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {f.shipping === "agent" && (
            <div className="grid gap-3 rounded-xl border border-line/70 p-3 sm:grid-cols-2">
              <Field label="Agent company (optional)">
                <input name="agentCompany" maxLength={160} className={input} value={f.agentCompany} onChange={(e) => patch({ agentCompany: e.target.value })} />
              </Field>
              <Field label="Contact person (optional)">
                <input name="agentContact" maxLength={120} className={input} value={f.agentContact} onChange={(e) => patch({ agentContact: e.target.value })} />
              </Field>
              <Field label="Agent phone (optional)">
                <input name="agentPhone" type="tel" maxLength={40} className={input} value={f.agentPhone} onChange={(e) => patch({ agentPhone: e.target.value })} />
              </Field>
              <Field label="Agent address in the UAE (optional)">
                <input name="agentAddress" maxLength={300} className={input} value={f.agentAddress} onChange={(e) => patch({ agentAddress: e.target.value })} />
              </Field>
            </div>
          )}
          <Field label="Notes (optional)">
            <textarea name="notes" rows={3} maxLength={3000} className={cn(input, "h-auto py-2.5")} value={f.notes} onChange={(e) => patch({ notes: e.target.value })} {...invalidProps("notes", errors.notes)} />
            <ErrorText name="notes" error={errors.notes} />
          </Field>
        </Section>

        {/* bots fill this; people never see it */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={f.website} onChange={(e) => patch({ website: e.target.value })} />

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <div className="grid gap-1.5 lg:hidden">
          <SubmitButton sending={sending} />
        </div>
      </form>

      <aside className="grid gap-4 rounded-card border border-line/70 bg-panel p-4 lg:sticky lg:top-16">
        <h2 className="text-base font-semibold text-ink">Order request summary</h2>
        <ul className="grid gap-2.5">
          {items.map((i) => (
            <li key={i.slug} className="flex gap-3 text-sm">
              <span className="relative size-12 shrink-0 overflow-hidden rounded-md border border-line/60 bg-panel">{i.image && <Image src={i.image} alt="" fill sizes="48px" className="object-contain p-1" />}</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 leading-snug text-ink">{i.name}</span>
                <span className="text-xs text-muted-ink tabular-nums">
                  {i.qty} × {priceText(i.price)}
                </span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{aed(Number(i.price) * i.qty)}</span>
            </li>
          ))}
        </ul>
        <RequestTotals goods={total} />
        <div className="hidden gap-1.5 lg:grid">
          <SubmitButton sending={sending} onClick={() => formRef.current?.requestSubmit()} />
        </div>
        {wa && (
          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer" data-track="request-whatsapp" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold text-ink transition-colors hover:border-brand-700 hover:bg-surface">
            <MessageCircle className="size-4 text-[#1a9e4b]" /> Ask the export team on WhatsApp
          </a>
        )}
      </aside>
    </div>
  );

}

/** Inside the form it submits it; in the summary beside the form it asks the form to submit. */
function SubmitButton({ sending, onClick }: { sending: boolean; onClick?: () => void }) {
  return (
    <>
      <button
        type={onClick ? "button" : "submit"}
        onClick={onClick}
        disabled={sending}
        data-track="order-request-submit"
        className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-5 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60"
      >
        {sending ? "Sending your request…" : "Submit order request"}
      </button>
      <p className="text-center text-xs text-muted-ink">No payment required. Our sales team will contact you with a confirmed quotation, including shipping options.</p>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-2xl border border-line/70 bg-panel p-4 sm:p-5">
      <h2 className="font-heading text-base font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}
