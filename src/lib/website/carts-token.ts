import { createHmac, timingSafeEqual } from "node:crypto";

// ---------- the links in a reminder: cart id + expiry, signed for one purpose ----------
// "recover" (Complete my order: the cart and its offer, 7 days) and "stop" (no more cart reminders, a year): a stop link
// can never be used to bring back a cart or its offer, nor the other way round.

export type CartLinkPurpose = "recover" | "stop";

const sign = (body: string, secret: string, purpose: CartLinkPurpose) =>
  createHmac("sha256", `${secret}:cart-recovery`)
    .update(purpose === "recover" ? body : `${purpose}:${body}`)
    .digest("base64url")
    .slice(0, 22);

export function recoveryToken(cartId: number, expiresAt: number, secret: string, purpose: CartLinkPurpose = "recover"): string {
  const body = `${cartId}.${expiresAt.toString(36)}`;
  return `${body}.${sign(body, secret, purpose)}`;
}

/** The cart id in a token we made for this purpose, or null when it is damaged, forged, for another purpose or ended. */
export function readRecoveryToken(token: string, secret: string, now = Date.now(), purpose: CartLinkPurpose = "recover"): { cartId: number; expiresAt: number } | null {
  const m = /^(\d{1,10})\.([a-z0-9]{1,12})\.([\w-]{22})$/.exec(token.trim());
  if (!m) return null;
  const want = Buffer.from(sign(`${m[1]}.${m[2]}`, secret, purpose));
  const got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const expiresAt = parseInt(m[2], 36);
  if (!(expiresAt > now)) return null;
  return { cartId: Number(m[1]), expiresAt };
}
