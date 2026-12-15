import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { SiteReviews } from "./contract";

/**
 * Buyer reviews (owner 2026-12-15): the parts with no database, shared by the portal, the site routes and the tests.
 * Only buyers review: the link in the email after delivery (or sent by hand from Website › Orders) is the proof of
 * purchase. An admin approves each review before it shows. Google's rules (Merchant Center product ratings policy,
 * Search review snippets) say a merchant may hold back spam, offensive words, personal details and reviews about
 * something other than the product, but never a review for being negative: the reject reasons below are that list.
 */

/** The automatic request goes out this long after the order was marked delivered. */
export const REVIEW_DELAY_DAYS = 3;
/** Orders delivered longer ago than this get no automatic request (a manual one still works). */
export const REVIEW_AUTO_WINDOW_DAYS = 30;
export const REVIEW_PHOTO_MAX = 5;
/** Per photo, after the browser has made it smaller. */
export const REVIEW_PHOTO_BYTES = 4 * 1024 * 1024;
/** Photos one review link may upload in all (people try a few before choosing). */
export const REVIEW_UPLOADS_PER_LINK = 40;

export const REJECT_REASONS = {
  spam: "Spam or advertising",
  offensive: "Offensive or abusive words",
  personal: "Personal details (phone, email, address)",
  off_topic: "Not about the product (delivery or service: kept as private feedback)",
  conflict: "Written by staff or someone with an interest",
  wrong_product: "About a different product",
} as const;
export type RejectReason = keyof typeof REJECT_REASONS;

const text = (min: number, max: number, what: string) => z.string().trim().min(min, `${what} is too short`).max(max, `${what} is too long`);

export const reviewInputSchema = z.object({
  productId: z.number().int().positive(),
  rating: z.number().int().min(1, "Choose 1 to 5 stars").max(5, "Choose 1 to 5 stars"),
  title: z.string().trim().max(120, "The title is too long"),
  body: text(10, 3000, "The review"),
  photoIds: z.array(z.number().int().positive()).max(REVIEW_PHOTO_MAX, `Up to ${REVIEW_PHOTO_MAX} photos`),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const serviceInputSchema = z.object({
  rating: z.number().int().min(1, "Choose 1 to 5 stars").max(5, "Choose 1 to 5 stars"),
  comment: z.string().trim().max(2000, "The comment is too long"),
});

/** "Ahmed Khan Al Mansoori" → "Ahmed K.": a first name and an initial, never the full name or the company. */
export function reviewAuthor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Verified buyer";
  const first = parts[0].slice(0, 30);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
}

// ---------- the link ----------

const sign = (secret: string, orderId: number) => createHmac("sha256", secret).update(`review:${orderId}`).digest("base64url").slice(0, 24);

/** The review link's token for an order: the same every time it is sent, so an older email keeps working. */
export const reviewToken = (secret: string, orderId: number) => `${orderId}.${sign(secret, orderId)}`;

/** The order a token belongs to, or null when it was not made by us. */
export function reviewTokenOrder(secret: string, token: string): number | null {
  const m = /^(\d{1,10})\.([A-Za-z0-9_-]{24})$/.exec(token);
  if (!m || !secret) return null;
  const id = Number(m[1]);
  const want = Buffer.from(sign(secret, id));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

// ---------- photos ----------

/** What the bytes really are (never the name or the browser's word): JPEG, PNG or WebP only. */
export function sniffImage(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

// ---------- the product page ----------

/** Average to one decimal, how many, and the count per star. */
export function ratingSummary(ratings: number[]): Pick<SiteReviews, "average" | "count" | "stars"> {
  const stars: SiteReviews["stars"] = [0, 0, 0, 0, 0];
  for (const r of ratings) if (r >= 1 && r <= 5) stars[r - 1]++;
  const count = stars.reduce((a, b) => a + b, 0);
  const sum = stars.reduce((a, n, i) => a + n * (i + 1), 0);
  return { average: count ? Math.round((sum / count) * 10) / 10 : 0, count, stars };
}
