"use client";

import { ArrowRight, CheckCircle2, MessageCircle, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SiteBrand } from "@/lib/contract";
import { quoteList, useQuoteList } from "@/lib/quote-list";
import { gaEvent } from "@/lib/ga";
import { firstTouch, sessionUtm } from "@/lib/track";
import { ErrorText } from "@/components/forms/error-text";
import { UAE } from "@/lib/countries";
import { focusFirst, fullPhone, hasErrors, invalidProps, rules, validate, type Errors } from "@/lib/validate";
import { ChatNowButton } from "./chat-now";

const input = "h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-sm outline-none transition-colors placeholder:text-muted-ink/60 focus:border-brand-700 data-[invalid]:border-red-500 data-[invalid]:bg-red-50/40";
const label = "grid gap-2 text-sm font-semibold";
const panel = "grid gap-4 rounded-card border border-line/80 bg-panel p-4 sm:p-6";

/** Where the goods go (owner 2026-11-29): mainland, Jebel Ali, or handed over to an overseas buyer's agent / cargo. */
const DELIVERY = [
  { value: "mainland", label: "UAE mainland", hint: "Delivered to your office anywhere in the Emirates" },
  { value: "jebel-ali", label: "Jebel Ali Free Zone", hint: "Delivered to your JAFZA address or warehouse" },
  { value: "overseas", label: "Overseas, via my agent / cargo", hint: "We hand over to your UAE agent or cargo company" },
  { value: "unsure", label: "Not sure yet", hint: "We will advise on the best option" },
] as const;

/**
 * The quote form (owner 2026-11-29): requirements first, written freely (products picked on the site show above the
 * box), then delivery (mainland, Jebel Ali, overseas via the buyer's agent or cargo), then who is asking. Delivery and
 * country travel in the notes. Sends to the site's /api/quote.
 */
