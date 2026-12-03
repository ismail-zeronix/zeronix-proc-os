"use client";

import { CheckCircle2, Lock, Megaphone, MessageCircle, MessagesSquare, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { gaEvent } from "@/lib/ga";
import { firstTouch, sessionUtm } from "@/lib/track";
import { UAE } from "@/lib/countries";
import { cn } from "@/lib/utils";
import { focusFirst, fullPhone, rules, validate, type Errors as GateErrors } from "@/lib/validate";

/**
 * The wholesale price popup. Any element with `data-gate` on /wholesale (a row, its "Get price" button, the hero button)
 * opens it instead of following its link, with that product named. The links stay real (/quote?product=...) so the page
 * works without JavaScript. Closing it without sending: the next scroll brings it back a few seconds later (at most
 * REOPENS times per visit). Once sent, it never pops up by itself again on this browser, and a row click shows the
 * WhatsApp and chat options for that product.
 */

const SENT_KEY = "zx-wholesale-sent";
const REOPEN_AFTER_MS = 4000;
const REOPENS = 3;

type Errors = GateErrors<"name" | "email" | "phone" | "company">;

/** The site's form rules (lib/validate.ts): a WhatsApp number is required here, with its country code or a UAE number. */
const check = (v: { name: string; email: string; phone: string; company: string }): Errors =>
  validate(v, { name: rules.name, phone: rules.phone(UAE), email: rules.email, company: rules.text("the company name", 0, 160) });

const field =
  "h-11 w-full rounded-lg border bg-white px-3.5 text-sm text-ink outline-none transition-colors placeholder:text-muted-ink/70 focus:border-brand-700 focus:ring-2 focus:ring-brand-700/15";

export function PriceGate({ whatsapp, channel }: { whatsapp: string; channel?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [item, setItem] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [chat, setChat] = useState(false);
  const reopens = useRef(0);

  const open = useCallback((what: string) => {
    setItem(what);
    setSent(localStorage.getItem(SENT_KEY) !== null);
    setError("");
    setErrors({});
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const t = setInterval(() => window.ZeronixChat && (setChat(true), clearInterval(t)), 1000);
    // a click on anything marked data-gate opens the popup instead of following the link
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-gate]");
      if (!el || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      open(el.dataset.gate ?? "");
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      clearInterval(t);
    };
  }, [open]);

  // closed without sending: the next scroll brings it back a few seconds later
  const onClose = () => {
    if (localStorage.getItem(SENT_KEY) !== null || reopens.current >= REOPENS) return;
    const onScroll = () => {
      window.removeEventListener("scroll", onScroll);
      setTimeout(() => {
        if (localStorage.getItem(SENT_KEY) !== null || dialog.current?.open) return;
        reopens.current += 1;
        open("");
      }, REOPEN_AFTER_MS);
    };
    // a moment's grace, so the scroll that follows a close (or the close itself) does not count
    setTimeout(() => window.addEventListener("scroll", onScroll, { passive: true }), 800);
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const v = { name: get("name"), email: get("email"), phone: get("phone"), company: get("company") };
    const bad = check(v);
    setErrors(bad);
    if (Object.keys(bad).length) return focusFirst(e.currentTarget, bad);
    const first = firstTouch();
    const now = sessionUtm();
    setSending(true);
    setError("");
    const res = await fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...v,
        phone: fullPhone(UAE, v.phone),
        users: null,
        budget: "",
        timeline: "",
        notes: ["Wholesale price list request", item && `Product: ${item}`, `Page: ${location.pathname}${location.search}`].filter(Boolean).join("\n"),
        industry: "",
        items: [],
        sourcePage: location.pathname,
        cta: "wholesale-price",
        utm: Object.keys(now).length ? now : (first?.utm ?? {}),
        landingPath: first?.path ?? "",
        firstReferrer: first?.ref ?? "",
        visitorKey: "",
        newsletter: false,
        website: get("website"),
      }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setSending(false);
    if (!res?.ok) return setError(data.error ?? "Something went wrong. Please try again, or message us on WhatsApp.");
    localStorage.setItem(SENT_KEY, new Date().toISOString());
    gaEvent("generate_lead", { form_name: "wholesale_price", product: item });
    setSent(true);
  };

  const wa = whatsapp.replace(/\D/g, "");
  const waText = encodeURIComponent(item ? `Hi, please send me your wholesale price for: ${item}` : "Hi, please send me your wholesale price list.");
  const openChat = () => {
    dialog.current?.close();
    window.ZeronixChat?.open({ message: item ? `Wholesale price for ${item}, please.` : "Please send me your wholesale price list.", context: { page: location.pathname, wholesale: item || "price list" } });
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      aria-labelledby="gate-title"
      className="m-auto w-[min(100%-1.5rem,30rem)] overflow-hidden rounded-2xl border-0 bg-panel p-0 text-ink shadow-2xl backdrop:bg-brand-950/60 backdrop:backdrop-blur-[2px]"
    >
      <div className="relative bg-band px-5 pt-5 pb-4 text-white sm:px-6 sm:pt-6">
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white">
          <X className="size-4" />
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1 text-[0.6875rem] font-semibold tracking-[0.08em] text-highlight uppercase">
          <Lock className="size-3" /> Trade prices
        </span>
        <h2 id="gate-title" className="mt-2.5 pr-6 font-heading text-xl font-semibold tracking-tight sm:text-2xl">
          {sent ? "You're on our list" : <>Unlock today&apos;s <span className="text-highlight">wholesale prices</span></>}
        </h2>
        <p className="mt-1.5 text-sm text-white/80">
          {sent
            ? "Our wholesale desk will send prices on WhatsApp. Want them faster? Message us now."
            : "Bulk rates on UAE stock, refreshed every day. Tell us where to send them and our wholesale desk replies on WhatsApp."}
        </p>
        {item && <p className="mt-3 truncate rounded-lg bg-white/10 px-3 py-2 text-[0.8125rem] font-medium">{item}</p>}
      </div>

      <div className="grid gap-4 px-5 py-5 sm:px-6">
        {sent ? (
          <p className="flex items-start gap-2.5 rounded-lg bg-surface-soft p-3 text-sm">
            <CheckCircle2 className="size-5 shrink-0 text-brand-700" />
            Thank you. We usually reply the same working day.
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-3">
            <Field name="name" label="Your name" autoComplete="name" error={errors.name} />
            <Field name="phone" label="WhatsApp number" type="tel" autoComplete="tel" placeholder="+971 50 123 4567" error={errors.phone} />
            <Field name="email" label="Email" type="email" autoComplete="email" error={errors.email} />
            <Field name="company" label="Company (optional)" autoComplete="organization" error={errors.company} />
            {/* bots fill this; people never see it */}
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={sending} className="h-11 rounded-lg bg-brand-900 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
              {sending ? "Sending..." : "Send me the prices"}
            </button>
            <p className="text-center text-xs text-muted-ink">No spam. Only the prices you asked for.</p>
          </form>
        )}

        <div className="grid gap-2 border-t border-line pt-4">
          <p className="text-xs font-semibold text-muted-ink">{sent ? "Reach us directly" : "Or reach us directly"}</p>
          <div className="grid auto-cols-fr gap-2 sm:grid-flow-col">
            {wa && (
              <a href={`https://wa.me/${wa}?text=${waText}`} target="_blank" rel="noreferrer" onClick={() => gaEvent("whatsapp_click", { product: item })} className={pill}>
                <MessageCircle className="size-4 text-[#1a9e4b]" /> WhatsApp
              </a>
            )}
            {chat && (
              <button type="button" onClick={openChat} className={pill}>
                <MessagesSquare className="size-4 text-brand-700" /> Live chat
              </button>
            )}
          </div>
          {channel && (
            <a href={channel} target="_blank" rel="noreferrer" data-track="whatsapp-channel" className="group mt-1 flex items-center gap-3 rounded-xl bg-surface-soft p-3 transition-colors hover:bg-surface">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-band text-highlight">
                <Megaphone className="size-4" />
              </span>
              <span className="grid min-w-0 flex-1">
                <span className="text-sm font-semibold text-ink">Join our WhatsApp Channel for daily stock updates</span>
                <span className="text-xs text-muted-ink">New arrivals and wholesale offers, free to follow</span>
              </span>
              <span className="shrink-0 rounded-md bg-brand-900 px-2.5 py-1 text-xs font-semibold text-on-brand group-hover:bg-brand-800">Join</span>
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}

const pill = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm font-medium text-ink transition-colors hover:border-brand-900";

function Field({ name, label, type = "text", autoComplete, placeholder, error }: { name: string; label: string; type?: string; autoComplete?: string; placeholder?: string; error?: string }) {
  return (
    <label className="grid gap-1">
      <span className="text-xs font-medium text-ink">{label}</span>
      <input name={name} type={type} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={Boolean(error)} className={cn(field, error ? "border-red-500" : "border-line")} />
      {error && <span className="text-xs text-red-700">{error}</span>}
    </label>
  );
}
