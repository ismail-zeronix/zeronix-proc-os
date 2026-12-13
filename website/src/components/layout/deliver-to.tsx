"use client";

import { Check, ChevronDown, Globe2, MapPin, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { EmailCode } from "@/components/store/email-code";
import { input } from "@/components/store/fields";
import { COUNTRIES, countryByCode, splitPhone, UAE, type Country } from "@/lib/countries";
import { deliverTo, useDeliveryCountry } from "@/lib/delivery-country";
import { cn } from "@/lib/utils";
import { focusFirst, fullPhone, hasErrors, rules, validate, type Errors } from "@/lib/validate";

/**
 * "Deliver to" in the header (owner 2026-12-13, like Amazon's "Choose your location"): one dialog to sign in or create an
 * account (the emailed code; a first sign-in is the registration and asks name, phone and country, the country guessed
 * from the IP), or to pick a country as a guest. The UAE keeps the normal checkout; any other country turns the checkout
 * into an order request with no payment (lib/delivery-country.ts). Nobody has to choose or register: it never opens by
 * itself. Other parts of the shop open it with openDeliverTo().
 */

const OPEN = "zx-deliver-to-open";
export const openDeliverTo = () => window.dispatchEvent(new Event(OPEN));
/** The saved address picked here, preselected at the checkout. */
export const PICKED_ADDRESS = "zx-picked-address";

const GCC = ["SA", "OM", "QA", "KW", "BH"];
const ORDERED: Country[] = [UAE, ...GCC.map((c) => countryByCode(c)!), ...COUNTRIES.filter((c) => c.code !== "AE" && !GCC.includes(c.code)).sort((a, b) => a.name.localeCompare(b.name))];

type Address = { id: string; label: string; emirate: string; area: string; street: string; isDefault: boolean };
type Me = { email: string; name: string; phone: string; company: string; trn: string; country: string; addresses: Address[] };

const flag = (c: Country, size = "h-[15px] w-5") => (
  // an SVG: Windows draws emoji flags as two letters
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/flags/${c.code}.svg`} alt="" width={20} height={15} className={cn(size, "shrink-0 rounded-[2px] object-cover ring-1 ring-line")} />
);
const short = (c: Country) => (c.code === "AE" ? "UAE" : c.name);

const signedFlag = () => typeof document !== "undefined" && /(?:^|; )zx_signed=1/.test(document.cookie);

async function loadMe(): Promise<Me | null> {
  const a = await fetch("/api/account", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const c = a?.customer;
  return c ? { email: c.email, name: c.name ?? "", phone: c.phone ?? "", company: c.company ?? "", trn: c.trn ?? "", country: c.country ?? "", addresses: (c.addresses ?? []).filter((x: Address) => x.emirate) } : null;
}

async function saveProfile(me: Me, patch: Partial<Pick<Me, "name" | "phone" | "country">>): Promise<string> {
  const res = await fetch("/api/account", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: me.name, phone: me.phone, company: me.company, trn: me.trn, ...patch }) }).catch(() => null);
  if (res?.ok) return "";
  return ((await res?.json().catch(() => null))?.error as string) ?? "We could not save that. Please try again.";
}

/** The header button: flag and country. `onDark` on the purple bar; `compact` = flag and code only (phones). */
export function DeliverTo({ onDark = false, compact = false }: { onDark?: boolean; compact?: boolean }) {
  const country = useDeliveryCountry();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  // a signed-in customer's saved country beats the IP guess (never their own choice here), once per visit
  useEffect(() => {
    if (!signedFlag()) return;
    try {
      if (sessionStorage.getItem("zx-profile-country")) return;
      sessionStorage.setItem("zx-profile-country", "1");
    } catch {
      return;
    }
    void loadMe().then((me) => me?.country && deliverTo.set(me.country, "profile"));
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Deliver to ${country.name}. Change`}
        className={cn("inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-2 text-left transition-colors", onDark ? "text-white hover:bg-white/10" : "text-ink hover:bg-surface")}
      >
        {compact ? flag(country) : <MapPin className={cn("size-5", onDark ? "text-highlight" : "text-brand-800")} />}
        {!compact && (
          <span className="grid leading-tight">
            <span className={cn("text-[0.6875rem]", onDark ? "text-white/70" : "text-muted-ink")}>Deliver to</span>
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              {flag(country, "h-3 w-4")}
              {short(country)}
            </span>
          </span>
        )}
        {compact && <span className="text-xs font-semibold">{country.code === "AE" ? "UAE" : country.code}</span>}
      </button>
      {open && <DeliverDialog current={country} onClose={() => setOpen(false)} />}
    </>
  );
}

