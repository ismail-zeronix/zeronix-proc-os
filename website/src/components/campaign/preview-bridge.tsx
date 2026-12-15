"use client";

import { useEffect } from "react";

/**
 * Only on a builder preview (inside the portal's frame): clicking a section opens it in the builder, and the builder's
 * selection scrolls here and outlines it. Links do not navigate away from the preview.
 */
export function PreviewBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    const mark = (id: string, scroll: boolean) => {
      document.querySelectorAll("[data-cp-section]").forEach((el) => el.toggleAttribute("data-cp-selected", el.getAttribute("data-cp-section") === id));
      const el = document.querySelector(`[data-cp-section="${CSS.escape(id)}"]`);
      if (el && scroll) el.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; id?: string };
      if (e.source === window.parent && d?.type === "cp-select" && typeof d.id === "string") mark(d.id, true);
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-cp-section]");
      if ((e.target as Element | null)?.closest?.("a")) e.preventDefault();
      if (!el) return;
      const id = el.getAttribute("data-cp-section")!;
      mark(id, false);
      window.parent.postMessage({ type: "cp-pick", id }, "*");
    };
    window.addEventListener("message", onMessage);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  return null;
}
