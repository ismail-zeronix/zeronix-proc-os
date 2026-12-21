import { loadAccess } from "@/lib/auth/session";
import { peek } from "@/lib/peek";

/** The short card behind a hovered customer, supplier, invoice or bill link. 404 for what this person may not open. */
export async function GET(req: Request) {
  const access = await loadAccess();
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const u = new URL(req.url);
  const card = await peek(access, u.searchParams.get("kind") ?? "", Number(u.searchParams.get("id")));
  if (!card) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(card, { headers: { "Cache-Control": "private, max-age=20" } });
}
