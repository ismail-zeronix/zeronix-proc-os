"use client";

import { useEffect } from "react";

/**
 * While a /design-system page is open, the whole document wears the SaaS look, so menus, dialogs and toasts (drawn at
 * the end of <body>, outside the page's own data-theme wrapper) match it too. Put back on leaving.
 */
export function ForceSaasTheme() {
  useEffect(() => {
    const html = document.documentElement;
    const before = html.dataset.theme;
    html.dataset.theme = "saas";
    return () => {
      if (before) html.dataset.theme = before;
      else delete html.dataset.theme;
    };
  }, []);
  return null;
}
