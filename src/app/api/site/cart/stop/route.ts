import { z } from "zod";
import { allow } from "@/lib/webchat/public";
import { stopReminders } from "@/lib/website/carts";
import { guardSite, siteJson } from "@/lib/website/site-key";
import { StoreProblem } from "@/lib/website/store";

/** The "No more cart reminders" link in a reminder email: that address gets no cart reminder again. */
export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const ip = req.headers.get("x-visitor-ip") ?? "unknown";
  if (!allow(`site-cart-stop:${ip}`, 30, 60 * 60_000)) return siteJson({ error: "Too many tries. Please try again later." }, 429);
  const body = z.object({ token: z.string().max(80) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return siteJson({ error: "That link is not complete." }, 400);
  try {
    return siteJson({ ok: true, email: await stopReminders(body.data.token) });
  } catch (e) {
    if (e instanceof StoreProblem) return siteJson({ error: e.message }, e.status);
    throw e;
  }
}
