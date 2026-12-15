import { reviewPhotoFile } from "@/lib/website/reviews";
import { guardSite } from "@/lib/website/site-key";

/** A buyer's review photo: public while its review is approved; with ?t= the review link's own photos, for the form. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/review-photo/[id]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const f = await reviewPhotoFile(id, { token: new URL(req.url).searchParams.get("t") }).catch(() => null);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), {
    headers: { "Content-Type": f.mime, "Content-Length": String(f.data.length), "Cache-Control": f.public ? "public, max-age=3600" : "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
