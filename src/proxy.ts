import { NextResponse, type NextRequest } from "next/server";
import { PLATFORM_COOKIE, verifyPlatform } from "@/lib/auth/platform-token";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/token";

/**
 * Open without signing in: health, sign-in and what comes before it (invitation, forgotten password, trial request, the
 * legal pages). The platform console has its own sign-in. The installed app's files are left out by the matcher below.
 */
export async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  if (pathname === "/api/health" || pathname === "/api/health/db") return NextResponse.next();
  // an invitation link is opened before its person has an account
  if (pathname.startsWith("/invite/")) return NextResponse.next();
  // "Forgot password?" and the emailed link to choose a new one are used by someone who cannot sign in
  if (pathname === "/forgot-password" || pathname.startsWith("/reset-password/")) return NextResponse.next();
  // a company asking for a free trial has no account yet
  if (pathname === "/request-trial") return NextResponse.next();
  // the terms and privacy notice are read before signing up or in
  if (pathname.startsWith("/legal/")) return NextResponse.next();
  // the platform console has its own sign-in (password + authenticator code), apart from every organisation's
  if (pathname === "/platform" || pathname.startsWith("/platform/")) {
    if (pathname === "/platform/login" || pathname === "/platform/signout" || pathname === "/platform/exit") return NextResponse.next();
    if (await verifyPlatform(req.cookies.get(PLATFORM_COOKIE)?.value)) return NextResponse.next();
    return NextResponse.redirect(new URL("/platform/login", req.url));
  }
  const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const isLogin = pathname === "/login";

  if (!user && !isLogin) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = new URL("/login", req.url);
    // keep the query too, so a shared link with filters opens as it was
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }

  if (user && isLogin) return NextResponse.redirect(new URL("/", req.url));
  return NextResponse.next();
}

/**
 * Static files skip the gate, and so do the installed app's own files (manifest, service worker, offline page, icons,
 * launch images): browsers fetch the manifest without cookies, and a service worker may not load through a redirect.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|manifest.webmanifest|sw.js|offline.html|icons/|splash/|fonts/|.*\\.(?:png|jpg|svg|ico)$).*)",
  ],
};
