"use client";

import { sessionUtm } from "./track";

/**
 * Google Analytics 4 lead events (the gtag loaded in app/layout.tsx from GA_MEASUREMENT_ID, live site only).
 * Key events to mark in GA4 (Admin › Events): generate_lead, whatsapp_click, phone_click.
 * Every event carries page_path, the product when the visitor is on (or asking about) one, and this session's
 * utm_source / utm_medium / utm_campaign. Before gtag has loaded the event waits in dataLayer; with no GA (local,
 * test) nothing happens.
 */

type Gtag = (command: "event", name: string, params: Record<string, unknown>) => void;

// gtag loads lazily (after the page has loaded): wait for it up to 15 s so the event never lands before GA's config
function fire(name: string, params: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { gtag?: Gtag };
  let tries = 0;
  const go = () => {
    if (typeof w.gtag === "function") return w.gtag("event", name, params);
    if (++tries < 30) setTimeout(go, 500);
  };
  go();
}

/** The product slug of a /products/{category}/{slug} page, else "". */
export function productOnPage(path = location.pathname): string {
  const m = /^\/products\/[^/]+\/([^/?#]+)/.exec(path);
  return m ? decodeURIComponent(m[1]) : "";
}

export function gaEvent(name: "generate_lead" | "whatsapp_click" | "phone_click", params: { product?: string; form_name?: string } = {}) {
  if (typeof window === "undefined") return;
  const utm = sessionUtm();
  const all: Record<string, string> = {
    page_path: location.pathname,
    ...(params.form_name ? { form_name: params.form_name } : {}),
    ...(params.product ? { product: params.product.slice(0, 100) } : {}),
    ...(utm.source ? { utm_source: utm.source } : {}),
    ...(utm.medium ? { utm_medium: utm.medium } : {}),
    ...(utm.campaign ? { utm_campaign: utm.campaign } : {}),
  };
  fire(name, all);
}

/** A cart line as GA4 ecommerce wants it. */
export interface GaItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
}

/** GA4 ecommerce: add_to_cart and purchase, in AED. */
export function gaCommerce(name: "add_to_cart" | "purchase", value: number, items: GaItem[], transactionId?: string) {
  fire(name, { currency: "AED", value: Math.round(value * 100) / 100, items, ...(transactionId ? { transaction_id: transactionId } : {}) });
}

/**
 * GA4 promotion and list events from the data-promo marks: an offer section ("cp:{offer}:{section}") is a promotion,
 * a collection ("col:{slug}") an item list.
 */
export function gaPromo(kind: "view" | "select", promo: string) {
  const [type, slug, section] = promo.split(":");
  if (!slug) return;
  if (type === "cp") fire(kind === "view" ? "view_promotion" : "select_promotion", { promotion_id: slug, promotion_name: slug, creative_slot: section ?? "" });
  else if (type === "col") fire(kind === "view" ? "view_item_list" : "select_item", { item_list_id: slug, item_list_name: slug });
}
