import { publicMerchantFeed } from "@/lib/website/merchant";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** The Google Merchant Center items, filtered and filled in from Website › Settings, for the site's /feed/google.xml. */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  return siteJson(await publicMerchantFeed());
}
