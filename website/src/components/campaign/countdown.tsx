"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const parts = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [
    { v: Math.floor(s / 86400), l: "Days" },
    { v: Math.floor((s % 86400) / 3600), l: "Hours" },
    { v: Math.floor((s % 3600) / 60), l: "Min" },
    { v: s % 60, l: "Sec" },
  ];
};

/**
 * Time left to a campaign's real start or end (never a made-up deadline). Drawn after the page loads, so the server
 * and the browser never disagree about the seconds; it says so once the time has passed.
 */
export function Countdown({ to, done = "This offer has ended", size = "md", className }: { to: string; done?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? null : new Date(to).getTime() - now;
  if (left !== null && left <= 0) return <p className={cn("font-semibold", className)}>{done}</p>;
  const box = { sm: "min-w-11 px-1.5 py-1 text-lg", md: "min-w-14 px-2 py-1.5 text-2xl sm:min-w-16 sm:text-3xl", lg: "min-w-16 px-2.5 py-2 text-3xl sm:min-w-20 sm:text-5xl" }[size];
  return (
    <div className={cn("flex gap-1.5 sm:gap-2", className)} role="timer" aria-live="off">
      {(left === null ? parts(0).map((p) => ({ ...p, v: -1 })) : parts(left)).map((p) => (
        <span key={p.l} className={cn("grid justify-items-center rounded-xl bg-black/25 font-heading leading-none font-bold tabular-nums backdrop-blur-sm", box)}>
          <span className="text-[var(--cp-highlight)]">{p.v < 0 ? "––" : String(p.v).padStart(2, "0")}</span>
          <span className="mt-1 text-[0.625rem] font-medium tracking-wide uppercase opacity-80 sm:text-[0.6875rem]">{p.l}</span>
        </span>
      ))}
    </div>
  );
}
