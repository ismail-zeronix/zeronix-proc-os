"use client";

import { useEffect, useState } from "react";
import type { DeliveryRules } from "./delivery";

export type { DeliveryRules } from "./delivery";

/**
 * Checkout options from the portal (/api/store): ways to pay, bank details, the delivery note and charges. Fetched once
 * per page view and shared by the cart, checkout and the order page. The delivery charge shown here is a preview; the
 * portal works it out again when the order is placed (src/lib/website/store-core.ts deliveryFee; lib/delivery.ts has the same rules).
 */

export type Payment = "card" | "request" | "cod" | "bank";

export interface StoreInfo {
  payments: Payment[];
  bankDetails: string;
  deliveryNote: string;
  delivery?: DeliveryRules;
  signIn: boolean;
  /** Card and bank transfer only for shoppers in the UAE (older portals leave it out: then every way to pay shows). */
  uaeOnlyPayments?: boolean;
  /** Show "Outside the UAE? Order on WhatsApp" in the cart and checkout. */
  abroadWhatsApp?: boolean;
}

const PAY_ORDER: Payment[] = ["card", "cod", "bank", "request"];

/** The ways to pay for a shopper in `country` ("" = not known, counted as the UAE). The portal checks the same. */
export function paymentsFor(info: StoreInfo | null, country: string): Payment[] {
  const all = info?.payments ?? ["request"];
  const abroad = !!country && country !== "AE";
  const left = info?.uaeOnlyPayments && abroad ? all.filter((p) => p !== "card" && p !== "bank") : all;
  // shown card first, then cash on delivery, bank transfer, and the order request last
  return left.length ? [...left].sort((a, b) => PAY_ORDER.indexOf(a) - PAY_ORDER.indexOf(b)) : ["request"];
}

let pending: Promise<StoreInfo | null> | null = null;

function load(): Promise<StoreInfo | null> {
  pending ??= fetch("/api/store")
    .then((r) => (r.ok ? (r.json() as Promise<StoreInfo>) : null))
    .catch(() => null)
    .then((s) => {
      if (!s) pending = null; // try again on the next mount
      return s;
    });
  return pending;
}

export function useStoreInfo(): StoreInfo | null {
  const [info, setInfo] = useState<StoreInfo | null>(null);
  useEffect(() => {
    let live = true;
    void load().then((s) => live && setInfo(s));
    return () => {
      live = false;
    };
  }, []);
  return info;
}
