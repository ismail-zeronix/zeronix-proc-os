import { jsonBody, portalCall } from "@/lib/portal-call";

/** The shopper's country ("KE", "" = not known), to preselect it at the checkout (lib/locate.ts). */
export async function POST(req: Request) {
  const { data } = await portalCall("/geo", { method: "POST", body: (await jsonBody(req, 200)) ?? {}, req });
  return Response.json({ country: typeof data.country === "string" ? data.country : "" }, { headers: { "Cache-Control": "no-store" } });
}
