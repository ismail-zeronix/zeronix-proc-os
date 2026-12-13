import { locateIp } from "@/lib/webchat/geo";
import { allow } from "@/lib/webchat/public";
import { guardSite, siteJson } from "@/lib/website/site-key";
import { customerFromToken, placeOrder, StoreProblem } from "@/lib/website/store";
import { checkoutSchema } from "@/lib/website/store-core";

/**
 * Checkout, passed on by the site's /api/order (honeypot already checked). The portal prices the order from the
 * database; a signed-in customer comes in x-customer-token, the visitor's IP in x-visitor-ip.
 */
export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const parsed = checkoutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return siteJson({ error: parsed.error.issues[0]?.message ?? "Please check the form" }, 400);
  const customerId = await customerFromToken(req.headers.get("x-customer-token"));
  // by customer: offices and mobile networks share one IP address
  const who = customerId ? `c${customerId}` : (req.headers.get("x-visitor-ip") ?? "unknown");
  if (!allow(`site-order:${who}`, 10, 60 * 60_000)) return siteJson({ error: "Too many orders in the last hour. Please call us." }, 429);
  const site = (req.headers.get("x-site-host") ?? "").replace(/^www\./, "").slice(0, 120);
  // where the IP address is, for "card and bank transfer only in the UAE" ("" = not known: counted as the UAE)
  const ipCountry = (await locateIp(req.headers.get("x-visitor-ip") ?? "").catch(() => null))?.countryCode ?? "";
  try {
    return siteJson(await placeOrder(parsed.data, customerId, site, ipCountry));
  } catch (e) {
    if (e instanceof StoreProblem) return siteJson({ error: e.message }, e.status);
    throw e;
  }
}
