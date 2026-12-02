"use client";

import { Cookie, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CONSENT_KEY, CONSENT_VERSION, OPEN_CONSENT_EVENT, googleConsent, readConsent, type Consent } from "@/lib/consent";
import { cn } from "@/lib/utils";

/**
 * The cookie banner for Google Consent Mode v2 (lib/consent.ts). Shown until the visitor chooses: Accept all, Reject
 * all, or Choose (Analytics and Marketing separately). The choice updates Google's consent at once, is kept in
 * localStorage, and loads Microsoft Clarity only when analytics is allowed. "Cookie settings" in the footer reopens it.
 * Desktop: a card at the bottom left (clear of the chat button). Phones: above the tab bar.
 */

type Gtag = (...args: unknown[]) => void;

function loadClarity(id: string) {
  const w = window as unknown as { clarity?: unknown; __zxClarity?: boolean };
  if (!id || w.__zxClarity) return;
  w.__zxClarity = true;
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.clarity.ms/tag/${encodeURIComponent(id)}?ref=bwt`;
  // the queue Clarity expects before its script arrives
  (w as unknown as { clarity: (...a: unknown[]) => void }).clarity =
    (w.clarity as (...a: unknown[]) => void) ??
    function (...a: unknown[]) {
      const q = ((window as unknown as { clarity: { q?: unknown[] } }).clarity.q ??= []);
      q.push(a);
    };
  document.head.appendChild(s);
}

function apply(c: Pick<Consent, "analytics" | "marketing">, clarityId: string) {
  const w = window as unknown as { gtag?: Gtag; dataLayer?: unknown[] };
  w.gtag?.("consent", "update", googleConsent(c));
  w.dataLayer?.push({ event: "consent_update", consent_analytics: c.analytics, consent_marketing: c.marketing });
  if (c.analytics) loadClarity(clarityId);
}

export function ConsentBanner({ clarityId = "" }: { clarityId?: string }) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(true);

  useEffect(() => {
    const saved = readConsent();
    if (saved) {
      // the defaults script already told Google; Clarity still has to be started on each page load
      if (saved.analytics) loadClarity(clarityId);
    } else {
      // a short delay, so the banner never competes with the first paint
      const t = setTimeout(() => setOpen(true), 1200);
      return () => clearTimeout(t);
    }
  }, [clarityId]);

  useEffect(() => {
    const reopen = () => {
      const saved = readConsent();
      setAnalytics(saved?.analytics ?? true);
      setMarketing(saved?.marketing ?? true);
      setChoosing(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  const save = useCallback(
    (c: Pick<Consent, "analytics" | "marketing">) => {
      const full: Consent = { v: CONSENT_VERSION, ...c, at: new Date().toISOString() };
      try {
        localStorage.setItem(CONSENT_KEY, JSON.stringify(full));
      } catch {
        /* private window: the choice holds for this page only */
      }
      apply(c, clarityId);
      setOpen(false);
      setChoosing(false);
    },
    [clarityId],
  );

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-title"
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-2xl bg-panel p-4 shadow-[0_18px_50px_-20px_rgb(27_7_92/0.5)] ring-1 ring-line motion-safe:animate-[placing-in_0.3s_ease-out] sm:p-5 lg:right-auto lg:bottom-5 lg:left-5 lg:mx-0"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-band text-highlight">
          <Cookie className="size-5" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 id="consent-title" className="font-heading text-base font-semibold text-ink">
            Your privacy, your choice
          </h2>
          <p className="text-[0.8125rem] leading-relaxed text-muted-ink">
            We use cookies to understand how the site is used and to measure our ads. You choose; the site works either way.{" "}
            <Link href="/privacy" className="font-semibold text-brand-900 underline-offset-2 hover:underline">
              Privacy policy
            </Link>
          </p>
        </div>
        {choosing && (
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-ink hover:bg-surface-soft">
            <X className="size-4" />
          </button>
        )}
      </div>

      {choosing && (
        <div className="mt-3 grid gap-2">
          <Toggle label="Necessary" text="Your cart, sign-in and this choice. Always on." on disabled />
          <Toggle label="Analytics" text="Google Analytics and Microsoft Clarity: which pages help, where people get stuck." on={analytics} onChange={setAnalytics} />
          <Toggle label="Marketing" text="Measuring and improving our Google ads." on={marketing} onChange={setMarketing} />
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {choosing ? (
          <>
            <button type="button" onClick={() => save({ analytics, marketing })} className="col-span-2 inline-flex h-10 items-center justify-center rounded-lg bg-brand-900 text-sm font-semibold text-on-brand hover:bg-brand-800">
              Save my choice
            </button>
            <button type="button" onClick={() => save({ analytics: false, marketing: false })} className={secondary}>
              Reject all
            </button>
            <button type="button" onClick={() => save({ analytics: true, marketing: true })} className={secondary}>
              Accept all
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => save({ analytics: false, marketing: false })} className={secondary}>
              Reject all
            </button>
            <button type="button" onClick={() => save({ analytics: true, marketing: true })} className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-900 text-sm font-semibold text-on-brand hover:bg-brand-800">
              Accept all
            </button>
            <button type="button" onClick={() => setChoosing(true)} className="col-span-2 text-xs font-semibold text-brand-900 hover:underline">
              Choose what to allow
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const secondary = "inline-flex h-10 items-center justify-center rounded-lg border border-line text-sm font-semibold text-ink hover:border-brand-900";

function Toggle({ label, text, on, onChange, disabled }: { label: string; text: string; on: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-3 rounded-xl border border-line p-3", disabled ? "bg-surface-soft/60" : "cursor-pointer hover:border-brand-700")}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-sm font-semibold text-ink">{label}</span>
        <span className="text-xs text-muted-ink">{text}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors", on ? "bg-brand-900" : "bg-line", disabled && "opacity-60")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[1.125rem]" : "translate-x-0.5")} />
      </span>
    </label>
  );
}

/** The footer's "Cookie settings" link: opens the banner again. */
export function CookieSettingsLink({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CONSENT_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}
