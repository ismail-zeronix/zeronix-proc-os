import { publicCollections } from "@/lib/website/collections";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** The /collections hub: published collections with products, the ones in search first. */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  return siteJson(await publicCollections());
}
