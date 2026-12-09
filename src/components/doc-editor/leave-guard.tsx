"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { holdPage } from "@/lib/leave";

/** Names the draft in this page's address, without loading anything. */
export function putDraft(id: number | null) {
  if (!id) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("draft") === String(id)) return;
  url.searchParams.set("draft", String(id));
  window.history.replaceState(null, "", url.pathname + url.search);
}

/** A Yes / No question over the page. */
export function YesNo({ question, text, yes, onYes, onNo }: { question: string | null; text: string; yes?: string; onYes: () => void; onNo: () => void }) {
  return (
    <AlertDialog open={!!question} onOpenChange={(o) => !o && onNo()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{question}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>No, stay here</AlertDialogCancel>
          <AlertDialogAction onClick={onYes}>{yes ?? "Yes"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Asks before the page is left, while `on`. Links: a click anywhere on a same-site link is held. Back: one extra history
 * entry sits in front of the page, so the first Back lands on it and asks. Closing or reloading the tab shows the
 * browser's own warning, only while `unsaved`.
 *
 * `draft`: the draft of a new document; the page's own history entry gets it in its address, so coming back opens it.
 * `release()` takes the extra entry away again; call it before moving on after a save.
 */
export function useLeaveGuard(on: boolean, unsaved: boolean, draft: number | null) {
  const router = useRouter();
  const draftNow = useRef(draft);
  useEffect(() => {
    draftNow.current = draft;
  });
  const [go, setGo] = useState<{ run: () => void } | null>(null);
  const off = useRef(false);
  const pushed = useRef(false);

  const release = useCallback(async () => {
    off.current = true;
    holdPage(null);
    if (!pushed.current) return;
    pushed.current = false;
    await new Promise<void>((done) => {
      const t = setTimeout(done, 400);
      window.addEventListener(
        "popstate",
        () => {
          clearTimeout(t);
          // after Next has handled the step back
          setTimeout(() => {
            putDraft(draftNow.current);
            done();
          }, 0);
        },
        { once: true },
      );
      window.history.back();
    });
  }, []);

  useEffect(() => {
    if (!on) return;
    off.current = false;
    if (!pushed.current) {
      window.history.pushState(null, "", window.location.href);
      pushed.current = true;
    }
    holdPage((run, href) => {
      const same = !!href && new URL(href, window.location.href).pathname === window.location.pathname;
      setGo({
        run: async () => {
          await release();
          // the same page again (New invoice from a new invoice): a real load, so it starts empty
          if (same) window.location.assign(href);
          else run();
        },
      });
    }, 1);
    const onPop = () => {
      if (off.current || !pushed.current) return;
      pushed.current = false;
      putDraft(draftNow.current);
      setGo({
        run: () => {
          off.current = true;
          holdPage(null);
          window.history.back();
        },
      });
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      holdPage(null);
    };
  }, [on, release]);

  // links: held while typing is in progress; to this same page, always a real load
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (off.current || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.hash && url.pathname === window.location.pathname)) return;
      const href = url.pathname + url.search;
      const same = url.pathname === window.location.pathname;
      if (!on && !same) return;
      e.preventDefault();
      e.stopPropagation();
      if (!on) return window.location.assign(href);
      setGo({
        run: async () => {
          await release();
          if (same) window.location.assign(href);
          else router.push(href);
        },
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [on, release, router]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!off.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return {
    asking: !!go,
    yes: () => {
      const g = go;
      setGo(null);
      g?.run();
    },
    no: () => {
      setGo(null);
      // the question came from Back: put the extra entry in front again
      if (on && !pushed.current) {
        window.history.pushState(null, "", window.location.href);
        pushed.current = true;
      }
    },
    release,
  };
}