export function QuoteForm({
  brand,
  industries,
  prefill,
  who,
  connectRef = "",
  cta,
}: {
  brand: SiteBrand;
  industries: { slug: string; name: string }[];
  prefill: { industry: string; product: { slug: string; name: string } | null; category: string };
  /** Details we already know (a cold email's /connect link fills them in). */
  who?: { name: string; company: string; email: string; phone: string };
  /** The signed ?r= of that link, passed on untouched so the portal knows which company answered. */
  connectRef?: string;
  /** Overrides the CTA label stored with the lead (e.g. "Connect link"). */
  cta?: string;
}) {
  const items = useQuoteList();
  const added = useRef(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [deliver, setDeliver] = useState<(typeof DELIVERY)[number]["value"]>("mainland");
  const [errors, setErrors] = useState<Errors>({});

  // the product whose "Get B2B price" opened this page joins the list once
  useEffect(() => {
    if (added.current || !prefill.product) return;
    added.current = true;
    if (!items.some((i) => i.slug === prefill.product!.slug)) quoteList.add(prefill.product);
  }, [items, prefill.product]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    // the site's form rules (lib/validate.ts), each message under its field
    const found = validate(
      { notes: get("notes"), users: get("users"), budget: get("budget"), country: get("country"), name: get("name"), company: get("company"), email: get("email"), phone: get("phone") },
      {
        notes: rules.text("your requirements", items.length ? 0 : 5, 2500),
        users: rules.count("the quantity", 1, 100_000),
        budget: rules.text("the budget", 0, 80),
        ...(deliver === "overseas" ? { country: rules.text("the destination country", 2, 80) } : {}),
        name: rules.name,
        company: rules.text("the company name", 0, 160),
        email: rules.email,
        phone: rules.phone(UAE, true),
      },
    );
    setErrors(found);
    if (hasErrors(found)) return focusFirst(e.currentTarget, found);
    // what brought this visitor in (their first visit), so the lead shows the guide and the search behind it
    const first = firstTouch();
    const now = sessionUtm();
    const utm = Object.keys(now).length ? now : (first?.utm ?? {});
    const from = document.referrer.startsWith(location.origin) ? new URL(document.referrer).pathname : document.referrer;
    setSending(true);
    setError("");
    const res = await fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: get("name"),
        company: get("company"),
        email: get("email"),
        phone: fullPhone(UAE, get("phone")),
        users: Number(get("users")) || null,
        budget: get("budget"),
        timeline: get("timeline"),
        notes: [
          prefill.category && !items.length ? `Interested in: ${prefill.category}` : "",
          get("notes"),
          `Delivery: ${DELIVERY.find((d) => d.value === deliver)?.label ?? deliver}${get("country") ? ` (${get("country")})` : ""}`,
        ]
          .filter(Boolean)
          .join("\n")
          .slice(0, 3000),
        industry: get("industry"),
        items: items.map((i) => ({ slug: i.slug, name: i.name, qty: i.qty })),
        sourcePage: from.slice(0, 500),
        cta: cta ?? brand.ctaLabel,
        newsletter: f.get("newsletter") === "on",
        ref: connectRef,
        utm,
        landingPath: first?.path ?? "",
        firstReferrer: first?.ref ?? "",
        visitorKey: "",
        website: get("website"),
      }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setSending(false);
    if (!res?.ok) return setError(data.error ?? "Something went wrong. Please try again, or chat with us.");
    // GA4 key event: which form (by page), the product asked about, the page; utm tags ride along (lib/ga.ts)
    const formName = location.pathname.startsWith("/connect") ? "connect" : location.pathname.startsWith("/contact") ? "contact" : "quote";
    gaEvent("generate_lead", { form_name: formName, product: prefill.product?.slug ?? items[0]?.slug ?? "" });
    quoteList.clear();
    setDone(true);
    window.dispatchEvent(new CustomEvent("zx:quote-sent"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (done)
    return (
      <div className="grid justify-items-start gap-5 rounded-card bg-panel p-8">
        <CheckCircle2 className="size-10 text-brand-700" />
        <h2 className="text-xl font-semibold sm:text-2xl">Thank you, we have your request.</h2>
        <p className="max-w-xl text-muted-ink">Our sales team will reply with B2B pricing, usually within a working day. If it is urgent, chat with us now.</p>
        <div className="flex flex-wrap gap-3">
          <ChatNowButton message="Hi, I just sent a B2B pricing request and would like to talk to sales." context={{ industry: prefill.industry, cta: "After quote form" }} />
          <Link href="/" className="inline-flex h-11 items-center rounded-lg border border-line px-5 text-sm font-semibold hover:border-brand-700/40">
            Back to the home page
          </Link>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:gap-5">
      {/* requirements first (owner 2026-11-29): people write what they need; no catalog step */}
      <section className={panel}>
        <div>
          <h2 className="text-base font-semibold sm:text-lg">What do you need?</h2>
          <p className="mt-1 text-sm text-muted-ink">Models, specs, quantities or simply what your team does. We work out the right part numbers.</p>
        </div>
        {/* products picked on the site ("Get B2B price" on a product) */}
        {items.length > 0 && (
          <ul className="grid gap-2">
            {items.map((i) => (
              <li key={i.slug} className="flex items-center gap-3 rounded-lg bg-surface-soft p-1.5 pl-3.5">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{i.name}</span>
                <div className="flex items-center rounded-full border border-line bg-panel">
                  <button type="button" aria-label={`One less ${i.name}`} className="grid size-8 place-items-center" onClick={() => quoteList.setQty(i.slug, i.qty - 1)}>
                    <Minus className="size-3.5" />
                  </button>
                  <input aria-label={`How many ${i.name}`} inputMode="numeric" className="w-10 bg-transparent text-center text-sm tabular-nums outline-none" value={i.qty} onChange={(e) => quoteList.setQty(i.slug, Number(e.target.value))} />
                  <button type="button" aria-label={`One more ${i.name}`} className="grid size-8 place-items-center" onClick={() => quoteList.setQty(i.slug, i.qty + 1)}>
                    <Plus className="size-3.5" />
                  </button>
                </div>
                <button type="button" aria-label={`Remove ${i.name}`} className="grid size-8 place-items-center rounded-full text-muted-ink hover:text-ink" onClick={() => quoteList.remove(i.slug)}>
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className={label}>
          {items.length ? "Anything to add?" : "Your requirements"}
          <textarea
            name="notes"
            rows={5}
            maxLength={2500}
            placeholder={"e.g. 25 business laptops, Core i5 or Ryzen 5, 16GB RAM, 512GB SSD, Windows 11 Pro, Arabic keyboard.\nOr: a new office for 40 people with laptops, screens, Wi-Fi and CCTV."}
            className={`${input} h-auto py-3 leading-relaxed`}
            {...invalidProps("notes", errors.notes)}
          />
          <ErrorText name="notes" error={errors.notes} />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>
            Quantity / users
            <input name="users" inputMode="numeric" maxLength={6} placeholder="e.g. 25" className={input} {...invalidProps("users", errors.users)} />
            <ErrorText name="users" error={errors.users} />
          </label>
          <label className={label}>
            When do you need it?
            <select name="timeline" className={input} defaultValue="">
              <option value="">Choose…</option>
              <option>This week</option>
              <option>This month</option>
              <option>In 1 to 3 months</option>
              <option>Just comparing for now</option>
            </select>
          </label>
          <label className={label}>
            Budget (optional)
            <input name="budget" maxLength={80} placeholder="e.g. AED 3,500 each" className={input} {...invalidProps("budget", errors.budget)} />
            <ErrorText name="budget" error={errors.budget} />
          </label>
        </div>
      </section>

      <section className={panel}>
        <div>
          <h2 className="text-base font-semibold sm:text-lg">Where should we deliver?</h2>
          <p className="mt-1 text-sm text-muted-ink">UAE mainland or Jebel Ali, at your convenience. Buying from abroad? We hand over to your agent or cargo company here.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {DELIVERY.map((d) => (
            <label key={d.value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${deliver === d.value ? "border-brand-900 bg-surface" : "border-line hover:border-brand-700/40"}`}>
              <input type="radio" name="deliver" value={d.value} checked={deliver === d.value} onChange={() => setDeliver(d.value)} className="mt-0.5 size-4 shrink-0 accent-brand-900" />
              <span className="grid gap-0.5">
                <span className="font-semibold text-ink">{d.label}</span>
                <span className="text-xs text-muted-ink">{d.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {deliver === "overseas" && (
          <label className={label}>
            Destination country
            <input name="country" maxLength={80} placeholder="e.g. Oman, Kenya, Iraq" className={input} {...invalidProps("country", errors.country)} />
            <ErrorText name="country" error={errors.country} />
          </label>
        )}
      </section>

      <section className={`${panel} sm:grid-cols-2`}>
        <h2 className="text-base font-semibold sm:col-span-2 sm:text-lg">Your details</h2>
        <label className={label}>
          Name
          <input name="name" maxLength={120} autoComplete="name" defaultValue={who?.name} className={input} {...invalidProps("name", errors.name)} />
          <ErrorText name="name" error={errors.name} />
        </label>
        <label className={label}>
          Company
          <input name="company" maxLength={160} autoComplete="organization" defaultValue={who?.company} className={input} {...invalidProps("company", errors.company)} />
          <ErrorText name="company" error={errors.company} />
        </label>
        <label className={label}>
          Work email
          <input name="email" type="email" inputMode="email" maxLength={200} autoComplete="email" defaultValue={who?.email} className={input} {...invalidProps("email", errors.email)} />
          <ErrorText name="email" error={errors.email} />
        </label>
        <label className={label}>
          Phone or WhatsApp
          <input name="phone" type="tel" maxLength={24} autoComplete="tel" placeholder="+971 50 123 4567" defaultValue={who?.phone} className={input} {...invalidProps("phone", errors.phone)} />
          <ErrorText name="phone" error={errors.phone} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Industry (optional)
          <select name="industry" defaultValue={prefill.industry} className={input}>
            <option value="">Choose…</option>
            {industries.map((i) => (
              <option key={i.slug} value={i.slug}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        {/* unticked: news only for people who ask (the portal adds them to the "Website subscribers" list) */}
        <label className="flex items-start gap-3 text-sm sm:col-span-2">
          <input name="newsletter" type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-700" />
          <span>
            Send me Zeronix&apos;s weekly product news and offers. <span className="text-muted-ink">One email a week, unsubscribe anytime.</span>
          </span>
        </label>
        {/* bots fill this in; people never see it */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      </section>

      {hasErrors(errors) && !error && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          Please check the fields marked in red.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={sending} className="group inline-flex h-12 items-center gap-3 rounded-lg bg-brand-900 pr-2 pl-6 font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
          {sending ? "Sending…" : "Send my request"}
          <span className="grid size-8 place-items-center rounded-md bg-white/15">
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>
        <span className="text-sm text-muted-ink">or</span>
        <ChatNowButton message={prefill.product ? `Hi, I'm looking for B2B pricing on the ${prefill.product.name}.` : "Hi, I'm looking for B2B pricing."} context={{ industry: prefill.industry, product: prefill.product?.slug ?? "", category: prefill.category, cta: "Quote page" }} />
        {brand.whatsapp && (
          <a href={`https://wa.me/${brand.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold hover:border-brand-700/40">
            <MessageCircle className="size-4" /> WhatsApp
          </a>
        )}
      </div>
    </form>
  );
}
