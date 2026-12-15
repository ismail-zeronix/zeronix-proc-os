import "server-only";
import path from "node:path";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { siteDb, siteSchema } from "@/db/site";
import { audit } from "@/lib/audit";
import { fileStore } from "@/lib/files-store";
import { CONTRACT_VERSION, type SiteReviewForm, type SiteReviews } from "./contract";
import { addBuyerToNewsletter } from "./buyer-newsletter";
import { SITE_FILES_DIR } from "./media";
import { revalidateSite } from "./revalidate";
import { REJECT_REASONS, REVIEW_AUTO_WINDOW_DAYS, REVIEW_DELAY_DAYS, REVIEW_PHOTO_BYTES, REVIEW_PHOTO_MAX, REVIEW_UPLOADS_PER_LINK, ratingSummary, reviewAuthor, reviewToken, reviewTokenOrder, sniffImage, type RejectReason, type ReviewInput } from "./reviews-core";
import { imageRef } from "./site-catalog";
import { reviewRequestEmail } from "./store-email-core";
import { sendStoreMail } from "./store-mail";
import { getStore } from "./store";
import type { SiteImage } from "./types";

/**
 * Buyer reviews (reviews-core.ts has the rules). The review link goes out by itself REVIEW_DELAY_DAYS after an order
 * is marked delivered (the worker), or by hand from Website › Orders. Reviews wait for an admin in Website › Reviews;
 * the photos are kept apart from the media library and served only while their review is approved.
 */

const O = siteSchema.siteOrders;
const Q = siteSchema.siteReviewRequests;
const R = siteSchema.siteReviews;
const F = siteSchema.siteReviewPhotos;
const P = siteSchema.siteProducts;
const C = siteSchema.siteCategories;

export const reviewPhotos = fileStore(path.join(SITE_FILES_DIR, "reviews"));

