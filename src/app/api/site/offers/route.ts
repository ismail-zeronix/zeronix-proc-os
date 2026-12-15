import { publicCampaigns } from "@/lib/website/campaigns";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** Published campaigns for /offers, the sitemap, llms.txt and the home page strip. */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  return siteJson(await publicCampaigns());
}
