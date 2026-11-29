"use client";

import { useSyncExternalStore } from "react";
import { BrandMark } from "@/components/brand/graphics";

const noop = () => () => {};

/**
 * The launch screen of the installed app: the mark, the name and a thin loading bar (navy for Zeronix, midnight indigo
 * for the SaaS look, theme-saas.css). It is in the first HTML, so it covers the page until React has started, then
 * fades out. CSS only shows it in standalone mode (installed app), so browser tabs never see it, and it is in the root
 * layout, so moving between pages never shows it again. There is no timer: it goes as soon as the app is ready (a CSS
 * fallback hides it after a few seconds if scripts fail).
 */
export function AppSplash({ name, sub, saas }: { name: string; sub: string; saas: boolean }) {
  // false in the server HTML and during hydration, true straight after: the fade starts once the app is interactive
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return (
    <div className="app-splash" data-done={ready || undefined} aria-hidden="true">
      <div className="app-splash-inner">
        {saas ? (
          <span className="app-splash-tile">
            <BrandMark width={44} height={44} accent="#49CA96" style={{ color: "#ffffff" }} />
          </span>
        ) : (
          <svg width="72" height="72" viewBox="0 0 512 512" aria-hidden="true">
            <rect width="512" height="512" rx="112" fill="#111C2E" />
            <path d="M0 0H100V20.5L29.5 79.5H100V100H0V79.5L70.5 20.5H0Z" fill="#35C7A5" transform="translate(143.36 143.36) scale(2.2528)" />
          </svg>
        )}
        <p className="app-splash-name">{name}</p>
        <p className="app-splash-sub">{sub}</p>
        <div className="app-splash-bar">
          <span />
        </div>
      </div>
    </div>
  );
}
