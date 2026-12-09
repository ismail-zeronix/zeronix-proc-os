import { z } from "zod";
import { checkSession, signOut } from "@/lib/website/customer-sessions";
import { guardSite, siteJson } from "@/lib/website/site-key";

/**
 * The browser's sign-in (token in x-customer-token). GET = is it still open (a visit renews it); 401 with `ended` when we
 * or another device of theirs ended it. POST {everywhere} = sign out of this browser, or of every device.
 */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const s = await checkSession(req.headers.get("x-customer-token"));
  return s.open ? siteJson({ ok: true }) : siteJson({ error: "Not signed in", ended: s.ended }, 401);
}

export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const body = z.object({ everywhere: z.boolean() }).safeParse(await req.json().catch(() => null));
  await signOut(req.headers.get("x-customer-token"), body.success && body.data.everywhere);
  return siteJson({ ok: true });
}
