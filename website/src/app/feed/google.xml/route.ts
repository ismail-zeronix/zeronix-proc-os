import { connection } from "next/server";
import { getMerchantFeed, getSettings } from "@/lib/api";
import { SITE_URL } from "@/lib/defaults";
import { merchantFeed } from "@/lib/merchant-feed";

/**
 * Google Merchant Center feed: add https://zeronixtech.com/feed/google.xml as a scheduled fetch (daily). What goes in is
 * set in the portal (Website › Settings › Google Merchant Center); "Regenerate" there refreshes this at once.
 */
export async function GET() {
  const [feed, { brand }] = await Promise.all([getMerchantFeed(), getSettings()]);
  if (!feed) {
    // the portal is away (or this is a Docker build): never cache this, and let Google try again later
    await connection();
    return new Response("The product feed is unavailable right now. Please try again later.", { status: 503, headers: { "Retry-After": "600", "Cache-Control": "no-store" } });
  }
  if (!feed.enabled) return new Response("This product feed is switched off.", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  return new Response(merchantFeed(feed.items, { url: SITE_URL, name: brand.name, tagline: brand.tagline }), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600", "X-Robots-Tag": "noindex" },
  });
}

export const revalidate = 600;
