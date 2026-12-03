"use client";

import { Building2, Check, Globe2, Home, LogOut, Mail, MapPin, MessageCircle, Package, Pencil, Plus, ShieldCheck, Star, Trash2, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { LogoMark } from "@/components/brand/logo";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { activity } from "@/lib/activity";
import { splitPhone, type Country } from "@/lib/countries";
import { focusFirst, fullPhone, hasErrors, invalidProps, rules, validate, type Errors } from "@/lib/validate";
import { cn } from "@/lib/utils";
import { aed, Field, input } from "./fields";
import { OtpInput } from "./otp-input";

/**
 * My account (owner 2026-11-29): a branded sign-in (email, then a 6-box code), and once signed in a warm "Hello" header,
 * the details with a pencil to edit, an address book (UAE emirates only, one default) and the orders.
 */

export const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const;

export type Address = { id: string; label: string; emirate: string; area: string; street: string; isDefault: boolean };

interface Account {
  customer: { email: string; name: string; phone: string; company: string; trn: string; addresses: Address[] };
  orders: { number: string; status: string; total: string; payment: string; items: { name: string; qty: number }[]; createdAt: string }[];
}

const STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: "Received", tone: "bg-surface text-brand-900" },
  confirmed: { label: "Confirmed", tone: "bg-surface text-brand-900" },
  paid: { label: "Paid", tone: "bg-emerald-50 text-emerald-700" },
  shipped: { label: "On the way", tone: "bg-amber-50 text-amber-700" },
  delivered: { label: "Delivered", tone: "bg-emerald-50 text-emerald-700" },
  cancelled: { label: "Cancelled", tone: "bg-red-50 text-red-700" },
};

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = await res?.json().catch(() => ({}));
  return { ok: Boolean(res?.ok), error: (data?.error as string) ?? "Something went wrong. Please try again.", isNew: data?.isNew === true };
}

async function saveProfile(c: Account["customer"]) {
  const res = await fetch("/api/account", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: c.name, phone: c.phone, company: c.company, trn: c.trn, addresses: c.addresses }),
  }).catch(() => null);
  const data = await res?.json().catch(() => ({}));
  return { ok: Boolean(res?.ok), error: (data?.error as string) ?? "Could not save. Please try again." };
}

const firstName = (name: string, email: string) => (name.trim().split(/\s+/)[0] || email.split("@")[0]).replace(/^\w/, (c) => c.toUpperCase());

function dayGreeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Dubai" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// ---------- sign in ----------

