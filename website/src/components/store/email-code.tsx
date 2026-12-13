"use client";

import { Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorText } from "@/components/forms/error-text";
import { PhoneInput } from "@/components/forms/phone-input";
import { activity } from "@/lib/activity";
import type { Country } from "@/lib/countries";
import { focusFirst, hasErrors, invalidProps, rules, validate, type Errors } from "@/lib/validate";
import { cn } from "@/lib/utils";
import { input } from "./fields";
import { OtpInput } from "./otp-input";

/**
 * Sign in or register with an emailed 6-digit code: used by My account and the checkout. The checkout also asks for a
 * mobile (`phone`), so a shopper who never enters the code can still be called; someone with an account may skip it.
 */

export interface GatePhone {
  country: Country;
  onCountry: (c: Country) => void;
  value: string;
  onChange: (v: string) => void;
}

export async function accountPost(body: Record<string, unknown>) {
  const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = await res?.json().catch(() => ({}));
  return { ok: Boolean(res?.ok), error: (data?.error as string) ?? "Something went wrong. Please try again.", isNew: data?.isNew === true };
}

const button = "inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-5 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60";
const link = "font-semibold text-brand-800 hover:text-brand-950";

export function EmailCode({
  title,
  intro,
  phone,
  email,
  onEmail,
  onAsked,
  onDone,
  help,
  children,
}: {
  title: string;
  intro: string;
  phone?: GatePhone;
  email: string;
  onEmail: (v: string) => void;
  /** A code was asked for with these details. */
  onAsked?: () => void;
  /** Signed in; isNew = the account was made just now (a first sign-in is the registration). */
  onDone: (isNew: boolean) => void;
  /** Shown under the code boxes, and when a code could not be sent, for someone who cannot get in. */
  help?: React.ReactNode;
  /** Shown under the first step's fields. */
  children?: React.ReactNode;
}) {
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [emailOnly, setEmailOnly] = useState(false);
  const [errors, setErrors] = useState<Errors<"email" | "phone">>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [wait, setWait] = useState(0);
  const askPhone = phone && !emailOnly;

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const check = () => validate({ email, phone: phone?.value ?? "" }, { email: rules.email, ...(askPhone ? { phone: rules.phone(phone.country) } : {}) });
  const address = email.trim();

  const sendCode = async () => {
    setBusy(true);
    setMsg("");
    activity("email_typed", address);
    onAsked?.();
    const res = await accountPost({ action: "code", email: address });
    setBusy(false);
    if (!res.ok) return setMsg(res.error);
    activity("otp_sent", address);
    setStep("code");
    setCode("");
    setWait(30);
  };
  const verify = async (c = code) => {
    if (busy) return;
    if (c.length !== 6) return setMsg("Please enter the 6-digit code.");
    setBusy(true);
    setMsg("");
    const res = await accountPost({ action: "verify", email: address, code: c });
    setBusy(false);
    if (!res.ok) {
      activity("otp_fail", res.error);
      return setMsg(res.error);
    }
    activity("otp_ok", address);
    activity(res.isNew ? "register" : "login", address);
    onDone(res.isNew);
  };
  const problem = msg && (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
      {msg}
    </p>
  );

  if (step === "code")
    return (
      <div className="grid gap-5">
        <div>
          <h2 className="font-heading text-xl font-semibold text-ink">Check your email</h2>
          <p className="mt-1 text-sm text-muted-ink">
            We sent a 6-digit code to <b className="font-semibold break-all text-ink">{address}</b>. It works for 10 minutes.
          </p>
        </div>
        <form
          className="grid max-w-md gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <OtpInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} invalid={Boolean(msg)} />
          {problem}
          <button type="submit" disabled={busy || code.length !== 6} className={button}>
            {busy ? "Signing you in…" : phone ? "Continue" : "Sign in"}
          </button>
          <div className="flex items-center justify-between text-xs">
            <button type="button" className={link} onClick={() => (setStep("email"), setCode(""), setMsg(""))}>
              Use another email
            </button>
            <button type="button" disabled={wait > 0 || busy} className={cn(link, "disabled:text-muted-ink")} onClick={() => void sendCode()}>
              {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
            </button>
          </div>
          {help}
        </form>
      </div>
    );

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="font-heading text-xl font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-sm text-muted-ink">{intro}</p>
      </div>
      <form
        className="grid max-w-md gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const found = check();
          setErrors(found);
          if (hasErrors(found)) return focusFirst(e.currentTarget, found);
          void sendCode();
        }}
      >
        <div className="grid gap-1.5 text-sm">
          <label className="relative">
            <Mail aria-hidden className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink" />
            <input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={200}
              placeholder="you@company.com"
              aria-label="Email"
              className={cn(input, "h-12 pl-10 text-base")}
              value={email}
              onChange={(e) => (onEmail(e.target.value), setMsg(""), setErrors((x) => ({ ...x, email: undefined })))}
              onBlur={() => address && setErrors((x) => ({ ...x, email: check().email }))}
              {...invalidProps("email", errors.email)}
            />
          </label>
          <ErrorText name="email" error={errors.email} />
        </div>
        {askPhone && (
          <div className="grid gap-1.5 text-sm">
            <span className="font-semibold text-ink">Mobile (WhatsApp)</span>
            <PhoneInput
              name="phone"
              country={phone.country}
              onCountry={(c) => (phone.onCountry(c), setErrors((x) => ({ ...x, phone: undefined })))}
              value={phone.value}
              onChange={(v) => (phone.onChange(v), setErrors((x) => ({ ...x, phone: undefined })))}
              onBlur={() => phone.value.trim() && setErrors((x) => ({ ...x, phone: check().phone }))}
              error={errors.phone}
              inputClass={cn(input, "h-12 text-base")}
            />
            <ErrorText name="phone" error={errors.phone} />
          </div>
        )}
        {problem}
        {msg && help}
        <button type="submit" disabled={busy} className={button}>
          {busy ? "Sending the code…" : "Email me a code"}
        </button>
        {phone && (
          <button type="button" className={cn(link, "justify-self-start text-xs")} onClick={() => (setEmailOnly(!emailOnly), setErrors({}))}>
            {emailOnly ? "New here? Add your mobile" : "Already have an account? Use email only"}
          </button>
        )}
        {children}
      </form>
    </div>
  );
}