function DeliverDialog({ current, onClose }: { current: Country; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [view, setView] = useState<"main" | "signin" | "details" | "list">("main");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    void loadMe().then(setMe);
  }, []);

  const close = () => ref.current?.close();
  const choose = async (c: Country) => {
    deliverTo.set(c.code, "manual");
    if (me && me.country !== c.code) await saveProfile(me, { country: c.code });
    if (c.code === "AE") return close();
    setNote(c.name);
    setView("main");
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && close()}
      aria-labelledby="deliver-title"
      className="m-auto w-[min(100%-1.5rem,28rem)] overflow-hidden rounded-2xl border-0 bg-panel p-0 text-ink shadow-2xl backdrop:bg-brand-950/60 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-start gap-3 border-b border-line/70 px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <h2 id="deliver-title" className="font-heading text-lg font-semibold">
            {view === "details" ? "Your details" : view === "list" ? "Choose a country" : "Where should we deliver?"}
          </h2>
          <p className="mt-0.5 text-sm text-muted-ink">
            {view === "details" ? "So our team can reach you about your orders." : "UAE delivery: order and pay online. Other countries: send an order request."}
          </p>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-ink hover:bg-surface hover:text-ink">
          <X className="size-4" />
        </button>
      </div>

      <div className="grid max-h-[70dvh] gap-4 overflow-y-auto px-5 py-5">
        {me === undefined ? (
          <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-xl bg-surface-soft" />
        ) : view === "list" ? (
          <CountryList current={current} onPick={(c) => void choose(c)} />
        ) : view === "details" && me ? (
          <Details me={me} onSaved={(c) => (setMe({ ...me, country: c.code }), deliverTo.set(c.code, "manual"), c.code === "AE" ? close() : (setNote(c.name), setView("main")))} />
        ) : view === "signin" && !me ? (
          <EmailCode
            title="Sign in or create an account"
            intro="No password: we email you a 6-digit code. New here? The same code creates your account."
            email={email}
            onEmail={setEmail}
            onDone={(isNew) =>
              void loadMe().then((m) => {
                setMe(m);
                if (!m) return setView("main");
                if (isNew || !m.name || !m.phone) return setView("details");
                if (m.country) deliverTo.set(m.country, "manual");
                setView("main");
              })
            }
          />
        ) : (
          <>
            {note && (
              <p className="flex gap-2 rounded-xl bg-surface-soft p-3 text-sm">
                <Globe2 className="mt-0.5 size-4 shrink-0 text-brand-800" />
                <span>
                  <b className="font-semibold">International shipping available to {note}.</b> Add items to your cart and send an order request: our export team replies with a quotation. No payment now.
                </span>
              </p>
            )}
            <div className="flex items-center gap-3 rounded-xl border border-line p-3">
              {flag(current, "h-6 w-8")}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-ink">Delivering to</p>
                <p className="font-semibold">{current.name}</p>
              </div>
              <button type="button" onClick={() => setView("list")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-brand-900 px-3 text-sm font-semibold text-brand-900 hover:bg-surface">
                Change <ChevronDown className="size-3.5" />
              </button>
            </div>

            {me ? (
              current.code === "AE" && me.addresses.length > 0 ? (
                <div className="grid gap-2">
                  <p className="text-sm font-semibold">Your addresses</p>
                  {me.addresses.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        try {
                          sessionStorage.setItem(PICKED_ADDRESS, a.id);
                        } catch {
                          /* fine */
                        }
                        close();
                      }}
                      className="flex items-start gap-2.5 rounded-xl border border-line px-3 py-2.5 text-left text-sm hover:border-brand-700"
                    >
                      <MapPin className="mt-0.5 size-4 shrink-0 text-brand-800" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{a.label || a.emirate}</span>
                        <span className="block truncate text-muted-ink">{[a.street, a.area, a.emirate].filter(Boolean).join(", ")}</span>
                      </span>
                      {a.isDefault && <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-brand-900">Default</span>}
                    </button>
                  ))}
                  <Link href="/account" onClick={close} className="text-sm font-semibold text-brand-800 hover:text-brand-950">
                    Manage addresses
                  </Link>
                </div>
              ) : (
                <p className="text-sm text-muted-ink">
                  Signed in as <b className="font-semibold break-all text-ink">{me.email}</b>.
                </p>
              )
            ) : (
              <div className="grid gap-2">
                <button type="button" onClick={() => setView("signin")} className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-900 px-5 text-sm font-semibold text-on-brand hover:bg-brand-800">
                  Sign in or create an account
                </button>
                <p className="text-center text-xs text-muted-ink">Optional. You can also order as a guest.</p>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

function CountryList({ current, onPick }: { current: Country; onPick: (c: Country) => void }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? ORDERED.filter((c) => c.name.toLowerCase().includes(t) || c.code.toLowerCase() === t || (t === "uae" && c.code === "AE")) : ORDERED;
  }, [q]);
  return (
    <div className="grid gap-3">
      <label className="relative">
        <Search aria-hidden className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink" />
        <input autoFocus type="search" aria-label="Search countries" placeholder="Search countries" className={cn(input, "pl-10")} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ul className="grid gap-0.5">
        {shown.map((c, i) => (
          <li key={c.code} className={cn(!q && i === 6 && "mt-2 border-t border-line/70 pt-2")}>
            <button type="button" onClick={() => onPick(c)} className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface", c.code === current.code && "bg-surface-soft font-semibold")}>
              {flag(c)}
              <span className="flex-1">{c.name}</span>
              {c.code === current.code && <Check className="size-4 text-brand-800" />}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2.5 py-2 text-sm text-muted-ink">No country found. Please chat with us.</li>}
      </ul>
    </div>
  );
}

/** A new account's details: name, phone with its country code, and the delivery country (guessed from the IP). */
function Details({ me, onSaved }: { me: Me; onSaved: (c: Country) => void }) {
  const had = me.phone ? splitPhone(me.phone) : null;
  const [name, setName] = useState(me.name);
  const [phoneCountry, setPhoneCountry] = useState<Country>(() => had?.country ?? countryByCode(me.country) ?? deliverTo.get());
  const [phone, setPhone] = useState(had?.national ?? "");
  // their saved country, else the shop's own guess (the IP lookup behind "Deliver to"), changeable here
  const [country, setCountry] = useState<Country>(() => countryByCode(me.country) ?? deliverTo.get());
  const [errors, setErrors] = useState<Errors<"name" | "phone">>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validate({ name, phone }, { name: rules.name, phone: rules.phone(phoneCountry) });
    setErrors(found);
    if (hasErrors(found)) return focusFirst(e.currentTarget, found);
    setBusy(true);
    const problem = await saveProfile(me, { name: name.trim(), phone: fullPhone(phoneCountry, phone), country: country.code });
    setBusy(false);
    if (problem) return setMsg(problem);
    onSaved(country);
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-3 text-sm">
      <label className="grid gap-1.5">
        <span className="font-semibold">Full name</span>
        <input name="name" autoComplete="name" maxLength={120} className={input} value={name} onChange={(e) => (setName(e.target.value), setErrors((x) => ({ ...x, name: undefined })))} />
        <ErrorText name="name" error={errors.name} />
      </label>
      <div className="grid gap-1.5">
        <span className="font-semibold">Mobile (WhatsApp)</span>
        <PhoneInput name="phone" country={phoneCountry} onCountry={setPhoneCountry} value={phone} onChange={(v) => (setPhone(v), setErrors((x) => ({ ...x, phone: undefined })))} error={errors.phone} inputClass={input} />
        <ErrorText name="phone" error={errors.phone} />
      </div>
      <label className="grid gap-1.5">
        <span className="font-semibold">Delivery country</span>
        <select
          name="country"
          className={input}
          value={country.code}
          onChange={(e) => setCountry(countryByCode(e.target.value) ?? UAE)}
        >
          {ORDERED.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-ink">{country.code === "AE" ? "UAE delivery: order and pay online." : "Outside the UAE you send an order request and our export team sends a quotation. No payment online."}</span>
      </label>
      {msg && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
          {msg}
        </p>
      )}
      <button type="submit" disabled={busy} className="inline-flex h-11 items-center justify-center rounded-lg bg-brand-900 px-5 text-sm font-semibold text-on-brand hover:bg-brand-800 disabled:opacity-60">
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}