const PERKS = [
  { icon: Truck, text: "Track every order and delivery" },
  { icon: MapPin, text: "Save your office and home addresses" },
  { icon: ShieldCheck, text: "No password: a code by email each time" },
];

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async () => {
    setBusy(true);
    setMsg("");
    activity("email_typed", email);
    const res = await post({ action: "code", email });
    setBusy(false);
    if (!res.ok) return setMsg(res.error);
    activity("otp_sent", email);
    setStep("code");
    setCode("");
    setWait(30);
  };
  const verify = async (c = code) => {
    if (c.length !== 6) return setMsg("Please enter the 6-digit code.");
    setBusy(true);
    setMsg("");
    const res = await post({ action: "verify", email, code: c });
    setBusy(false);
    if (!res.ok) {
      activity("otp_fail", res.error);
      return setMsg(res.error);
    }
    activity("otp_ok", email);
    activity(res.isNew ? "register" : "login", email);
    onDone();
  };

  return (
    <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-2xl bg-panel shadow-[0_20px_60px_-30px_rgb(27_7_92/0.45)] ring-1 ring-line md:grid-cols-[1fr_1.1fr]">
      {/* brand side */}
      <div className="relative overflow-hidden bg-band px-6 py-6 text-white sm:px-8 md:py-10">
        <LogoMark inverse className="pointer-events-none absolute -right-10 -bottom-10 h-auto w-48 opacity-[0.07] md:w-72" />
        <div className="relative grid gap-3 md:gap-5">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-white/10 px-2 py-1 text-[0.6875rem] font-semibold tracking-[0.08em] text-highlight uppercase">My account</span>
          <h1 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">
            Welcome to <span className="text-highlight">ZeronixTech</span>
          </h1>
          <p className="text-sm text-white/75">Sign in to see your orders and check out faster.</p>
          <ul className="hidden gap-3 md:grid">
            {PERKS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-sm text-white/85">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-highlight">
                  <p.icon className="size-4" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* form side */}
      <div className="grid content-center gap-5 px-6 py-7 sm:px-8 md:py-10">
        {step === "email" ? (
          <>
            <div>
              <h2 className="font-heading text-xl font-semibold text-ink">Sign in or create an account</h2>
              <p className="mt-1 text-sm text-muted-ink">Enter your email and we send you a 6-digit code.</p>
            </div>
            <form
              className="grid gap-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const bad = rules.email(email);
                if (bad) return setMsg(bad);
                void sendCode();
              }}
            >
              <label className="relative">
                <Mail aria-hidden className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink" />
                <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} placeholder="you@company.com" aria-label="Email" className={cn(input, "h-12 pl-10 text-base")} value={email} onChange={(e) => (setEmail(e.target.value), msg && setMsg(""))} {...invalidProps("email", msg || undefined)} />
              </label>
              {msg && (
                <p id="email-error" role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
                  {msg}
                </p>
              )}
              <button type="submit" disabled={busy} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-5 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
                {busy ? "Sending the code…" : "Email me a code"}
              </button>
            </form>
          </>
        ) : (
          <>
            <div>
              <h2 className="font-heading text-xl font-semibold text-ink">Check your email</h2>
              <p className="mt-1 text-sm text-muted-ink">
                We sent a 6-digit code to <b className="font-semibold text-ink">{email}</b>. It works for 10 minutes.
              </p>
            </div>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void verify();
              }}
            >
              <OtpInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} invalid={Boolean(msg)} />
              {msg && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{msg}</p>}
              <button type="submit" disabled={busy || code.length !== 6} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-5 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
                {busy ? "Signing you in…" : "Sign in"}
              </button>
              <div className="flex items-center justify-between text-xs">
                <button type="button" className="font-semibold text-brand-800 hover:text-brand-950" onClick={() => (setStep("email"), setCode(""), setMsg(""))}>
                  Use another email
                </button>
                <button type="button" disabled={wait > 0 || busy} className="font-semibold text-brand-800 hover:text-brand-950 disabled:text-muted-ink" onClick={() => void sendCode()}>
                  {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
                </button>
              </div>
            </form>
          </>
        )}
        <p className="text-xs text-muted-ink">
          By signing in you agree to our{" "}
          <Link href="/terms" className="underline">
            terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

// ---------- signed in ----------

