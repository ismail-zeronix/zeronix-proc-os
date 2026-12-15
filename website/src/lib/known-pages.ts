import { BLOG_TERM_KINDS, OLD_BLOG_CATEGORIES } from "./blog-redirects";
import { BRAND_SEO } from "./seo-brands";
import { EMIRATE_PAGES } from "./seo-emirates";

/**
 * Which addresses really exist, so the proxy (src/proxy.ts) can answer a missing page with a true 404 (SEO, 2026-12-06).
 *
 * Why: every route has a loading screen (loading.tsx), and a streamed page has already sent "200 OK" by the time it
 * finds out its product or post does not exist. Next.js then only adds a noindex tag, which Search Console reports as a
 * "soft 404", and broken links go unnoticed. The Next.js docs (streaming, "The HTTP contract") say to decide a 404 in
 * the proxy, before rendering starts.
 *
 * The list comes from the portal's sitemap data (every published page). pageExists() answers false only when it is sure;
 * anything it does not know (a fixed page, a file, a blog category) is null and left to the page itself. movedTo() gives
 * the real address of a product asked for under another category, or a post under another section, so the proxy can
 * send a true 308 (the page's own permanentRedirect() comes too late, after the stream has started).
 */

/** The fixed top-level routes and files in src/app (tests/website-known-pages.test.ts checks this against the folder). */
export const TOP_ROUTES = new Set([
  "account",
  "api",
  "blog",
  "brand",
  "brands",
  "cart",
  "checkout",
  "collections",
  "compare",
  "connect",
  "contact",
  "cookies",
  "export",
  "feed",
  "feeds",
  "fonts",
  "gaming",
  "guides",
  "industries",
  "mcp",
  "md",
  "media",
  "offers",
  "products",
  "quote",
  "review",
  "review-photo",
  "search",
  "services",
  "video-conferencing",
  "wholesale",
]);

export interface KnownPages {
  categories: Set<string>;
  /** Product slug → its address (/products/{category}/{slug}). */
  products: Map<string, string>;
  /** Post slug → its address. Every type counts: /guides/x of a blog post is moved to /blog/x. */
  posts: Map<string, string>;
  industries: Set<string>;
  brands: Set<string>;
  authors: Set<string>;
  /** Blog landing pages with posts, as "kind/slug": "topic/business-laptops". */
  blogTerms: Set<string>;
  /** Published collections (/collections/slug). Optional: lists built before collections existed. */
  collections?: Set<string>;
  /** Published offers (/offers/slug). Optional, as for collections. */
  offers?: Set<string>;
}

const isTermKind = (x: string | undefined) => (BLOG_TERM_KINDS as readonly string[]).includes(x ?? "");

/** Reads the sitemap paths (portal /api/site/sitemap) into sets of slugs per kind of page. */
export function knownFromPaths(paths: string[]): KnownPages {
  const k: KnownPages = { categories: new Set(), products: new Map(), posts: new Map(), industries: new Set(), brands: new Set(), authors: new Set(), blogTerms: new Set(), collections: new Set(), offers: new Set() };
  for (const path of paths) {
    const s = path.split("/").filter(Boolean);
    if (s[0] === "products" && s.length === 2) k.categories.add(s[1]);
    else if (s[0] === "products" && s.length === 3) k.products.set(s[2], path);
    else if ((s[0] === "guides" || s[0] === "blog" || s[0] === "services") && s.length === 2) k.posts.set(s[1], path);
    else if (s[0] === "blog" && s[1] === "author" && s.length === 3) k.authors.add(s[2]);
    else if (s[0] === "blog" && isTermKind(s[1]) && s.length === 3) k.blogTerms.add(`${s[1]}/${s[2]}`);
    else if (s[0] === "industries" && s.length === 2) k.industries.add(s[1]);
    else if (s[0] === "brands" && s.length === 2) k.brands.add(s[1]);
    else if (s[0] === "collections" && s.length === 2) k.collections?.add(s[1]);
    else if (s[0] === "offers" && s.length === 2) k.offers?.add(s[1]);
    else if (s.length === 1 && !TOP_ROUTES.has(s[0])) k.posts.set(s[0], path);
  }
  return k;
}

/**
 * true = the page exists, false = it certainly does not (answer 404), null = not for this list to say.
 * `pathname` as the request has it (no query string).
 */
