import { after } from "next/server";
import { jsonBody, portalCall } from "@/lib/portal-call";

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview/i;

/**
 * The cart, copied to the shop as it changes (Website › Abandoned carts): the visitor gets 204 at once and the cart goes
 * on to the portal afterwards. POST {action: "recover", token} = the cart and offer behind a reminder email's link;
 * {action: "stop", token} = its "No more cart reminders" link.
 */
export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  const body = await jsonBody(req, 60_000);
  if (!body) return Response.json({ error: "Please try again." }, { status: 400 });
  if (body.action === "stop") {
    const { status, data } = await portalCall("/cart/stop", { method: "POST", body: { token: body.token }, req });
    return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  }
  if (body.action === "recover") {
    const { status, data } = await portalCall("/cart/recover", { method: "POST", body: { token: body.token }, req });
    return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  }
  if (BOT.test(ua)) return new Response(null, { status: 204 });
  // the cookie and headers are read now: after() runs once the response has gone
  const call = portalCall("/cart", { method: "POST", body: { ...body, ua: ua.slice(0, 500) }, req });
  after(() => call.catch(() => undefined));
  return new Response(null, { status: 204 });
}
