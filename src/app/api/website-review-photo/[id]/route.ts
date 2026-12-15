import { loadAccess } from "@/lib/auth/session";
import { reviewPhotoFile } from "@/lib/website/reviews";

/** A review photo for Website › Reviews: staff see pending and hidden ones too. Never cached. */
export async function GET(_req: Request, ctx: RouteContext<"/api/website-review-photo/[id]">) {
  const access = await loadAccess();
  if (!access || !access.apps.includes("website")) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const f = Number.isInteger(id) && id > 0 ? await reviewPhotoFile(id, { staff: true }).catch(() => null) : null;
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": f.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