export function pageExists(pathname: string, k: KnownPages): boolean | null {
  let s: string[];
  try {
    s = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  // files (robots.txt, sitemap.xml, .well-known, pictures) and the home page are not judged
  if (!s.length || s.some((x) => x.includes("."))) return null;
  const [a, b, c] = s;
  if (s.length === 1) return TOP_ROUTES.has(a) ? null : k.posts.has(a);
  switch (a) {
    case "products":
      if (s.length === 2) return k.categories.has(b);
      // the product page itself moves a product to its own category, so any category is fine here
      if (s.length === 3) return k.products.has(c);
      return null;
    case "guides":
    case "services":
      return s.length === 2 ? k.posts.has(b) : null;
    case "blog":
      if (s.length === 2) return k.posts.has(b);
      if (s.length === 3 && b === "author") return k.authors.has(c);
      if (s.length === 3 && isTermKind(b)) return k.blogTerms.has(`${b}/${c}`);
      return null;
    case "industries":
      return s.length === 2 ? k.industries.has(b) : null;
    case "brands":
      if (s.length === 2) return k.brands.has(b);
      if (s.length === 3) return k.brands.has(b) && Boolean(BRAND_SEO[b]?.categories[c]) ? null : false;
      return null;
    case "compare": {
      if (s.length !== 2) return null;
      // "a-vs-b" (up to four): the page compares the ones it finds, so it needs at least two that exist
      const found = b.split("-vs-").filter((x) => k.products.has(x)).length;
      return found >= 2 ? null : false;
    }
    case "collections":
      if (s.length !== 2) return null;
      return k.collections ? k.collections.has(b) : null;
    case "offers":
      if (s.length !== 2) return null;
      return k.offers ? k.offers.has(b) : null;
    case "video-conferencing":
      return s.length === 2 ? EMIRATE_PAGES.some((e) => e.slug === b) : null;
    default:
      return null;
  }
}

// ---------- the list, kept in memory by the proxy ----------

const FRESH_MS = 5 * 60_000;
/** A miss refreshes the list (a page published a moment ago), but at most this often, so junk addresses cost little. */
const MISS_REFRESH_MS = 30_000;

let cache: { at: number; pages: KnownPages } | null = null;
let loading: Promise<void> | null = null;

async function load(): Promise<void> {
  const base = process.env.PORTAL_INTERNAL_URL;
  const key = process.env.SITE_API_KEY;
  if (!base || !key) return;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/site/sitemap`, { headers: { "x-site-key": key }, cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return;
    const data = (await res.json()) as { entries?: { path: string }[] };
    if (!Array.isArray(data.entries) || !data.entries.length) return;
    cache = { at: Date.now(), pages: knownFromPaths(data.entries.map((e) => e.path)) };
  } catch {
    /* the portal is away: keep the last list (or none), and let every page through */
  }
}

function refresh(): Promise<void> {
  loading ??= load().finally(() => (loading = null));
  return loading;
}

/**
 * Is this page missing for sure? Only a definite "no" from a list loaded from the portal counts; without a list
 * (portal down, first start) every page goes through as before.
 */
/** The page's real address when this one only leads to it (a product under another category, a post under another section). */
export function movedTo(pathname: string, k: KnownPages): string | null {
  let s: string[];
  try {
    s = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  let to: string | undefined;
  if (s[0] === "products" && s.length === 3) to = k.products.get(s[2]);
  // an old blog category (the categories were product areas until 2026-12-06), unless a new one took its name
  else if (s[0] === "blog" && s[1] === "category" && s.length === 3 && !k.blogTerms.has(`category/${s[2]}`)) to = OLD_BLOG_CATEGORIES[s[2]];
  else if ((s[0] === "guides" || s[0] === "blog" || s[0] === "services") && s.length === 2) to = k.posts.get(s[1]);
  else if (s.length === 1 && !TOP_ROUTES.has(s[0]) && !s[0].includes(".")) to = k.posts.get(s[0]);
  return to && to !== "/" + s.join("/") ? to : null;
}

/** What the proxy does with a page: "missing" (404), { to } (308 to its real address) or null (as usual). */
export async function checkPage(pathname: string): Promise<"missing" | { to: string } | null> {
  if (!cache || Date.now() - cache.at > FRESH_MS) await refresh();
  if (!cache) return null;
  const to = movedTo(pathname, cache.pages);
  if (to) return { to };
  return (await isMissingPage(pathname)) ? "missing" : null;
}

async function isMissingPage(pathname: string): Promise<boolean> {
  if (!cache || Date.now() - cache.at > FRESH_MS) await refresh();
  if (!cache) return false;
  if (pageExists(pathname, cache.pages) !== false) return false;
  // not in the list: perhaps published a moment ago, so look once more (not more than every 30 seconds)
  if (Date.now() - cache.at > MISS_REFRESH_MS) {
    await refresh();
    if (!cache || pageExists(pathname, cache.pages) !== false) return false;
  }
  return true;
}
