"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/brand/logo";

/**
 * The screen between "Place order" and the thank-you page (owner 2026-11-29): the brand mark breathing, and a line
 * that changes every moment ("Checking stock…", "Reserving your items…") with a light sweeping through the words,
 * so the wait reads as work being done. Shown for at least MIN_MS even when the shop answers at once.
 */

export const PLACING_MIN_MS = 2600;

const LINES = ["Checking stock", "Reserving your items", "Confirming your prices", "Preparing your order number", "Almost there"];
const CARD_LINES = ["Checking stock", "Reserving your items", "Opening secure payment"];

export function PlacingOrder({ card = false }: { card?: boolean }) {
  const lines = card ? CARD_LINES : LINES;
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => Math.min(n + 1, lines.length - 1)), 750);
    return () => clearInterval(t);
  }, [lines.length]);

  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-[60] grid place-items-center bg-brand-950/85 p-6 backdrop-blur-sm">
      <div className="grid justify-items-center gap-6 text-center text-white">
        <span className="relative grid size-24 place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-3xl bg-white/10 motion-safe:animate-ping" />
          <span className="relative grid size-24 place-items-center rounded-3xl bg-white/10 ring-1 ring-white/20">
            <LogoMark inverse className="h-auto w-12 motion-safe:animate-[placing-breathe_1.6s_ease-in-out_infinite]" />
          </span>
        </span>
        <p key={i} className="placing-text font-heading text-xl font-semibold sm:text-2xl motion-safe:animate-[placing-in_0.35s_ease-out]">
          {lines[i]}
          <span className="placing-dots" aria-hidden />
        </p>
        <p className="text-sm text-white/60">Please keep this page open</p>
      </div>
    </div>
  );
}
