"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * Notices when a signed-in customer's session was ended by the shop or from another device: the page reloads and says
 * so (the cart stays in the browser). Asks only while signed in (the zx_signed cookie), on returning to the tab and once
 * a minute while it is in view. A session that simply ran out is left to the page: the checkout opens its code step.
 */

const EVERY_MS = 60_000;
export const SIGNED_OUT = "zx-signed-out";
/** Set just before the reload, so the fresh page shows the notice once (per tab). */
const NOTICE = "zx-ended";
const flag = () => document.cookie.match(/(?:^|; )zx_signed=([a-z0-9]+)/)?.[1];

/** The shop ended the sign-in: reload and say so. */
function reload() {
  try {
    sessionStorage.setItem(NOTICE, "1");
  } catch {
    /* private window: reloads without the notice */
  }
  location.reload();
}

/** Asks the shop whether the sign-in still holds; if not, the page reloads (ended by the shop) or is told (ran out). */
export async function checkSession() {
  const r = await fetch("/api/account?check=1", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
  if (r?.signedIn !== false) return;
  // another request of this page may have heard "ended" first; the cookie then says so
  if (r.ended || flag() === "ended") reload();
  else window.dispatchEvent(new Event(SIGNED_OUT));
}

export function SessionWatch() {
  const [told, setTold] = useState(false);

  useEffect(() => {
    let last = 0;
    let busy = false;
    let signedIn = false;
    const look = async () => {
      if (busy) return;
      // another tab heard it first
      if (signedIn && flag() === "ended") {
        busy = true;
        return reload();
      }
      signedIn = flag() === "1";
      if (!signedIn || document.visibilityState !== "visible" || Date.now() - last < 5000) return;
      busy = true;
      last = Date.now();
      await checkSession();
      busy = false;
    };
    const notice = setTimeout(() => {
      try {
        if (!sessionStorage.getItem(NOTICE)) return;
        sessionStorage.removeItem(NOTICE);
        setTold(true);
      } catch {
        /* no notice */
      }
    }, 0);
    void look();
    const t = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      clearTimeout(notice);
      clearInterval(t);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, []);

  if (!told) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-band px-4 py-3 text-sm text-white shadow-lg">
      <span className="flex-1">
        You were signed out. Please sign in again.{" "}
        <Link href="/account" onClick={() => setTold(false)} className="font-semibold text-highlight hover:underline">
          Sign in
        </Link>
      </span>
      <button type="button" onClick={() => setTold(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full hover:bg-white/10">
        <X className="size-4" />
      </button>
    </div>
  );
}
