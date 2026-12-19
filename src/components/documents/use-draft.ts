"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveDraft } from "@/app/(app)/drafts/actions";
import type { DraftKind } from "@/lib/draft-kinds";

export type DraftState = "none" | "saving" | "saved" | "failed" | "gone";

/**
 * Saves a new document's form by itself, a moment after the typing stops. `values` must be plain data (it is kept as it
 * is). The address gets `?draft=`, so a reload carries on. `finish()` before issuing: it waits for a save under way and
 * gives the draft's id, which the server deletes together with making the document; `resume()` when that failed.
 */
export function useDraft(kind: DraftKind, { id: startId, values, label, total, worth }: { id: number | null; values: Record<string, unknown>; label: string; total: number; /** Is there anything worth keeping yet? */ worth: boolean }) {
  const json = JSON.stringify(values);
  const [state, setState] = useState<DraftState>(startId ? "saved" : "none");
  const id = useRef(startId);
  const kept = useRef(json);
  const closed = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const latest = useRef({ json, label, total });
  useEffect(() => {
    latest.current = { json, label, total };
  });

  const flush = useCallback(async () => {
    // one save at a time, so a slow first one is not made twice
    while (running.current) await running.current;
    const now = latest.current;
    if (closed.current || now.json === kept.current) return;
    setState("saving");
    running.current = (async () => {
      try {
        const r = await saveDraft({ id: id.current, kind, label: now.label, total: now.total, values: JSON.parse(now.json) });
        if (!r) {
          closed.current = true;
          setState("gone");
          return;
        }
        if (id.current !== r.id) {
          id.current = r.id;
          const url = new URL(window.location.href);
          url.searchParams.set("draft", String(r.id));
          window.history.replaceState(null, "", url);
        }
        kept.current = now.json;
        setState("saved");
      } catch {
        // offline, or signed out: the form still has everything, and the next change tries again
        setState("failed");
      }
    })();
    await running.current;
    running.current = null;
  }, [kind]);

  useEffect(() => {
    if (!worth || closed.current || json === kept.current) return;
    const t = setTimeout(() => void flush(), 1200);
    return () => clearTimeout(t);
  }, [json, worth, flush]);

  const finish = useCallback(async () => {
    closed.current = true;
    while (running.current) await running.current;
    return id.current;
  }, []);
  const resume = useCallback(() => {
    closed.current = false;
  }, []);
  return { state, finish, resume };
}
