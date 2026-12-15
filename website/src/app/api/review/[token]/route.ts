import { jsonBody, portalCall } from "@/lib/portal-call";

/** The review form saves here: one product review or the private service rating. Passed on to the portal. */
export async function POST(req: Request, ctx: RouteContext<"/api/review/[token]">) {
  const token = (await ctx.params).token;
  if (!/^\d{1,10}\.[A-Za-z0-9_-]{24}$/.test(token)) return Response.json({ error: "This review link is not valid." }, { status: 404 });
  const body = await jsonBody(req);
  if (!body) return Response.json({ error: "Please check the form." }, { status: 400 });
  const { status, data } = await portalCall(`/reviews/${token}`, { method: "POST", body, req });
  return Response.json(data, { status });
}
