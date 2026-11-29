import { arrive, isBlocked, visitorState } from "@/lib/webchat/chats";
import { cleanClient } from "@/lib/webchat/client-info";
import { allow, cleanString, clientIp, originOf, preflight, readJson, reply, siteOf } from "@/lib/webchat/public";
import { isBot } from "@/lib/webchat/qualify";

/**
 * The widget loaded on a page of the website: picks up the visitor's chat (from the token their browser kept) or starts
 * a new one, which makes the sales team's portals ring. Returns the token and everything the widget shows.
 */
export async function POST(req: Request) {
  const origin = originOf(req);
  if (origin === null) return new Response(null, { status: 403 });
  const body = await readJson(req, 16_000);
  if (!body) return reply(origin, { error: "Bad request" }, 400);
  // search engines and SEO tools run the widget too: no chat, no ringing (the widget stays hidden)
  if (isBot(req.headers.get("user-agent"))) return reply(origin, { skip: true });
  const ip = clientIp(req);
  const token = cleanString(body.token, 64);
  // page views of a known visitor are cheap; new chats are limited per IP
  if (!allow(`widget-session:${ip}`, token ? 120 : 20, 60 * 60_000)) return reply(origin, { error: "Too many requests." }, 429);
  const visitorKey = /^[A-Za-z0-9_-]{16,64}$/.test(cleanString(body.visitorKey, 64)) ? cleanString(body.visitorKey, 64) : "";
  // an IP or browser the sales team blocked: the widget stays hidden, as for a bot
  if (await isBlocked(ip, visitorKey)) return reply(origin, { skip: true });
  const chat = await arrive({
    token: token || undefined,
    pageUrl: cleanString(body.pageUrl, 1000),
    pageTitle: cleanString(body.pageTitle, 300),
    referrer: cleanString(body.referrer, 1000),
    userAgent: req.headers.get("user-agent") ?? "",
    ip,
    visitorKey,
    client: cleanClient(body.client),
    site: siteOf(origin),
  });
  return reply(origin, { token: chat.token, state: await visitorState(chat) });
}

export const OPTIONS = preflight;
