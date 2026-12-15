import { allow } from "@/lib/webchat/public";
import { ReviewProblem, uploadReviewPhoto } from "@/lib/website/reviews";
import { REVIEW_PHOTO_BYTES } from "@/lib/website/reviews-core";
import { guardSite, siteJson } from "@/lib/website/site-key";

/**
 * One review photo, the raw bytes (the site's /api/review/{token}/photo passes it on). The browser has already made it
 * smaller as WebP, which also drops the camera's details (place, time); the portal checks what the bytes really are.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/site/reviews/[token]/photo">) {
  const denied = guardSite(req);
  if (denied) return denied;
  if (!allow(`site-review-photo:${req.headers.get("x-visitor-ip") ?? "unknown"}`, 40, 60 * 60_000)) return siteJson({ error: "Too many photos. Please wait a little." }, 429);
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > REVIEW_PHOTO_BYTES) return siteJson({ error: "That photo is too large (4 MB at most)" }, 413);
  const data = Buffer.from(await req.arrayBuffer());
  try {
    const photo = await uploadReviewPhoto((await ctx.params).token, data, { width: Number(req.headers.get("x-photo-width")), height: Number(req.headers.get("x-photo-height")) });
    return siteJson(photo);
  } catch (e) {
    if (e instanceof ReviewProblem) return siteJson({ error: e.message }, e.status);
    throw e;
  }
}
