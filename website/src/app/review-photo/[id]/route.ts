/**
 * A buyer's review photo, from the portal: public while its review is approved; with ?t= (the review link) the buyer
 * sees their own photos on the form before approval. Not for search engines.
 */
export async function GET(req: Request, ctx: RouteContext<"/review-photo/[id]">) {
  const id = (await ctx.params).id;
  const base = process.env.PORTAL_INTERNAL_URL;
  const key = process.env.SITE_API_KEY;
  if (!/^\d{1,10}$/.test(id) || !base || !key) return new Response("Not found", { status: 404 });
  const t = new URL(req.url).searchParams.get("t");
  const q = t && /^\d{1,10}\.[A-Za-z0-9_-]{24}$/.test(t) ? `?t=${encodeURIComponent(t)}` : "";
  const res = await fetch(`${base.replace(/\/$/, "")}/api/site/review-photo/${id}${q}`, { headers: { "x-site-key": key }, cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.body) return new Response("Not found", { status: res?.status === 404 ? 404 : 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": res.headers.get("Cache-Control") ?? "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
