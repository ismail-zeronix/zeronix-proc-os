import { visitorIp } from "@/lib/portal-call";

const MAX = 4 * 1024 * 1024;

/** One review photo (raw bytes, already made smaller in the browser), passed on to the portal as it is. */
export async function POST(req: Request, ctx: RouteContext<"/api/review/[token]/photo">) {
  const token = (await ctx.params).token;
  const base = process.env.PORTAL_INTERNAL_URL;
  const key = process.env.SITE_API_KEY;
  if (!/^\d{1,10}\.[A-Za-z0-9_-]{24}$/.test(token)) return Response.json({ error: "This review link is not valid." }, { status: 404 });
  if (!base || !key) return Response.json({ error: "Photos cannot be added right now." }, { status: 503 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return Response.json({ error: "That photo is too large (4 MB at most)." }, { status: 413 });
  const data = await req.arrayBuffer();
  if (data.byteLength > MAX) return Response.json({ error: "That photo is too large (4 MB at most)." }, { status: 413 });
  const res = await fetch(`${base.replace(/\/$/, "")}/api/site/reviews/${token}/photo`, {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/octet-stream",
      "x-site-key": key,
      "x-visitor-ip": visitorIp(req),
      "x-photo-width": String(Number(req.headers.get("x-photo-width")) || 0),
      "x-photo-height": String(Number(req.headers.get("x-photo-height")) || 0),
    },
    body: data,
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res) return Response.json({ error: "We could not reach the shop. Please try again." }, { status: 502 });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}
