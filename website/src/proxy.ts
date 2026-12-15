import { NextResponse, type NextRequest } from "next/server";
import { acceptsMarkdown, linkHeader, markdownRoute } from "@/lib/agent";
import { OLD_BUILD_SLUGS } from "@/lib/gaming";
import { checkPage } from "@/lib/known-pages";

/** Where a missing page is sent (inside, the address bar keeps the asked-for address): no page has this slug. */
const NOT_FOUND_PATH = "/zz-page-not-found";

/**
 * One address per page: www.zeronixtech.com moves permanently to zeronixtech.com (SITE_URL), so search engines never
 * see two copies of the site. Caddy keeps the visitor's Host header, which is what this reads.
 *
 * Agents (website/SEO-AGENTIC.md): a request for `Accept: text/markdown`, or a path ending in `.md`, is answered from
 * /md (Markdown copy of the same page); the home page also carries a Link header that points to the sitemap, llms.txt
 * and the API catalog.
 */
export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (host.startsWith("www.")) {
    const site = new URL(process.env.SITE_URL || "https://zeronixtech.com");
    if (host.slice(4).split(":")[0] === site.hostname) return NextResponse.redirect(new URL(req.nextUrl.pathname + req.nextUrl.search, site), 308);
  }

  // http to https on the live host (behind Caddy the original scheme is in X-Forwarded-Proto); local http stays as it is
  const live = new URL(process.env.SITE_URL || "https://zeronixtech.com");
  if (live.protocol === "https:" && req.headers.get("x-forwarded-proto") === "http" && host.split(":")[0] === live.hostname) {
    return NextResponse.redirect(new URL(req.nextUrl.pathname + req.nextUrl.search, live), 308);
  }

  const { pathname } = req.nextUrl;
  const wantsMarkdown = pathname.endsWith(".md") || acceptsMarkdown(req.headers.get("accept"));
  if ((req.method === "GET" || req.method === "HEAD") && wantsMarkdown && markdownRoute(pathname)) {
    const to = req.nextUrl.clone();
    to.pathname = `/md${pathname.replace(/\.md$/, "").replace(/\/+$/, "") || "/"}`.replace(/\/$/, "");
    return NextResponse.rewrite(to);
  }

  // the portal editor's live preview of a draft (signed ?preview= token, checked by the portal): not in the list of
  // known pages yet, shown inside the portal's frame, never indexed or cached
  if ((pathname.startsWith("/collections/") || pathname.startsWith("/offers/")) && req.nextUrl.searchParams.has("preview")) {
    const res = NextResponse.next();
    const portal = process.env.PORTAL_PUBLIC_URL?.replace(/\/+$/, "");
    res.headers.set("Content-Security-Policy", `frame-ancestors 'self'${portal ? ` ${portal}` : ""}`);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }

  // a product, post or other page that does not exist answers a real 404, and one asked for under the wrong category
  // or section a real 308 (lib/known-pages.ts: a streamed page can no longer change its "200 OK" once it finds out)
  if (req.method === "GET" || req.method === "HEAD") {
    const page = await checkPage(pathname);
    // the made-up gaming builds, once unpublished, move to the gaming page instead of a 404
    if (page === "missing" && pathname.startsWith("/products/") && OLD_BUILD_SLUGS.has(pathname.split("/")[3] ?? "")) return NextResponse.redirect(new URL("/gaming", host.split(":")[0] === live.hostname ? live : req.url), 308);
    if (page === "missing") return NextResponse.rewrite(new URL(NOT_FOUND_PATH, req.url), { status: 404 });
    // on the live host the address is built on SITE_URL (https), as the request inside Docker arrives over plain http
    if (page) return NextResponse.redirect(new URL(page.to + req.nextUrl.search, host.split(":")[0] === live.hostname ? live : req.url), 308);
  }

  const res = NextResponse.next();
  if (pathname === "/") res.headers.append("Link", linkHeader());
  return res;
}

export const config = {
  // pages and files, not Next's own assets
  matcher: ["/((?!_next/static|_next/image).*)"],
};