function Card({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid content-start gap-3 rounded-2xl border border-line/70 bg-panel p-4 sm:p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-base font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const iconBtn = "inline-flex size-9 items-center justify-center rounded-full border border-line text-brand-900 transition-colors hover:border-brand-900 hover:bg-surface-soft";

function Details({ account, onSaved }: { account: Account; onSaved: () => void }) {
  const c = account.customer;
  const [editing, setEditing] = useState(false);
  const start = () => {
    const p = splitPhone(c.phone);
    return { form: { name: c.name, phone: c.phone ? p.national : "", company: c.company, trn: c.trn }, country: p.country };
  };
  const [f, setF] = useState(start().form);
  const [country, setCountry] = useState<Country>(start().country);
  const [errors, setErrors] = useState<Errors<"name" | "phone" | "company" | "trn">>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = () => {
    const s = start();
    setF(s.form);
    setCountry(s.country);
    setErrors({});
    setError("");
    setEditing(true);
  };
  // typing in a field takes its message away (it comes back on leaving the field if still wrong)
  const edit = (p: Partial<typeof f>) => (setF({ ...f, ...p }), setErrors((x) => ({ ...x, ...Object.fromEntries(Object.keys(p).map((k) => [k, undefined])) })));
  const check = () => validate(f, { name: (v) => (v.trim() ? rules.name(v) : undefined), phone: rules.phone(country, true), company: rules.text("the company name", 0, 160), trn: rules.trn });

  const rows: [string, string][] = [
    ["Name", c.name],
    ["Mobile", c.phone],
    ["Email", c.email],
    ["Company", c.company],
    ["TRN", c.trn],
  ];

  return (
    <Card
      title="Your details"
      action={
        !editing && (
          <button type="button" onClick={open} aria-label="Edit your details" title="Edit" className={iconBtn}>
            <Pencil className="size-4" />
          </button>
        )
      }
    >
      {editing ? (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const found = check();
            setErrors(found);
            if (hasErrors(found)) return focusFirst(form, found);
            setBusy(true);
            const res = await saveProfile({ ...c, name: f.name.trim(), phone: fullPhone(country, f.phone), company: f.company.trim(), trn: f.trn.replace(/[\s-]/g, "") });
            setBusy(false);
            if (!res.ok) return setError(res.error);
            setEditing(false);
            onSaved();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <input name="name" className={input} autoComplete="name" maxLength={120} value={f.name} onChange={(e) => edit({ name: e.target.value })} onBlur={() => setErrors((x) => ({ ...x, name: check().name }))} {...invalidProps("name", errors.name)} />
              <ErrorText name="name" error={errors.name} />
            </Field>
            <div className="grid content-start gap-1.5 text-sm">
              <span className="font-semibold text-ink">Mobile</span>
              <PhoneInput name="phone" country={country} onCountry={(x) => (setCountry(x), setErrors((e) => ({ ...e, phone: undefined })))} value={f.phone} onChange={(v) => edit({ phone: v })} onBlur={() => setErrors((x) => ({ ...x, phone: check().phone }))} error={errors.phone} inputClass={input} />
              <ErrorText name="phone" error={errors.phone} />
            </div>
            <Field label="Company (optional)">
              <input name="company" className={input} autoComplete="organization" maxLength={160} value={f.company} onChange={(e) => edit({ company: e.target.value })} {...invalidProps("company", errors.company)} />
              <ErrorText name="company" error={errors.company} />
            </Field>
            <Field label="TRN (optional)" hint={errors.trn ? undefined : "15 digits starting 100, for a tax invoice"}>
              <input name="trn" inputMode="numeric" maxLength={20} className={input} value={f.trn} onChange={(e) => edit({ trn: e.target.value })} onBlur={() => setErrors((x) => ({ ...x, trn: check().trn }))} {...invalidProps("trn", errors.trn)} />
              <ErrorText name="trn" error={errors.trn} />
            </Field>
          </div>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand hover:bg-brand-800 disabled:opacity-60">
              <Check className="size-4" /> {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:border-brand-900">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="grid gap-0.5">
              <dt className="text-xs text-muted-ink">{k}</dt>
              <dd className={cn("truncate text-sm font-medium", v ? "text-ink" : "text-muted-ink/70")}>{v || "Not added"}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

const LABELS = ["Office", "Home", "Warehouse"];
const blankAddress = (): Address => ({ id: `a${Date.now().toString(36)}`, label: "Office", emirate: "Dubai", area: "", street: "", isDefault: false });

function AddressForm({ value, onCancel, onSave, busy, error }: { value: Address; onCancel: () => void; onSave: (a: Address) => void; busy: boolean; error: string }) {
  const [a, setA] = useState(value);
  const [errors, setErrors] = useState<Errors<"area" | "street">>({});
  const check = () => validate({ area: a.area, street: a.street }, { area: rules.text("the area", 2, 120), street: rules.text("the building and street", 3, 200) });
  return (
    <form
      className="grid gap-3 rounded-xl border border-brand-900/30 bg-surface-soft/60 p-3.5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const found = check();
        setErrors(found);
        if (hasErrors(found)) return focusFirst(e.currentTarget, found);
        onSave({ ...a, area: a.area.trim(), street: a.street.trim(), label: a.label.trim() || "Office" });
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        {LABELS.map((l) => (
          <button key={l} type="button" onClick={() => setA({ ...a, label: l })} className={cn("h-8 rounded-full border px-3 text-xs font-medium", a.label === l ? "border-brand-900 bg-brand-900 text-on-brand" : "border-line bg-panel text-ink hover:border-brand-900")}>
            {l}
          </button>
        ))}
        <input aria-label="Other label" placeholder="Other…" maxLength={40} value={LABELS.includes(a.label) ? "" : a.label} onChange={(e) => setA({ ...a, label: e.target.value || "Office" })} className="h-8 w-28 rounded-full border border-line bg-panel px-3 text-xs outline-none focus:border-brand-700" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Emirate">
          <select className={input} value={a.emirate} onChange={(e) => setA({ ...a, emirate: e.target.value })}>
            {EMIRATES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="Area">
          <input name="area" maxLength={120} placeholder="Business Bay" className={input} value={a.area} onChange={(e) => (setA({ ...a, area: e.target.value }), setErrors((x) => ({ ...x, area: undefined })))} onBlur={() => a.area && setErrors((x) => ({ ...x, area: check().area }))} {...invalidProps("area", errors.area)} />
          <ErrorText name="area" error={errors.area} />
        </Field>
        <Field label="Building, street, office or villa" className="sm:col-span-2">
          <input name="street" maxLength={200} autoComplete="street-address" className={input} value={a.street} onChange={(e) => (setA({ ...a, street: e.target.value }), setErrors((x) => ({ ...x, street: undefined })))} onBlur={() => a.street && setErrors((x) => ({ ...x, street: check().street }))} {...invalidProps("street", errors.street)} />
          <ErrorText name="street" error={errors.street} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" className="size-4 accent-brand-900" checked={a.isDefault} onChange={(e) => setA({ ...a, isDefault: e.target.checked })} /> Use as my default address
      </label>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand hover:bg-brand-800 disabled:opacity-60">
          <Check className="size-4" /> {busy ? "Saving…" : "Save address"}
        </button>
        <button type="button" onClick={onCancel} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:border-brand-900">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Addresses({ account, onSaved, whatsapp }: { account: Account; onSaved: () => void; whatsapp: string }) {
  const c = account.customer;
  const [editing, setEditing] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async (book: Address[]) => {
    setBusy(true);
    setError("");
    const res = await saveProfile({ ...c, addresses: book });
    setBusy(false);
    if (!res.ok) return setError(res.error), false;
    setEditing(null);
    onSaved();
    return true;
  };
  const upsert = (a: Address) => {
    const others = c.addresses.filter((x) => x.id !== a.id).map((x) => (a.isDefault ? { ...x, isDefault: false } : x));
    void save([...others, a].sort((x, y) => Number(y.isDefault) - Number(x.isDefault)));
  };
  const wa = whatsapp.replace(/\D/g, "");

  return (
    <Card
      title="Delivery addresses"
      action={
        !editing &&
        c.addresses.length < 10 && (
          <button type="button" onClick={() => (setError(""), setEditing({ ...blankAddress(), isDefault: !c.addresses.length }))} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold text-brand-900 hover:border-brand-900">
            <Plus className="size-3.5" /> Add address
          </button>
        )
      }
    >
      {editing && !c.addresses.some((x) => x.id === editing.id) && <AddressForm value={editing} busy={busy} error={error} onCancel={() => setEditing(null)} onSave={upsert} />}
      {c.addresses.length === 0 && !editing && <p className="text-sm text-muted-ink">No addresses yet. Add your office or home to check out in one tap.</p>}
      <ul className="grid gap-2">
        {c.addresses.map((a) =>
          editing?.id === a.id ? (
            <li key={a.id}>
              <AddressForm value={editing} busy={busy} error={error} onCancel={() => setEditing(null)} onSave={upsert} />
            </li>
          ) : (
            <li key={a.id} className={cn("flex gap-3 rounded-xl border p-3", a.isDefault ? "border-brand-900/40 bg-surface-soft" : "border-line")}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-900">{/home/i.test(a.label) ? <Home className="size-4" /> : <Building2 className="size-4" />}</span>
              <span className="grid min-w-0 flex-1 gap-0.5 text-sm">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="font-semibold text-ink">{a.label || "Address"}</b>
                  {a.isDefault && <span className="rounded-md bg-band px-1.5 py-px text-[0.625rem] font-semibold text-highlight uppercase">Default</span>}
                </span>
                <span className="text-muted-ink">{[a.street, a.area, a.emirate].filter(Boolean).join(", ")}</span>
                {!a.isDefault && (
                  <button type="button" disabled={busy} onClick={() => upsert({ ...a, isDefault: true })} className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-brand-800 hover:text-brand-950">
                    <Star className="size-3" /> Set as default
                  </button>
                )}
              </span>
              <span className="flex shrink-0 gap-1.5">
                <button type="button" onClick={() => (setError(""), setEditing(a))} aria-label={`Edit ${a.label}`} title="Edit" className={iconBtn}>
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => confirm(`Remove the ${a.label || "address"} address?`) && void save(c.addresses.filter((x) => x.id !== a.id))}
                  aria-label={`Remove ${a.label}`}
                  title="Remove"
                  className={cn(iconBtn, "text-red-700 hover:border-red-700 hover:bg-red-50")}
                >
                  <Trash2 className="size-4" />
                </button>
              </span>
            </li>
          ),
        )}
      </ul>
      {error && !editing && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <p className="flex gap-2 rounded-xl bg-surface-soft px-3 py-2.5 text-xs text-ink">
        <Globe2 className="mt-0.5 size-4 shrink-0 text-brand-700" />
        <span>
          We deliver within the UAE&apos;s seven emirates. <b className="font-semibold">Your country not listed?</b> Message us: we ship worldwide through your cargo agent in Dubai.{" "}
          {wa && (
            <a href={`https://wa.me/${wa}?text=${encodeURIComponent("Hi, I'd like to order from outside the UAE.")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-900 hover:underline">
              <MessageCircle className="size-3.5" /> WhatsApp us
            </a>
          )}{" "}
          ·{" "}
          <Link href="/export" className="font-semibold text-brand-900 hover:underline">
            How export works
          </Link>
        </span>
      </p>
    </Card>
  );
}

function Orders({ account }: { account: Account }) {
  return (
    <Card title="My orders" className="lg:row-span-2">
      {account.orders.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center">
          <Package className="size-8 text-brand-700" />
          <p className="text-sm text-muted-ink">No orders yet.</p>
          <Link href="/products" className="text-sm font-semibold text-brand-900 hover:underline">
            Start shopping
          </Link>
        </div>
      ) : (
        <ul className="grid gap-2">
          {account.orders.map((o) => {
            const st = STATUS[o.status] ?? { label: o.status, tone: "bg-surface text-brand-900" };
            return (
              <li key={o.number} className="grid gap-1.5 rounded-xl border border-line/70 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="size-4 text-brand-700" />
                  <span className="font-semibold">{o.number}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", st.tone)}>{st.label}</span>
                  <span className="ml-auto font-semibold tabular-nums">{aed(o.total)}</span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-ink">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</p>
                <p className="text-xs text-muted-ink">{new Date(o.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function AccountView({ whatsapp = "" }: { whatsapp?: string }) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [account, setAccount] = useState<Account | null | "loading">("loading");
  const load = useCallback(() => {
    fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => setAccount(a?.customer ? { ...a, customer: { ...a.customer, addresses: a.customer.addresses ?? [] } } : null))
      .catch(() => setAccount(null));
  }, []);
  useEffect(load, [load]);

  if (account === "loading")
    return (
      <div className="mx-auto grid w-full max-w-4xl gap-3" aria-hidden>
        <div className="skeleton-shimmer h-36 rounded-2xl" />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="skeleton-shimmer h-48 rounded-2xl" />
          <div className="skeleton-shimmer h-48 rounded-2xl" />
        </div>
      </div>
    );
  if (!account)
    return (
      <SignIn
        onDone={() => {
          if (next?.startsWith("/")) router.push(next);
          else load();
        }}
      />
    );

  const c = account.customer;
  const name = firstName(c.name, c.email);
  const initials = (c.name || c.email).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="grid gap-3 sm:gap-4">
      {/* greeting */}
      <section className="relative overflow-hidden rounded-2xl bg-band px-5 py-5 text-white sm:px-7 sm:py-7">
        <LogoMark inverse className="pointer-events-none absolute -right-8 -bottom-10 h-auto w-44 opacity-[0.07] sm:w-60" />
        <div className="relative flex flex-wrap items-center gap-4">
          <span aria-hidden className="relative grid size-14 shrink-0 place-items-center rounded-full bg-white/10 font-heading text-lg font-bold ring-2 ring-white/20 sm:size-16 sm:text-xl">
            {initials}
            <span className="absolute -right-0.5 -bottom-0.5 size-4 rounded-[5px] bg-highlight ring-2 ring-band" />
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <p className="text-sm text-white/70">{dayGreeting()}</p>
            <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Hello, <span className="text-highlight">{name}</span> 👋
            </h1>
            <p className="truncate text-sm text-white/70">{c.email}</p>
          </div>
          <button type="button" onClick={async () => (activity("logout"), await post({ action: "logout" }), setAccount(null))} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/30 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10">
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </section>

      <div className="grid items-start gap-3 sm:gap-4 lg:grid-cols-2">
        <Details account={account} onSaved={load} />
        <Orders account={account} />
        <Addresses account={account} onSaved={load} whatsapp={whatsapp} />
      </div>
      {next?.startsWith("/checkout") && (
        <Link href="/checkout" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-900 px-6 text-[0.9375rem] font-semibold text-on-brand hover:bg-brand-800">
          Continue to checkout
        </Link>
      )}
    </div>
  );
}
