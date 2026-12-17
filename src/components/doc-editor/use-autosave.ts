"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveDraft } from "@/app/(app)/sales/editor-actions";
import { putDraft } from "./leave-guard";
import { DOC_NAME, sums, type DocState } from "./state";

const WAIT = 2000;

/** What a draft is called in the Drafts list. */
const titleOf = (s: DocState, supplier: string) => ((s.type === "bill" || s.type === "po" ? [supplier, s.supplierRef].filter(Boolean).join(" · ") : s.company?.name) || s.lines.find((l) => l.name.trim())?.name.trim() || `New ${DOC_NAME[s.type]}`).slice(0, 200);

/**
 * Keeps what is typed as a draft on the server, 2 seconds after typing stops. One save at a time, always the newest text.
 * A new document's address gets `?draft=` after its first save, so a reload opens it again.
 */
export function useAutosave({ state, changed, enabled, docId, version, supplier, firstDraft }: { state: DocState; /** Goes up with every change by the person; 0 = nothing typed yet. */ changed: number; enabled: boolean; docId: number | null; version: number; supplier: string; firstDraft: { id: number; savedAt: string } | null }) {
  const [draftId, setDraftId] = useState(firstDraft?.id ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(firstDraft?.savedAt ?? null);
  const [saved, setSaved] = useState(0);
  const [problem, setProblem] = useState<"error" | "gone" | null>(null);
  // the newest values for the timer and the buttons
  const now = useRef({ state, changed, supplier });
  useEffect(() => {
    now.current = { state, changed, supplier };
  });
  const id = useRef(firstDraft?.id ?? null);
  const done = useRef(0);
  const stopped = useRef(false);
  const running = useRef<Promise<unknown>>(Promise.resolve());

  const write = useCallback(async (): Promise<number | null> => {
    const { state: s, changed: n, supplier: sup } = now.current;
    if (id.current && done.current === n) return id.current;
    try {
      const r = await saveDraft({ id: id.current, type: s.type, docId, version, title: titleOf(s, sup), total: sums(s).tax.total, data: s as unknown as Record<string, unknown> });
      if (!r) {
        stopped.current = true;
        setProblem("gone");
        return null;
      }
      done.current = n;
      if (id.current !== r.id) {
        id.current = r.id;
        setDraftId(r.id);
        if (!docId) putDraft(r.id);
      }
      setSaved(n);
      setSavedAt(r.savedAt);
      setProblem(null);
      return r.id;
    } catch {
      setProblem("error");
      return null;
    }
  }, [docId, version]);

  /** Saves what is typed now, after any save still running. The draft's id, or null when it could not be saved. */
  const flush = useCallback((): Promise<number | null> => {
    const next = running.current.then(write);
    running.current = next;
    return next;
  }, [write]);

  useEffect(() => {
    if (!enabled || !changed || changed === saved || stopped.current) return;
    const t = setTimeout(() => void (stopped.current || flush()), WAIT);
    return () => clearTimeout(t);
  }, [enabled, changed, saved, flush, state, problem]);

  return {
    draftId,
    savedAt,
    problem,
    unsaved: changed > 0 && changed !== saved,
    flush,
    /** No more drafts while the document itself is being saved; gives the draft it will use up. */
    pause: async () => {
      stopped.current = true;
      await running.current;
      return id.current;
    },
    resume: () => {
      stopped.current = false;
    },
    /** The draft was used or deleted elsewhere: keep what is on the screen as a new one. */
    startOver: () => {
      id.current = null;
      done.current = -1;
      stopped.current = false;
      setDraftId(null);
      void flush();
    },
  };
}
