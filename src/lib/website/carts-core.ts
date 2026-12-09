import { z } from "zod";

/**
 * Abandoned carts (Website › Abandoned carts, 2026-12-03): the rules without the database, so they can be tested.
 * The browser keeps the cart; the site copies it to the portal as it changes. A cart is abandoned when nothing has
 * changed for ABANDON_AFTER_MIN minutes and no order came of it. Safe for the browser (the reminder dialog uses it);
 * the signed link is in carts-token.ts.
 */

export const ABANDON_AFTER_MIN = 60;

/** What a reminder can offer: nothing, free delivery, or a percentage off the items. */
export const CART_OFFERS = ["", "free-delivery", "5", "10"] as const;
export type CartOffer = (typeof CART_OFFERS)[number];

export const OFFER_LABEL: Record<CartOffer, string> = {
  "": "No offer",
  "free-delivery": "Free delivery",
  "5": "5% off",
  "10": "10% off",
};

export const isCartOffer = (v: unknown): v is CartOffer => typeof v === "string" && (CART_OFFERS as readonly string[]).includes(v);

/** How long the link in a reminder (and its offer) works. */
export const OFFER_DAYS = 7;

const text = (max: number) => z.string().trim().max(max);
const id = z.string().regex(/^[a-z0-9-]{8,40}$/i);

/** What the site sends each time the cart, the checkout stage or the typed contact details change. */
export const cartSyncSchema = z.object({
  key: id,
  items: z
    .array(
      z.object({
        slug: text(120).min(1),
        name: text(300),
        href: text(400),
        image: text(600).nullable(),
        price: text(20).regex(/^\d{1,9}(\.\d{1,2})?$/),
        qty: z.number().int().min(1).max(100),
      }),
    )
    .max(30),
  stage: z.enum(["cart", "checkout"]).default("cart"),
  email: z.union([z.email().max(200), z.literal("")]).default(""),
  name: text(120).default(""),
  phone: text(40).default(""),
  sid: z.union([id, z.literal("")]).default(""),
  visitor: z.union([id, z.literal("")]).default(""),
  landing: text(300).default(""),
  referrer: text(500).default(""),
  utm: z.record(z.string().max(20), z.string().max(150)).optional(),
  page: text(300).default(""),
  ua: text(500).default(""),
  /** The checkout's "No reminder emails about this cart" box. */
  noReminders: z.boolean().optional(),
  /** They asked for a sign-in code at the checkout (so an email alone is worth an alert). */
  asked: z.boolean().optional(),
});
export type CartSyncInput = z.infer<typeof cartSyncSchema>;

/** Someone to call now: at the checkout with something in the cart, and an email plus a phone, or a code asked for. */
export const alertWorthy = (c: { stage: string; itemCount: number; email: string; phone: string }, asked: boolean) => c.stage === "checkout" && c.itemCount > 0 && Boolean(c.email) && (Boolean(c.phone) || asked);

/** "2 × ThinkPad E14, 1 × Dell P2425H" (the first three, then "+2 more"). */
export const itemsLine = (items: { name: string; qty: number }[]) => [...items.slice(0, 3).map((i) => `${i.qty} × ${i.name.length > 70 ? `${i.name.slice(0, 69)}…` : i.name}`), ...(items.length > 3 ? [`+${items.length - 3} more`] : [])].join(", ");

/** AED with VAT for the lines as the browser showed them. */
export const cartValue = (items: { price: string; qty: number }[]) => (items.reduce((s, i) => s + Math.round(Number(i.price) * 100) * i.qty, 0) / 100).toFixed(2);

/**
 * The offer applied to an order priced by the portal: a percentage comes off each unit price (rounded to the fil, so the
 * order, its emails and the Sales order all show the price paid); free delivery sets the charge to 0.
 */
export function applyCartOffer<L extends { unitPrice: string }>(lines: L[], fee: string, offer: CartOffer): { lines: L[]; fee: string } {
  if (offer === "free-delivery") return { lines, fee: "0.00" };
  const pct = Number(offer);
  if (!pct) return { lines, fee };
  return { lines: lines.map((l) => ({ ...l, unitPrice: (Math.round(Number(l.unitPrice) * (100 - pct)) / 100).toFixed(2) })), fee };
}

// ---------- the reminder email, as the admin first sees it ----------

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export function reminderDraft(cart: { name: string; items: { name: string }[] }, offer: CartOffer): { subject: string; message: string } {
  const hi = firstName(cart.name) ? `Hi ${firstName(cart.name)},` : "Hello,";
  const what = cart.items.length === 1 ? cart.items[0].name : `the ${cart.items.length} items`;
  const offerLine =
    offer === "free-delivery"
      ? "To make it easier, delivery is on us: complete your order in the next 7 days and we deliver it free anywhere in the UAE."
      : offer
        ? `As a thank you, here is ${offer}% off your order: it is already applied when you use the button below, for the next 7 days.`
        : "";
  return {
    subject: offer === "free-delivery" ? "Your cart is waiting, with free delivery" : offer ? `Your cart is waiting, with ${offer}% off` : "You left something in your cart",
    message: [hi, `You left ${what} in your cart on zeronixtech.com. We have kept it for you.`, offerLine, "Questions about the product, delivery or a quote for your company? Just reply to this email or chat with us on the site."].filter(Boolean).join("\n\n"),
  };
}

/** "3 days", "5 hours", "20 min" since the cart last changed. */
export function idleFor(updatedAt: Date, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - updatedAt.getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"}`;
  return `${Math.floor(h / 24)} days`;
}
