"use client";

import { useEffect } from "react";

/**
 * Same-page #links (the export page's region tabs, "On this page" in guides, #list on the wholesale page) glide to
 * their section (owner 2026-11-29). Done with our own short animation, not `behavior: "smooth"`: Chrome turns every
 * smooth scroll into a jump when Windows "Animation effects" is off, which is how the owner's own PC is set. The glide
 * is quick (under half a second) and only follows a click. The address gets the #id once the glide is over, because
 * Next.js jumps straight to a #id when the history changes.
 */

const HEADER_GAP = 112; // the sticky header and category bar (scroll-mt-28)

function glideTo(top: number, ms: number) {
  const from = window.scrollY;
  const dist = top - from;
  if (Math.abs(dist) < 2) return Promise.resolve();
  const start = performance.now();
  // the page can still be scrolled by the visitor; any wheel or touch stops the glide where it is
  let stopped = false;
  const stop = () => (stopped = true);
  window.addEventListener("wheel", stop, { once: true, passive: true });
  window.addEventListener("touchstart", stop, { once: true, passive: true });
  return new Promise<void>((resolve) => {
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const ease = 1 - (1 - p) ** 3; // ease-out
      window.scrollTo({ top: from + dist * ease, behavior: "instant" as ScrollBehavior });
      if (p < 1 && !stopped) requestAnimationFrame(step);
      else {
        window.removeEventListener("wheel", stop);
        window.removeEventListener("touchstart", stop);
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

export function SmoothAnchors() {
  // every page opens at the top (owner 2026-11-29): the browser does not put back where the visitor was last time,
  // unless the address names a section (#id)
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!location.hash) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[href*='#']");
      if (!a || a.target) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search || !url.hash) return;
      const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!el) return;
      e.preventDefault();
      const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || HEADER_GAP;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - margin);
      const ms = Math.min(700, 250 + Math.abs(top - window.scrollY) / 12);
      void glideTo(top, ms).then(() => {
        if (location.hash !== url.hash) history.replaceState(history.state, "", url.hash);
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
