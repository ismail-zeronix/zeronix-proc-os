"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * The 6-digit sign-in code as six boxes (owner 2026-11-29). Typing moves to the next box, Backspace goes back, a pasted
 * or autofilled code (autocomplete="one-time-code") fills every box at once. `onComplete` fires when all six are in.
 */
export function OtpInput({ value, onChange, onComplete, length = 6, disabled, invalid }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; length?: number; disabled?: boolean; invalid?: boolean }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  const set = (next: string, focus: number) => {
    const v = next.replace(/\D/g, "").slice(0, length);
    onChange(v);
    boxes.current[Math.min(focus, length - 1)]?.focus();
    if (v.length === length) onComplete?.(v);
  };

  return (
    <div className="flex justify-between gap-1.5 sm:gap-2" role="group" aria-label="Sign-in code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          maxLength={i === 0 ? length : 1}
          autoFocus={i === 0}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (!typed) return set(value.slice(0, i) + value.slice(i + 1), i);
            // a whole code pasted or autofilled into one box
            if (typed.length > 1) return set(value.slice(0, i) + typed, i + typed.length);
            set(value.slice(0, i) + typed + value.slice(i + 1), i + 1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) {
              e.preventDefault();
              set(value.slice(0, i - 1) + value.slice(i), i - 1);
            } else if (e.key === "ArrowLeft" && i > 0) boxes.current[i - 1]?.focus();
            else if (e.key === "ArrowRight" && i < length - 1) boxes.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").replace(/\D/g, "");
            if (!text) return;
            e.preventDefault();
            set(text, text.length);
          }}
          className={cn(
            "h-13 w-full min-w-0 rounded-xl border-2 bg-white text-center font-heading text-2xl font-bold text-ink caret-brand-900 transition-colors outline-none sm:h-14",
            invalid ? "border-red-400" : d ? "border-brand-900 bg-surface-soft" : "border-line focus:border-brand-700",
            "focus:ring-4 focus:ring-brand-700/15 disabled:opacity-60",
          )}
        />
      ))}
    </div>
  );
}
