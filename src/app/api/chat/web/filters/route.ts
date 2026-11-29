import { loadAccess } from "@/lib/auth/session";
import { listBlocks, webFacets } from "@/lib/webchat/chats";

/** The full Website list's filter choices (websites, places, agents) and the block list. */
export async function GET() {
  const access = await loadAccess();
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!access.apps.includes("crm")) return Response.json({ error: "Not found" }, { status: 404 });
  const [facets, blocks] = await Promise.all([webFacets(), listBlocks()]);
  return Response.json({ facets, blocks });
}
