import { cookies } from "next/headers";
import { CUSTOMER_COOKIE, jsonBody, portalCall } from "@/lib/portal-call";

/**
 * Customer account, all through the portal:
 * GET = profile and orders ({customer: null} when not signed in: a guest is normal, not an error in the browser
 * console), GET ?check=1 = only whether the sign-in still holds (session-watch.tsx), PUT = save the profile,
 * POST {action: "code", email} = email a sign-in code, POST {action: "verify", email, code} = sign in (sets the cookie),
 * POST {action: "logout", everywhere?} = sign out here, or on every device.
 * The portal decides how long a sign-in lasts (90 days after the last visit); each visit sets the cookie again. zx_signed
 * beside it tells the page's own script "1" signed in, "ended" signed out by the shop or from another device.
 */

type Jar = Awaited<ReturnType<typeof cookies>>;
const FLAG = "zx_signed";
const secure = process.env.NODE_ENV === "production";
const MAX_AGE = 90 * 86400;

function keep(jar: Jar, token: string) {
  jar.set(CUSTOMER_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: MAX_AGE });
  jar.set(FLAG, "1", { secure, sameSite: "lax", path: "/", maxAge: MAX_AGE });
}
function drop(jar: Jar, ended: boolean) {
  jar.delete(CUSTOMER_COOKIE);
  if (ended) jar.set(FLAG, "ended", { secure, sameSite: "lax", path: "/", maxAge: 3600 });
  else jar.delete(FLAG);
}

export async function GET(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const jar = await cookies();
  const token = jar.get(CUSTOMER_COOKIE)?.value;
  const check = new URL(req.url).searchParams.has("check");
  if (!token) {
    if (jar.get(FLAG)?.value === "1") jar.delete(FLAG);
    return Response.json({ customer: null, signedIn: false }, { headers });
  }
  const { status, data } = await portalCall(check ? "/account/session" : "/account/me", { req });
  if (status === 401) {
    drop(jar, data.ended === true);
    return Response.json({ customer: null, signedIn: false, ended: data.ended === true }, { headers });
  }
  if (status === 200) keep(jar, token);
  // the shop not answering is no reason to sign anyone out
  if (check) return Response.json({ signedIn: true }, { headers });
  return Response.json(data, { status, headers });
}

export async function PUT(req: Request) {
  const body = await jsonBody(req);
  if (!body) return Response.json({ error: "Please check the form." }, { status: 400 });
  const { status, data } = await portalCall("/account/me", { method: "PUT", body, req });
  return Response.json(data, { status });
}

export async function POST(req: Request) {
  const body = await jsonBody(req, 2000);
  if (!body) return Response.json({ error: "Please check the form." }, { status: 400 });
  const jar = await cookies();
  if (body.action === "logout") {
    const { status, data } = await portalCall("/account/session", { method: "POST", body: { everywhere: body.everywhere === true }, req });
    if (status !== 200 && body.everywhere === true) return Response.json(data, { status });
    drop(jar, false);
    return Response.json({ ok: true });
  }
  if (body.action === "code") {
    const { status, data } = await portalCall("/account/code", { method: "POST", body: { email: body.email }, req });
    return Response.json(data, { status });
  }
  if (body.action === "verify") {
    const { status, data } = await portalCall("/account/verify", { method: "POST", body: { email: body.email, code: body.code, ua: (req.headers.get("user-agent") ?? "").slice(0, 500) }, req });
    if (status === 200 && typeof data.token === "string") {
      keep(jar, data.token);
      return Response.json({ ok: true, isNew: data.isNew === true });
    }
    return Response.json(data, { status });
  }
  return Response.json({ error: "Unknown request." }, { status: 400 });
}