export class ReviewProblem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return `${s}:site-review`;
};
const siteUrl = () => (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");
export const reviewLink = (orderId: number) => `${siteUrl()}/review/${reviewToken(secret(), orderId)}`;

// ---------- sending the link ----------

/** The products of an order that are still on the site, with their first picture. */
async function orderProducts(items: { productId: number; name: string }[]) {
  const ids = [...new Set(items.map((i) => i.productId))];
  const rows = ids.length ? await siteDb.select({ id: P.id, name: P.name, slug: P.slug, images: P.images, status: P.status, cat: C.slug }).from(P).leftJoin(C, eq(C.id, P.categoryId)).where(inArray(P.id, ids)) : [];
  return ids.flatMap((id) => {
    const r = rows.find((x) => x.id === id);
    if (!r) return [];
    const img = imageRef((r.images as SiteImage[])[0], r.name);
    return [{ id, name: r.name, image: img, href: r.status === "published" && r.cat ? `/products/${r.cat}/${r.slug}` : null }];
  });
}

/**
 * Emails the review link for one delivered order. `userId` = sent by hand (Website › Orders); null = the automatic one.
 * Sending again sends the same link.
 */
export async function sendReviewRequest(orderId: number, userId: number | null): Promise<{ to: string; at: Date }> {
  const [o] = await siteDb.select().from(O).where(eq(O.id, orderId));
  if (!o) throw new ReviewProblem("That order is gone", 404);
  if (o.status !== "delivered") throw new ReviewProblem("Only a delivered order can be asked for a review");
  if (!o.email) throw new ReviewProblem("The order has no email address");
  const store = await getStore();
  if (!store.mailUserId) throw new ReviewProblem("Choose the shop's sending mailbox first (Website › Settings › Store)");
  const products = await orderProducts(o.items);
  if (!products.length) throw new ReviewProblem("None of the order's products are on the site any more");
  const link = reviewLink(o.id);
  const mail = reviewRequestEmail(o, products.map((p) => ({ name: p.name, image: p.image ? `${siteUrl()}${p.image.src}` : null })), link, siteUrl());
  const at = new Date();
  try {
    await sendStoreMail(store, { to: o.email, ...mail });
  } catch (e) {
    await upsertRequest(o.id, false, { lastError: (e as Error).message.slice(0, 300) });
    throw new ReviewProblem(`The email could not be sent: ${(e as Error).message}`, 502);
  }
  await upsertRequest(o.id, true, { sentAt: at, sentBy: userId, lastError: "" });
  if (userId) await audit(db, { userId, action: "website.review.request", entity: "site_order", entityId: o.id, summary: `Review request for ${o.number} to ${o.email}` });
  return { to: o.email, at };
}

async function upsertRequest(orderId: number, sent: boolean, set: { sentAt?: Date; sentBy?: number | null; lastError: string }) {
  const tokenHash = reviewToken(secret(), orderId).split(".")[1];
  await siteDb
    .insert(Q)
    .values({ orderId, tokenHash, ...set, sentCount: sent ? 1 : 0 })
    .onConflictDoUpdate({ target: Q.orderId, set: { ...set, ...(sent ? { sentCount: sql`${Q.sentCount} + 1` } : {}) } });
}

/** The worker: requests that are due (delivered REVIEW_DELAY_DAYS ago, never sent). A few at a time. */
export async function sendDueReviewRequests(now = new Date(), limit = 10): Promise<number> {
  const store = await getStore();
  if (!store.mailUserId) return 0;
  const due = new Date(now.getTime() - REVIEW_DELAY_DAYS * 86400_000);
  const oldest = new Date(now.getTime() - REVIEW_AUTO_WINDOW_DAYS * 86400_000);
  const rows = await siteDb
    .select({ id: O.id })
    .from(O)
    .leftJoin(Q, eq(Q.orderId, O.id))
    .where(and(eq(O.status, "delivered"), isNotNull(O.deliveredAt), lte(O.deliveredAt, due), gte(O.deliveredAt, oldest), isNull(Q.sentAt), sql`coalesce(${Q.lastError}, '') = ''`))
    .orderBy(asc(O.deliveredAt))
    .limit(limit);
  let sent = 0;
  for (const r of rows) {
    try {
      await sendReviewRequest(r.id, null);
      sent++;
    } catch (e) {
      console.error(`[reviews] request for order ${r.id} failed:`, (e as Error).message);
    }
  }
  return sent;
}

/**
 * An order has just become delivered: note when (the review request counts from it) and add the buyer to the
 * newsletter list (owner 2026-12-15). Never throws: it must not undo the status change.
 */
export async function orderDelivered(orderId: number): Promise<void> {
  try {
    const [o] = await siteDb.update(O).set({ deliveredAt: sql`coalesce(${O.deliveredAt}, now())` }).where(eq(O.id, orderId)).returning({ email: O.email, name: O.name, company: O.company, number: O.number });
    if (o?.email) await addBuyerToNewsletter(o);
  } catch (e) {
    console.error(`[reviews] delivered order ${orderId}:`, (e as Error).message);
  }
}

// ---------- the review form (/review/{token}) ----------

async function orderForToken(token: string) {
  const id = reviewTokenOrder(secret(), token);
  if (!id) throw new ReviewProblem("This review link is not valid", 404);
  const [o] = await siteDb.select().from(O).where(eq(O.id, id));
  if (!o || o.status !== "delivered") throw new ReviewProblem("This review link is not valid", 404);
  const [req] = await siteDb
    .insert(Q)
    .values({ orderId: o.id, tokenHash: token.split(".")[1] })
    .onConflictDoUpdate({ target: Q.orderId, set: { orderId: o.id } })
    .returning();
  return { o, req };
}

const photoSrc = (id: number) => `/review-photo/${id}`;

export async function reviewForm(token: string): Promise<SiteReviewForm> {
  const { o, req } = await orderForToken(token);
  const [products, reviews] = await Promise.all([orderProducts(o.items), siteDb.select().from(R).where(eq(R.orderId, o.id))]);
  const photos = reviews.length ? await siteDb.select({ id: F.id, reviewId: F.reviewId }).from(F).where(inArray(F.reviewId, reviews.map((r) => r.id))).orderBy(asc(F.sort)) : [];
  return {
    contract: CONTRACT_VERSION,
    orderNumber: o.number,
    firstName: o.name.trim().split(/\s+/)[0] ?? "",
    author: reviewAuthor(o.name),
    products: products.map((p) => {
      const r = reviews.find((x) => x.productId === p.id);
      return {
        productId: p.id,
        name: p.name,
        image: p.image,
        href: p.href,
        review: r ? { rating: r.rating, title: r.title, body: r.body, author: r.authorName, status: r.status, photos: photos.filter((f) => f.reviewId === r.id).map((f) => ({ id: f.id, src: `${photoSrc(f.id)}?t=${encodeURIComponent(token)}` })) } : null,
      };
    }),
    service: req.serviceRating ? { rating: req.serviceRating, comment: req.serviceComment } : null,
  };
}

/** One photo for the form, before the review is saved. The browser already made it smaller and removed its details. */
export async function uploadReviewPhoto(token: string, data: Buffer, size: { width: number; height: number }): Promise<{ id: number; src: string }> {
  const { req } = await orderForToken(token);
  if (data.length > REVIEW_PHOTO_BYTES) throw new ReviewProblem("That photo is too large (4 MB at most)");
  const kind = sniffImage(data);
  if (!kind) throw new ReviewProblem("Send a photo (JPG, PNG or WebP)");
  const [{ n }] = await siteDb.select({ n: sql<number>`count(*)::int` }).from(F).where(eq(F.requestId, req.id));
  if (n >= REVIEW_UPLOADS_PER_LINK) throw new ReviewProblem("Too many photos from this link", 429);
  const storedName = await reviewPhotos.save(data, kind.ext);
  const [row] = await siteDb
    .insert(F)
    .values({ requestId: req.id, storedName, mime: kind.mime, size: data.length, width: Math.max(0, Math.min(20000, Math.round(size.width) || 0)), height: Math.max(0, Math.min(20000, Math.round(size.height) || 0)) })
    .returning({ id: F.id });
  return { id: row.id, src: `${photoSrc(row.id)}?t=${encodeURIComponent(token)}` };
}

/** Saves (or changes) the buyer's review of one product. A changed review waits for approval again. */
export async function submitReview(token: string, input: ReviewInput): Promise<void> {
  const { o, req } = await orderForToken(token);
  if (!o.items.some((i) => i.productId === input.productId)) throw new ReviewProblem("That product is not in this order");
  const photos = input.photoIds.length ? await siteDb.select({ id: F.id, reviewId: F.reviewId }).from(F).where(and(inArray(F.id, input.photoIds), eq(F.requestId, req.id))) : [];
  if (photos.length !== input.photoIds.length) throw new ReviewProblem("A photo could not be found. Add it again.");
  const now = new Date();
  const values = { authorName: reviewAuthor(o.name), email: o.email, rating: input.rating, title: input.title, body: input.body, status: "pending" as const, rejectReason: "", moderatedBy: null, moderatedAt: null, updatedAt: now };
  const [row] = await siteDb
    .insert(R)
    .values({ productId: input.productId, orderId: o.id, requestId: req.id, ...values })
    .onConflictDoUpdate({ target: [R.orderId, R.productId], set: values })
    .returning({ id: R.id });
  // the photos it has now, in the order given; any it had before and no longer lists are removed
  const old = await siteDb.select({ id: F.id, storedName: F.storedName }).from(F).where(eq(F.reviewId, row.id));
  for (const [i, id] of input.photoIds.slice(0, REVIEW_PHOTO_MAX).entries()) await siteDb.update(F).set({ reviewId: row.id, sort: i }).where(eq(F.id, id));
  const gone = old.filter((x) => !input.photoIds.includes(x.id));
  if (gone.length) {
    await siteDb.delete(F).where(inArray(F.id, gone.map((x) => x.id)));
    await Promise.all(gone.map((x) => reviewPhotos.remove(x.storedName).catch(() => undefined)));
  }
  await revalidateSite(["reviews"]);
}

/** The private delivery-and-service rating (never on the site). */
export async function submitService(token: string, input: { rating: number; comment: string }): Promise<void> {
  const { req } = await orderForToken(token);
  await siteDb.update(Q).set({ serviceRating: input.rating, serviceComment: input.comment, submittedAt: new Date() }).where(eq(Q.id, req.id));
}

/** A review photo: for everybody while approved and not hidden; for the form with its token; for the portal always. */
export async function reviewPhotoFile(id: number, access: { token?: string | null; staff?: boolean }) {
  const [f] = await siteDb.select({ storedName: F.storedName, mime: F.mime, hidden: F.hidden, requestId: F.requestId, status: R.status }).from(F).leftJoin(R, eq(R.id, F.reviewId)).where(eq(F.id, id));
  if (!f) return null;
  let ok = Boolean(access.staff) || (f.status === "approved" && !f.hidden);
  if (!ok && access.token) {
    const orderId = reviewTokenOrder(secret(), access.token);
    const [req] = orderId && f.requestId ? await siteDb.select({ id: Q.id }).from(Q).where(and(eq(Q.id, f.requestId), eq(Q.orderId, orderId))) : [];
    ok = Boolean(req);
  }
  return ok ? { data: await reviewPhotos.read(f.storedName), mime: f.mime, public: f.status === "approved" && !f.hidden } : null;
}

// ---------- the product page ----------

/** Approved reviews of a product (by its page slug), newest first, with their visible photos. */
export async function productReviews(slug: string): Promise<SiteReviews | undefined> {
  const rows = await siteDb.select({ r: R }).from(R).innerJoin(P, eq(P.id, R.productId)).where(and(eq(P.slug, slug), eq(R.status, "approved"))).orderBy(desc(R.createdAt)).then((x) => x.map((y) => y.r));
  if (!rows.length) return undefined;
  const shown = rows.slice(0, 30);
  const photos = await siteDb
    .select({ id: F.id, reviewId: F.reviewId, width: F.width, height: F.height })
    .from(F)
    .where(and(inArray(F.reviewId, shown.map((r) => r.id)), eq(F.hidden, false)))
    .orderBy(asc(F.sort));
  return {
    ...ratingSummary(rows.map((r) => r.rating)),
    items: shown.map((r) => ({
      id: r.id,
      author: r.authorName,
      rating: r.rating,
      title: r.title,
      body: r.body,
      date: r.createdAt.toISOString(),
      photos: photos.filter((p) => p.reviewId === r.id).map((p) => ({ src: photoSrc(p.id), width: p.width, height: p.height })),
    })),
  };
}

// ---------- Website › Reviews ----------

export type ReviewStatus = "pending" | "approved" | "rejected";

export async function reviewCounts(): Promise<Record<ReviewStatus, number>> {
  const rows = await siteDb.select({ s: R.status, n: sql<number>`count(*)::int` }).from(R).groupBy(R.status);
  return { pending: 0, approved: 0, rejected: 0, ...Object.fromEntries(rows.map((r) => [r.s, r.n])) };
}

export async function listReviews(status: ReviewStatus, page: number, size = 25) {
  const where = eq(R.status, status);
  const [rows, [{ n }]] = await Promise.all([
    siteDb
      .select({ r: R, product: P.name, productSlug: P.slug, cat: C.slug, order: O.number })
      .from(R)
      .leftJoin(P, eq(P.id, R.productId))
      .leftJoin(C, eq(C.id, P.categoryId))
      .leftJoin(O, eq(O.id, R.orderId))
      .where(where)
      .orderBy(status === "pending" ? asc(R.createdAt) : desc(R.updatedAt))
      .limit(size)
      .offset((page - 1) * size),
    siteDb.select({ n: sql<number>`count(*)::int` }).from(R).where(where),
  ]);
  const photos = rows.length ? await siteDb.select({ id: F.id, reviewId: F.reviewId, hidden: F.hidden }).from(F).where(inArray(F.reviewId, rows.map((x) => x.r.id))).orderBy(asc(F.sort)) : [];
  return {
    total: n,
    rows: rows.map((x) => ({ ...x.r, product: x.product ?? "(deleted product)", productHref: x.productSlug && x.cat ? `/products/${x.cat}/${x.productSlug}` : null, order: x.order ?? "", photos: photos.filter((p) => p.reviewId === x.r.id).map((p) => ({ id: p.id, hidden: p.hidden })) })),
  };
}

/** Approve or reject (with one of Google's allowed reasons). The product pages and cards change at once. */
export async function moderateReviews(ids: number[], decision: "approved" | "rejected", reason: RejectReason | null, userId: number) {
  if (decision === "rejected" && !reason) throw new ReviewProblem("Choose why it cannot be shown");
  const rows = await siteDb
    .update(R)
    .set({ status: decision, rejectReason: decision === "rejected" ? reason! : "", moderatedBy: userId, moderatedAt: new Date() })
    .where(inArray(R.id, ids))
    .returning({ id: R.id, productId: R.productId, rating: R.rating });
  for (const r of rows) await audit(db, { userId, action: `website.review.${decision === "approved" ? "approve" : "reject"}`, entity: "site_review", entityId: r.id, summary: decision === "approved" ? `${r.rating}★ review approved` : `${r.rating}★ review rejected: ${REJECT_REASONS[reason!]}` });
  await revalidateSite(["catalog", "reviews"]);
  return rows.length;
}

/** Hide one photo (a screenshot, someone's face) and keep the review. */
export async function setReviewPhotoHidden(id: number, hidden: boolean, userId: number) {
  const [f] = await siteDb.update(F).set({ hidden }).where(eq(F.id, id)).returning({ reviewId: F.reviewId });
  if (!f) throw new ReviewProblem("That photo is gone", 404);
  await audit(db, { userId, action: "website.review.photo", entity: "site_review", entityId: f.reviewId ?? 0, summary: hidden ? "Photo hidden" : "Photo shown again" });
  await revalidateSite(["catalog", "reviews"]);
}

/** The private service ratings, newest first. */
export async function serviceFeedback(page: number, size = 25) {
  const where = isNotNull(Q.serviceRating);
  const [rows, [{ n }, avg]] = await Promise.all([
    siteDb.select({ q: Q, order: O.number, name: O.name, email: O.email }).from(Q).innerJoin(O, eq(O.id, Q.orderId)).where(where).orderBy(desc(Q.submittedAt)).limit(size).offset((page - 1) * size),
    siteDb.select({ n: sql<number>`count(*)::int`, avg: sql<string | null>`round(avg(${Q.serviceRating})::numeric, 1)::text` }).from(Q).where(where).then((r) => [r[0], r[0].avg] as const),
  ]);
  return { total: n, average: avg ? Number(avg) : null, rows: rows.map((x) => ({ id: x.q.id, order: x.order, name: x.name, email: x.email, rating: x.q.serviceRating!, comment: x.q.serviceComment, at: x.q.submittedAt })) };
}

/** For Website › Orders: when the review link was last sent per order. */
export async function reviewRequestsFor(orderIds: number[]) {
  if (!orderIds.length) return new Map<number, { sentAt: Date | null; sentCount: number; error: string }>();
  const rows = await siteDb.select().from(Q).where(inArray(Q.orderId, orderIds));
  return new Map(rows.map((r) => [r.orderId, { sentAt: r.sentAt, sentCount: r.sentCount, error: r.lastError }]));
}
