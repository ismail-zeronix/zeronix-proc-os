"use client";

import { useEffect, useSyncExternalStore } from "react";
import { track } from "./track";
import { countryByCode, UAE, type Country } from "./countries";
import { locateCountry } from "./locate";

/**
 * Where the shopper wants delivery (owner 2026-12-13, the way Microless does it): the "Deliver to" choice in the header.
 * The UAE gives the normal checkout with online payment; any other country gives an order request with no payment.
 * The delivery country decides it, not where the shopper browses from. Kept in this browser only.
 * Which wins: the shopper's own choice, then a signed-in customer's saved country, then the IP guess on the first visit.
 * Changing it never touches the cart. The portal checks the same rule (store-core.ts checkoutMode).
 */

export type CheckoutMode = "online" | "request";
type Source = "manual" | "profile" | "ip";
type Saved = { code: string; source: Source };

const KEY = "zx-deliver-to";
const EVENT = "zx-deliver-to";
let cache: { raw: string | null; saved: Saved | null } = { raw: null, saved: null };

function read(): Saved | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (raw === cache.raw) return cache.saved;
  let saved: Saved | null = null;
  try {
    const v = JSON.parse(raw ?? "null");
    if (v && countryByCode(v.code) && ["manual", "profile", "ip"].includes(v.source)) saved = { code: v.code, source: v.source };
  } catch {
    /* damaged: asked again */
  }
  cache = { raw, saved };
  return saved;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const RANK: Record<Source, number> = { ip: 0, profile: 1, manual: 2 };

export const deliverTo = {
  /** A weaker source never replaces a stronger one (an IP guess never undoes the shopper's own choice). */
  set(code: string, source: Source) {
    const before = read();
    if (!countryByCode(code) || (before && RANK[before.source] > RANK[source])) return;
    if (before?.code === code && before.source === source) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ code, source }));
    } catch {
      /* private window: this page only */
    }
    window.dispatchEvent(new Event(EVENT));
    if (source === "manual" && before?.code !== code) track("delivery_country_changed", code);
  },
  get: (): Country => countryByCode(read()?.code) ?? UAE,
};

export const checkoutModeOf = (code: string): CheckoutMode => (!code || code === "AE" ? "online" : "request");

let locating = false;

/** The delivery country (the UAE until known). The first visit asks the IP once; nothing pops up. */
export function useDeliveryCountry(): Country {
  const saved = useSyncExternalStore(subscribe, read, () => null);
  useEffect(() => {
    if (read() || locating) return;
    locating = true;
    void locateCountry().then((c) => deliverTo.set(c.code, "ip"));
  }, []);
  return countryByCode(saved?.code) ?? UAE;
}

export function useCheckoutMode(): CheckoutMode {
  return checkoutModeOf(useDeliveryCountry().code);
}
