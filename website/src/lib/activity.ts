"use client";

import { useSyncExternalStore } from "react";
import { firstTouch, session } from "./track";

/**
 * What a shopper does, for sales (2026-12-03):
 * - activity(): key steps (added to cart, checkout, signed in, code sent...) go to their website chat, through the chat
 *   widget, so the agent sees them beside the pages they opened. Steps before the widget has loaded wait in a queue
 *   it picks up.
 * - syncCart(): the cart (it lives in this browser) is copied to the shop each time it changes, with the contact
 *   details typed at checkout, so Website › Abandoned carts can see and remind them.
 * - the offer from a reminder email, kept until they order or it ends.
 */

export type ShopActivity =
  | "cart_add"
  | "cart_remove"
  | "checkout"
  | "order"
  | "pay"
  | "login"
  | "register"
  | "logout"
  | "email_typed"
  | "otp_sent"
  | "otp_ok"
  | "otp_fail"
  | "quote"
  | "cart_recovered";

type ChatApi = { track?: (kind: string, label?: string, url?: string) => void };

export function activity(kind: ShopActivity, label = "") {
  try {
    const w = window as unknown as { ZeronixChat?: ChatApi; __zxActivity?: [string, string, string][] };
    const url = location.href.split("#")[0];
    if (w.ZeronixChat?.track) return w.ZeronixChat.track(kind, label.slice(0, 200), url);
    const q = (w.__zxActivity ??= []);
    q.push([kind, label.slice(0, 200), url]);
    if (q.length > 20) q.shift();
  } catch {
    /* never in the way of shopping */
  }
}

// ---------- the cart, copied to the shop ----------

const CART_ID = "zx-cart-id";

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function randomId(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** This browser's cart id; a new one after each order (newCartId). */
export function cartId(): string {
  const s = local();
  const had = s?.getItem(CART_ID);
  if (had && /^[a-z0-9-]{8,40}$/i.test(had)) return had;
  const id = randomId();
  s?.setItem(CART_ID, id);
  return id;
}

export function newCartId() {
  local()?.setItem(CART_ID, randomId());
  contact = { email: "", name: "", phone: "" };
  noReminders = undefined;
  asked = false;
  stage = "cart";
}

let contact = { email: "", name: "", phone: "" };
/** The checkout's "No reminder emails about this cart" box (undefined = not touched). */
let noReminders: boolean | undefined;
/** They asked for a sign-in code at the checkout. */
let asked = false;
let stage: "cart" | "checkout" = "cart";
let timer = 0;

/** The details typed at checkout (sent with the cart; an empty field never clears what the shop already has). */
export function cartContact(p: Partial<typeof contact>, now = false) {
  const next = { ...contact, ...p };
  if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(next.email)) next.email = "";
  if (JSON.stringify(next) === JSON.stringify(contact)) return;
  contact = next;
  scheduleSync(now ? 0 : 1500);
}

/** A sign-in code was asked for: the cart goes to the shop at once, so sales can help while they are still here. */
export function cartAsked() {
  asked = true;
  scheduleSync(0);
}

export function cartNoReminders(v: boolean) {
  if (noReminders === v) return;
  noReminders = v;
  scheduleSync(0);
}

export function cartStage(s: "cart" | "checkout") {
  if (stage === s) return;
  stage = s;
  scheduleSync(0);
}

/** Called on every cart change (lib/cart.ts): sends the cart a moment later, once the clicking has stopped. */
export function scheduleSync(delay = 1500) {
  clearTimeout(timer);
  timer = window.setTimeout(sendCart, delay);
}

function sendCart() {
  let items: unknown[] = [];
  try {
    items = JSON.parse(local()?.getItem("zx-cart") ?? "[]");
  } catch {
    items = [];
  }
  const first = firstTouch();
  const visitor = local()?.getItem("zx-visitor") ?? "";
  const body = JSON.stringify({
    key: cartId(),
    items: Array.isArray(items) ? items.slice(0, 30) : [],
    stage,
    ...contact,
    ...(noReminders === undefined ? {} : { noReminders }),
    ...(asked ? { asked } : {}),
    sid: session().sid,
    visitor: /^[a-z0-9-]{8,40}$/i.test(visitor) ? visitor : "",
    landing: first?.path ?? "",
    referrer: first?.ref ?? "",
    utm: first?.utm ?? {},
    page: location.pathname,
  });
  fetch("/api/cart", { method: "POST", body, keepalive: body.length < 60_000, headers: { "Content-Type": "application/json" } }).catch(() => undefined);
}

// ---------- the offer from a cart reminder ----------

export interface CartOfferInfo {
  token: string;
  /** "free-delivery", or a percentage off: "5", "10". */
  code: string;
  label: string;
  until: string;
}

const OFFER_KEY = "zx-offer";
const OFFER_EVENT = "zx-offer";
let offerCache: { raw: string | null; value: CartOfferInfo | null } = { raw: null, value: null };

function readOffer(): CartOfferInfo | null {
  const raw = local()?.getItem(OFFER_KEY) ?? null;
  if (raw === offerCache.raw) return offerCache.value;
  let value: CartOfferInfo | null = null;
  try {
    const v = JSON.parse(raw ?? "null");
    if (v && typeof v.token === "string" && typeof v.code === "string" && Date.parse(v.until) > Date.now()) value = v;
  } catch {
    value = null;
  }
  offerCache = { raw, value };
  return value;
}

export function setOffer(o: CartOfferInfo | null) {
  if (o) local()?.setItem(OFFER_KEY, JSON.stringify(o));
  else local()?.removeItem(OFFER_KEY);
  window.dispatchEvent(new Event(OFFER_EVENT));
}

function subscribeOffer(cb: () => void) {
  window.addEventListener(OFFER_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(OFFER_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useOffer(): CartOfferInfo | null {
  return useSyncExternalStore(subscribeOffer, readOffer, () => null);
}

/** The offer on goods as the checkout shows it: the same per-unit rounding the shop uses when it prices the order. */
export function offerDiscount(items: { price: string; qty: number }[], offer: CartOfferInfo | null): number {
  const pct = Number(offer?.code);
  if (!pct) return 0;
  const fils = items.reduce((s, i) => {
    const unit = Math.round(Number(i.price) * 100);
    return s + (unit - Math.round(unit * (100 - pct) / 100)) * i.qty;
  }, 0);
  return fils / 100;
}
