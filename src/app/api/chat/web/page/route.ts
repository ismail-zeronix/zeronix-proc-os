import { loadAccess } from "@/lib/auth/session";
import { pageChats } from "@/lib/webchat/chats";
import { WEB_DETAILS, type WebListFilter } from "@/lib/webchat/types";

/** A page of the Chat app's full Website list, filtered (see WebListFilter); `offset` counts rows already shown. */
export async function GET(req: Request) {
  const access = await loadAccess();
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!access.apps.includes("crm")) return Response.json({ chats: [], more: false });
  const p = new URL(req.url).searchParams;
  const pick = <T extends string>(v: string | null, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
  const agent = Number(p.get("agent"));
  const f: WebListFilter = {
    q: p.get("q")?.slice(0, 100) || undefined,
    status: pick(p.get("status"), ["waiting", "active", "closed"] as const),
    site: p.get("site")?.slice(0, 200) || undefined,
    place: p.get("place")?.slice(0, 200) || undefined,
    details: pick(p.get("details"), WEB_DETAILS),
    agent: Number.isInteger(agent) && agent > 0 ? agent : undefined,
    rated: pick(p.get("rated"), ["any", "good", "bad"] as const),
    returning: p.get("returning") === "1" || undefined,
    blocked: p.get("blocked") === "1" || undefined,
  };
  const offset = Math.min(Math.max(Number(p.get("offset")) || 0, 0), 100_000);
  return Response.json(await pageChats(access.user.id, f, offset));
}
