import { publicOpenAIFeed } from "@/lib/website/openai-feed";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** The ChatGPT product feed rows, filtered and checked from Website › Settings, for the site's /feeds/openai/products.*. */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  return siteJson(await publicOpenAIFeed());
}
