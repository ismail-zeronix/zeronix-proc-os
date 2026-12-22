"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, type RefObject } from "react";

/**
 * Marks the words of the list's search (`?q=`) wherever they appear inside `root`, with the browser's own highlights
 * (CSS Custom Highlight API): no extra elements, so nothing in the layout moves. Browsers without it show no marks.
 */
export function useSearchHighlight(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const q = useSearchParams().get("q") ?? "";
  useEffect(() => {
    const el = root.current;
    const reg = typeof CSS !== "undefined" ? (CSS as unknown as { highlights?: Map<string, unknown> }).highlights : undefined;
    const HighlightCtor = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!el || !reg || !HighlightCtor) return;
    const words = q
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 6);
    if (!words.length) {
      reg.delete("search");
      return;
    }
    const ranges: Range[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n && ranges.length < 500; n = walk.nextNode()) {
      const text = (n.nodeValue ?? "").toLowerCase();
      for (const w of words) {
        for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + w.length)) {
          const r = new Range();
          r.setStart(n, at);
          r.setEnd(n, at + w.length);
          ranges.push(r);
        }
      }
    }
    reg.set("search", new HighlightCtor(...ranges));
    return () => void reg.delete("search");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, root, ...deps]);
}
