import { z } from "zod";
import { allow } from "@/lib/webchat/public";
import { locateIp, placeAt } from "@/lib/webchat/geo";
import { guardSite, siteJson } from "@/lib/website/site-key";

/**
 * The shopper's country ("KE"), to preselect it at the checkout: from the browser's location when they had already
 * allowed it, else from their IP address. "" when neither answers. Nothing is stored.
 */
export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const ip = req.headers.get("x-visitor-ip") ?? "unknown";
  if (!allow(`site-geo:${ip}`, 120, 60 * 60_000)) return siteJson({ country: "" });
  const at = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).safeParse(await req.json().catch(() => null));
  const precise = at.success ? (await placeAt(at.data.lat, at.data.lon).catch(() => null))?.countryCode : undefined;
  return siteJson({ country: precise ?? (await locateIp(ip).catch(() => null))?.countryCode ?? "" });
}
