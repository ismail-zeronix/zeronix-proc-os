import { allow } from "@/lib/webchat/public";
import { syncCart } from "@/lib/website/carts";
import { cartSyncSchema } from "@/lib/website/carts-core";
import { guardSite, siteJson } from "@/lib/website/site-key";
import { customerFromToken } from "@/lib/website/store";
import { isBot } from "@/lib/website/traffic";

/**
 * The browser's cart, passed on by the site's /api/cart each time it changes (Website › Abandoned carts). A signed-in
 * customer comes in x-customer-token, the visitor's IP in x-visitor-ip (for the country only; the IP is not stored).
 */
export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const ip = req.headers.get("x-visitor-ip") ?? "unknown";
  if (!allow(`site-cart:${ip}`, 600, 60 * 60_000)) return siteJson({ ok: false }, 429);
  const parsed = cartSyncSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return siteJson({ error: parsed.error.issues[0]?.message ?? "Bad cart" }, 400);
  if (isBot(parsed.data.ua)) return siteJson({ ok: true });
  await syncCart(parsed.data, { customerId: await customerFromToken(req.headers.get("x-customer-token")), ip });
  return siteJson({ ok: true });
}
