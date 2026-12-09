"use client";

import { Check, CircleAlert, Copy, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Action } from "@/components/brand/action";
import { LogoMark } from "@/components/brand/logo";
import { aed } from "./fields";

type PayState = "checking" | "paid" | "pending" | "failed" | "closed" | "invalid";

const payment = (body: Record<string, string>) =>
  fetch("/api/order/payment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, data: (await r.json().catch(() => ({}))) as { state?: PayState; total?: string; payUrl?: string; error?: string } }))
    .catch(() => ({ ok: false, data: { error: "We could not reach the shop. Please check your connection." } as { state?: PayState; total?: string; payUrl?: string; error?: string } }));

/**
 * After checkout: the order number, what happens next, and the bank details when paying by transfer. For online
 * payment it asks the shop where the payment stands (the shop asks Nomod; coming back here proves nothing) and
 * offers to try again when it did not go through.
 */
export function OrderDone() {
  const sp = useSearchParams();
  const number = (sp.get("n") ?? "").slice(0, 20);
  const pay = sp.get("pay");
  const abroad = sp.get("d") === "export";
  const token = (sp.get("t") ?? "").slice(0, 64);
  const result = sp.get("r");
  const [total, setTotal] = useState(Number(sp.get("total") ?? 0));
  const [bank, setBank] = useState("");
  const [state, setState] = useState<PayState>(pay === "card" ? (token ? "checking" : "invalid") : "paid");
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (pay !== "bank") return;
    fetch("/api/store")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => setBank(s?.bankDetails ?? ""))
      .catch(() => {});
  }, [pay]);

  useEffect(() => {
    if (pay !== "card" || !token) return;
    let stop = false;
    let tries = 0;
    const check = async () => {
      const { ok, data } = await payment({ action: "check", number, token });
      if (stop) return;
      if (!ok) return setState("invalid");
      if (data.total) setTotal(Number(data.total));
      const s = data.state ?? "pending";
      // Nomod may need a few seconds to settle after sending the customer back: keep asking for about half a minute
      if (s === "pending" && result === "success" && ++tries < 12) {
        setState("checking");
        setTimeout(check, 2500);
        return;
      }
      setState(s);
    };
    void check();
    return () => {
      stop = true;
    };
  }, [pay, number, token, result]);

  const retry = async () => {
    setError("");
    setRetrying(true);
    const { ok, data } = await payment({ action: "retry", number, token });
    if (ok && data.payUrl && /^https?:\/\//.test(data.payUrl)) return window.location.assign(data.payUrl);
    setRetrying(false);
    if (ok && data.state) return setState(data.state);
    setError(data.error ?? "The payment page could not be opened. Please try again or call us.");
  };

  if (pay === "card" && state !== "paid") {
    const busy = state === "checking";
    return (
      <div className="mx-auto grid w-full max-w-lg justify-items-center gap-4 rounded-card border border-line/70 bg-panel p-6 text-center">
        {busy ? <LoaderCircle className="size-12 animate-spin text-brand-700" strokeWidth={1.5} /> : <CircleAlert className="size-12 text-amber-600" strokeWidth={1.5} />}
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">
          {busy ? "Checking your payment…" : state === "pending" ? "Payment not finished yet" : state === "closed" ? "This order was cancelled" : state === "invalid" ? "We could not find this payment" : "Payment did not go through"}
        </h1>
        {number && (
          <p className="text-sm text-muted-ink">
            Order <span className="font-semibold text-ink">{number}</span>
            {total > 0 && <> · {aed(total)}</>}
          </p>
        )}
        {!busy && state !== "closed" && state !== "invalid" && (
          <>
            <p className="text-sm text-ink">
              {result === "cancelled" ? "You left the payment page before paying." : "No money was taken."} Your order is saved: you can pay now, or call or chat with us and we will help.
            </p>
            <button
              type="button"
              onClick={retry}
              disabled={retrying}
              className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-900 px-6 text-[0.9375rem] font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60"
            >
              {retrying ? "Opening secure payment…" : "Try payment again"}
            </button>
          </>
        )}
        {state === "invalid" && <p className="text-sm text-ink">Please use the link from your checkout, or contact us with your order number.</p>}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <Action href="/contact" variant="outline" arrow={false}>
            Contact us
          </Action>
          <Action href="/account" variant="outline" arrow={false}>
            My orders
          </Action>
        </div>
      </div>
    );
  }

  const next: string[] = abroad
    ? ["We confirm stock and your cargo agent in Dubai.", "We send you photos of your items on WhatsApp.", "We deliver to your cargo agent, who inspects the goods.", "You pay after the inspection, and the goods are released for shipping."]
    : pay === "card"
      ? ["Your payment is received.", "We confirm stock and prepare your order.", "We call you to arrange delivery or collection."]
      : pay === "bank"
        ? ["Transfer the amount with your order number as the reference.", "We confirm once the payment arrives.", "We call you to arrange delivery or collection."]
        : pay === "cod"
          ? ["We confirm stock and prepare your order.", "We call you to arrange delivery.", "You pay by cash or card when it arrives."]
          : ["We confirm availability, usually within a working day.", "You get a payment link or invoice.", "We deliver or have it ready to collect."];

  return (
    <div className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl bg-panel shadow-[0_24px_70px_-34px_rgb(27_7_92/0.55)] ring-1 ring-line">
      {/* the branded header */}
      <div className="relative overflow-hidden bg-band px-6 pt-8 pb-7 text-center text-white">
        <LogoMark inverse className="pointer-events-none absolute -right-8 -bottom-10 h-auto w-44 opacity-[0.07]" />
        <span className="relative mx-auto grid size-16 place-items-center rounded-full bg-highlight text-band-btn-ink shadow-[0_0_0_8px_rgb(200_255_0/0.15)] motion-safe:animate-[placing-in_0.5s_ease-out]">
          <Check className="size-8" strokeWidth={3} />
        </span>
        <h1 className="relative mt-4 font-heading text-2xl font-semibold tracking-tight sm:text-3xl">{pay === "card" ? "Payment received, thank you!" : "Thank you for your order!"}</h1>
        <p className="relative mt-1 text-sm text-white/75">A confirmation is on its way to your email.</p>
        {number && (
          <div className="relative mx-auto mt-5 inline-flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5 ring-1 ring-white/15">
            <span className="grid text-left">
              <span className="text-[0.6875rem] tracking-[0.08em] text-white/60 uppercase">Order number</span>
              <span className="font-heading text-xl font-bold tracking-wide text-highlight">{number}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(number);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
        {total > 0 && <p className="relative mt-3 text-sm text-white/75">Total {aed(total)}</p>}
      </div>

      {/* what happens next */}
      <div className="grid gap-4 p-5 sm:p-6">
        <div>
          <h2 className="font-heading text-base font-semibold text-ink">What happens next</h2>
          <ol className="mt-3 grid gap-2.5">
            {next.map((t, i) => (
              <li key={t} className="flex items-start gap-3 text-sm text-ink">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-bold text-brand-900">{i + 1}</span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
        </div>
        {pay === "bank" && (
          <div className="grid w-full gap-1.5 rounded-xl bg-surface-soft p-4 text-left text-sm">
            <p className="font-semibold text-ink">Bank details (reference: {number || "your order number"})</p>
            <p className="whitespace-pre-wrap text-ink">{bank || "Bank details are in your confirmation email."}</p>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Action href="/products" className="w-full">
            Continue shopping
          </Action>
          <Action href="/account" variant="outline" arrow={false} className="w-full">
            Track my order
          </Action>
        </div>
        <p className="text-center text-xs text-muted-ink">
          Questions about your order?{" "}
          <Link href="/contact" className="font-semibold text-brand-900 hover:underline">
            Contact us
          </Link>{" "}
          with your order number.
        </p>
      </div>
    </div>
  );
}
