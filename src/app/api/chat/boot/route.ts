import { loadAccess } from "@/lib/auth/session";
import { listChannelsFor, listTeammates } from "@/lib/chat/channels";
import { prefsOf, presenceMap } from "@/lib/chat/presence";

/**
 * Everything the chat widget needs when a page opens, in one request instead of three: my conversations, teammates and
 * how they show, and my chat settings. Later reloads of each part use their own address (/api/chat/channels, /users, /me).
 */
export async function GET() {
  const access = await loadAccess();
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const me = access.user.id;
  const [channels, users, presence, prefs] = await Promise.all([listChannelsFor(me), listTeammates(me), presenceMap(), prefsOf(me)]);
  return Response.json({ channels, users: { users, presence }, me: prefs });
}
