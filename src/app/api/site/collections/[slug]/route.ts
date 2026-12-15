import { publicCollection } from "@/lib/website/collections";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** One collection page; `?preview=<token>` (Website › Collections live preview) also returns a draft. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/collections/[slug]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const data = await publicCollection((await ctx.params).slug, new URL(req.url).searchParams.get("preview"));
  return data ? siteJson(data) : siteJson({ error: "Not found" }, 404);
}
