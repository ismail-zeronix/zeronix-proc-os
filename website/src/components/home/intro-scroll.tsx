"use client";

import { useEffect, useRef } from "react";

/**
 * A sideways-scrolling list that, once on screen, glides from the left edge towards the middle (owner 2026-11-29: the
 * desktop category row), so visitors see there is more to the right. Runs once, only when the row overflows, and stops
 * at the first wheel, touch, drag or key from the visitor. Off for people who ask for reduced motion.
 */
export function IntroScroll({ children, className, label, from = 1024 }: { children: React.ReactNode; className?: string; label: string; from?: number }) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.innerWidth < from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let timer = 0;
    let stopped = false;
    const stop = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    const glide = () => {
      const target = (el.scrollWidth - el.clientWidth) / 2;
      if (target < 40 || stopped) return;
      const start = performance.now();
      const dur = 1800;
      const step = (t: number) => {
        if (stopped) return;
        const p = Math.min(1, (t - start) / dur);
        const ease = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2; // ease in-out
        el.scrollLeft = target * ease;
        if (p < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    // start when the row is actually seen
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        timer = window.setTimeout(glide, 600);
      },
      { threshold: 0.6 },
    );
    seen.observe(el);
    const events = ["wheel", "pointerdown", "touchstart", "keydown"] as const;
    events.forEach((ev) => el.addEventListener(ev, stop, { passive: true }));
    return () => {
      stop();
      seen.disconnect();
      events.forEach((ev) => el.removeEventListener(ev, stop));
    };
  }, [from]);

  return (
    <ul ref={ref} aria-label={label} className={className}>
      {children}
    </ul>
  );
}
