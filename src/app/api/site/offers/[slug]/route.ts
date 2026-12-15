import { publicCampaign } from "@/lib/website/campaigns";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** One campaign page (the live copy); `?preview=<token>` (Website › Campaigns live preview) returns the draft. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/offers/[slug]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const data = await publicCampaign((await ctx.params).slug, new URL(req.url).searchParams.get("preview"));
  return data ? siteJson(data) : siteJson({ error: "Not found" }, 404);
}
