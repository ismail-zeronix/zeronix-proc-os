import type { NextConfig } from "next";

/** Procurement used to live at the site root; keep old bookmarks and shared links working. */
const MOVED_TO_PROCUREMENT = ["compare", "import", "alerts", "price-lists", "suppliers", "products"];

/**
 * October 2026: deals, companies and contacts moved from Sales to CRM; Sales keeps customers, quotes and orders.
 * Old links in chat messages, emails and bookmarks still land on the right page.
 */
export const MOVED_FROM_SALES = [
  { source: "/sales/pipeline", destination: "/crm/deals" },
  { source: "/sales/deals/:path*", destination: "/crm/deals/:path*" },
  { source: "/sales/companies", destination: "/crm/companies" },
  { source: "/sales/companies/:path*", destination: "/crm/companies/:path*" },
  { source: "/sales/contacts", destination: "/crm/contacts" },
  { source: "/sales/new", destination: "/crm/new" },
];

/** November 2026: accounting settings moved under Accounts › Settings. */
const MOVED_IN_ACCOUNTS = [
  { source: "/accounts/tax-codes", destination: "/accounts/settings/tax-codes" },
  { source: "/accounts/opening", destination: "/accounts/settings/opening" },
];

/** December 2026: a saved document opens on one page; Edit opens it for changes there. */
const EDIT_PAGES = ["/sales/quotes", "/accounts/quotes", "/accounts/invoices", "/accounts/bills"].map((p) => ({ source: `${p}/:id/edit`, destination: `${p}/:id?edit=1` }));

/** December 2026: the Inventory app became the Stock pages of Accounts. */
const MOVED_FROM_INVENTORY = [
  { source: "/inventory", destination: "/accounts/stock" },
  { source: "/inventory/stock", destination: "/accounts/stock" },
  { source: "/inventory/items", destination: "/accounts/items" },
  { source: "/inventory/settings", destination: "/accounts/settings/stock" },
  { source: "/inventory/:path*", destination: "/accounts/stock/:path*" },
];

/**
 * November 2026: settings follow the app they configure (lib/settings/registry.ts). What every printing app shares went to
 * Admin › Settings, quote and sale defaults to Sales › Settings.
 */
const MOVED_SETTINGS = [
  { source: "/accounts/settings/templates", destination: "/admin/settings/templates" },
  { source: "/accounts/settings/letterhead", destination: "/admin/settings/letterhead" },
  { source: "/accounts/settings/numbering", destination: "/admin/settings/numbering" },
  { source: "/accounts/settings/quotes", destination: "/sales/settings/quotes" },
  { source: "/accounts/settings/documents", destination: "/sales/settings/terms" },
];

/** December 2026: Website › SEO became the SEO app; the old pages were about zeronixtech.com, its first project. */
const SEO_HOME = "/seo/zeronixtech.com";
const MOVED_TO_SEO = [
  ...Object.entries({
    searches: "google",
    opportunities: "google?view=near",
    rankings: "rankings",
    competitors: "competitors",
    check: "site-check",
    clusters: "keywords",
    calendar: "keywords?view=calendar",
    ideas: "keywords?view=ideas",
    links: "backlinks",
    ai: "ai-answers",
  }).map(([tab, page]) => ({ source: "/website/seo", has: [{ type: "query" as const, key: "tab", value: tab }], destination: `${SEO_HOME}/${page}` })),
  { source: "/website/seo", destination: SEO_HOME },
  { source: "/website/settings/search-console", destination: `${SEO_HOME}/settings` },
  { source: "/website/settings/dataforseo", destination: "/seo/settings/dataforseo" },
];

const nextConfig: NextConfig = {
  // The Docker build sets NEXT_OUTPUT=standalone (small image, `node server.js`). Local `npm run build` / `npm start`
  // stay as they were: standalone output needs symlink rights on Windows and does not run under `next start`.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  // Fixed when the app is built: the service worker (src/app/sw.js) carries it, so each deploy is seen as a new version.
  env: { APP_VERSION: new Date().toISOString() },
  // `npm run dev -- -H 0.0.0.0` serves the office LAN; without this, pages opened by IP load without their dev JS.
  allowedDevOrigins: ["192.168.*.*"],
  serverExternalPackages: ["pg", "bcryptjs"],
  // The login gate (proxy.ts) buffers request bodies, 10 MB by default and silently cut off beyond that.
  // Email attachments (15 MB) and Excel price lists (15 MB) need more room.
  experimental: {
    proxyClientMaxBodySize: "20mb",
    // A page visited in the last 30 s opens from the browser's copy instead of asking the server again (back to a list
    // from a record, tab to tab). Anything saved clears it at once (server actions revalidate), and chat and the bell
    // stay live over their stream.
    staleTimes: { dynamic: 30 },
  },
  /**
   * Security headers on every response. Other websites may not show the portal in a frame (clickjacking); the portal's
   * own frames (mail preview, visitor pages) still work. HSTS is ignored by browsers on plain http, so local development
   * is unaffected. A full Content-Security-Policy comes later, report-only first.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      ...MOVED_TO_PROCUREMENT.flatMap((p) => [
        { source: `/${p}`, destination: `/procurement/${p}`, permanent: false },
        { source: `/${p}/:path*`, destination: `/procurement/${p}/:path*`, permanent: false },
      ]),
      ...MOVED_FROM_SALES.map((r) => ({ ...r, permanent: false })),
      ...MOVED_IN_ACCOUNTS.map((r) => ({ ...r, permanent: false })),
      ...EDIT_PAGES.map((r) => ({ ...r, permanent: false })),
      ...MOVED_FROM_INVENTORY.map((r) => ({ ...r, permanent: false })),
      ...MOVED_SETTINGS.map((r) => ({ ...r, permanent: false })),
      ...MOVED_TO_SEO.map((r) => ({ ...r, permanent: false })),
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
