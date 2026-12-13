import { jsonBody, portalCall } from "@/lib/portal-call";

/**
 * The international order request (request-form.tsx) posts here; the site passes it to the portal's /api/site/quotes,
 * which prices it again, stores it once per requestKey and answers with its ZRX-REQ reference. Bots that fill the
 * hidden "website" field get a polite answer and nothing is stored.
 */
export async function POST(req: Request) {
  const body = await jsonBody(req);
  if (!body || typeof body.export !== "object" || !body.export) return Response.json({ error: "Please check the form." }, { status: 400 });
  if (typeof body.website === "string" && body.website.trim()) return Response.json({ ok: true, reference: "ZRX-REQ-000000", items: [], details: {} });
  delete body.website;
  const { status, data } = await portalCall("/quotes", { method: "POST", body, req });
  return Response.json(data, { status });
}
