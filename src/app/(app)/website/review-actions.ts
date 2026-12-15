"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { bulkBadge, deleteBadge, saveBadge } from "@/lib/website/badges";
import { BADGE_COLORS } from "@/lib/website/contract";
import { productIdsMatching } from "@/lib/website/catalog";
import { revalidateSite } from "@/lib/website/revalidate";
import { REJECT_REASONS, type RejectReason } from "@/lib/website/reviews-core";
import { moderateReviews, ReviewProblem, reviewLink, sendReviewRequest, setReviewPhotoHidden } from "@/lib/website/reviews";
import { siteDb, siteSchema } from "@/db/site";
import { eq } from "drizzle-orm";

const id = z.number().int().positive();

/** The reviews lib's refusals ("not delivered yet", "no email") shown as they are. */
async function shown<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ReviewProblem) throw new Problem(e.message);
    throw e;
  }
}

/** Reviews go live only when an admin says so (owner, 2026-12-15). */
async function admin(what: string) {
  const user = await assertApp("website");
  if (user.role !== "admin") throw new Problem(`Only an admin can ${what}.`);
  return user;
}

// ---------- the review link, from Website › Orders ----------

/** Emails the review link for a delivered order (again, if it went before). */
export async function sendReviewRequestAction(orderId: number): Promise<Result<{ to: string }>> {
  return attempt(() =>
    shown(async () => {
      const me = await assertApp("website");
      const r = await sendReviewRequest(id.parse(orderId), me.id);
      revalidatePath("/website/orders");
      return { to: r.to };
    }),
  );
}

/** The same link to paste into WhatsApp. Delivered orders only, like the email. */
export async function reviewLinkAction(orderId: number): Promise<Result<string>> {
  return attempt(async () => {
    await assertApp("website");
    const [o] = await siteDb.select({ status: siteSchema.siteOrders.status }).from(siteSchema.siteOrders).where(eq(siteSchema.siteOrders.id, id.parse(orderId)));
    if (!o) throw new Problem("That order is gone.");
    if (o.status !== "delivered") throw new Problem("The review link is for delivered orders only.");
    return reviewLink(orderId);
  });
}

// ---------- moderation, Website › Reviews ----------

const reasons = Object.keys(REJECT_REASONS) as [RejectReason, ...RejectReason[]];

export async function moderateReviewsAction(ids: number[], decision: "approved" | "rejected", reason: RejectReason | null): Promise<Result<number>> {
  return attempt(() =>
    shown(async () => {
      const me = await admin(decision === "approved" ? "approve reviews" : "reject reviews");
      const n = await moderateReviews(z.array(id).min(1).max(200).parse(ids), z.enum(["approved", "rejected"]).parse(decision), z.enum(reasons).nullable().parse(reason), me.id);
      revalidatePath("/website/reviews");
      return n;
    }),
  );
}

export async function reviewPhotoHiddenAction(photoId: number, hidden: boolean): Promise<Result<null>> {
  return attempt(() =>
    shown(async () => {
      const me = await admin("hide review photos");
      await setReviewPhotoHidden(id.parse(photoId), z.boolean().parse(hidden), me.id);
      revalidatePath("/website/reviews");
      return null;
    }),
  );
}

// ---------- badges, Website › Settings › Badges and the Products list ----------

const badgeSchema = z.object({
  id: id.optional(),
  label: z.string().trim().min(1, "Give the badge a name").max(24, "Keep the badge short: 24 characters at most"),
  color: z.enum(BADGE_COLORS),
  sort: z.number().int().min(0).max(999),
});

export async function saveBadgeAction(input: z.input<typeof badgeSchema>): Promise<Result<number>> {
  return attempt(async () => {
    await admin("change the badge list");
    const v = badgeSchema.parse(input);
    const n = await saveBadge(v);
    if (!n) throw new Problem("That badge is gone.");
    await revalidateSite(["catalog"]);
    revalidatePath("/website", "layout");
    return n;
  });
}

export async function deleteBadgeAction(badgeId: number): Promise<Result<null>> {
  return attempt(async () => {
    await admin("delete a badge");
    await deleteBadge(id.parse(badgeId));
    await revalidateSite(["catalog"]);
    revalidatePath("/website", "layout");
    return null;
  });
}

const productTarget = z.union([
  z.object({ ids: z.array(id).min(1).max(500) }),
  z.object({
    filter: z.object({
      q: z.string().trim().max(120).optional(),
      status: z.enum(["draft", "published", "archived"]).optional(),
      categoryId: z.number().int().min(0).optional(),
      brandId: id.optional(),
    }),
  }),
]);

/** Puts one badge on (with an optional last day, Dubai) or takes it off the ticked products. */
export async function bulkBadgeAction(target: z.input<typeof productTarget>, badgeId: number, lastDay: string | null, remove: boolean): Promise<Result<{ changed: number; skipped: string[] }>> {
  return attempt(async () => {
    await assertApp("website");
    const t = productTarget.parse(target);
    const day = z.union([z.iso.date(), z.null()]).parse(lastDay || null);
    const ids = "ids" in t ? t.ids : await productIdsMatching(t.filter);
    const res = await bulkBadge(ids, id.parse(badgeId), day ? new Date(`${day}T23:59:59+04:00`).toISOString() : null, z.boolean().parse(remove));
    await revalidateSite(["catalog"]);
    revalidatePath("/website/products");
    return { changed: res.changed, skipped: res.full ? [`${res.full} already have 2 other badges`] : [] };
  });
}
