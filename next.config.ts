import type { NextConfig } from "next";

/**
 * December 2026: one menu instead of the Sales, Accounts, Inventory and Admin apps, every page at a short address of its
 * own, and one Settings screen. Old links in chat messages, emails and bookmarks still land on the right page. The first
 * rule that matches wins, so the longer addresses come first.
 */
const FLAT = ["customers", "suppliers", "quotes", "orders", "invoices", "credit-notes", "debit-notes", "bills", "expenses", "journals", "reports", "items", "vat", "closing-stock"];
export const OLD_ADDRESSES: { source: string; destination: string }[] = [
  // settings, from wherever they were
  { source: "/accounts/settings/opening", destination: "/journals/opening" },
  { source: "/accounts/settings/tax-codes", destination: "/settings/tax" },
  { source: "/accounts/settings/vat", destination: "/settings/tax" },
  { source: "/accounts/settings/:path*", destination: "/settings/accounting" },
  { source: "/accounts/settings", destination: "/settings/accounting" },
  { source: "/admin/settings/apps", destination: "/settings/features" },
  { source: "/admin/settings/company", destination: "/settings/company" },
  { source: "/admin/settings/data", destination: "/settings/plan" },
  { source: "/admin/settings/hours", destination: "/settings/attendance" },
  { source: "/admin/settings/letterhead", destination: "/settings/texts" },
  { source: "/admin/settings/notifications", destination: "/settings/alerts" },
  { source: "/admin/settings/numbering", destination: "/settings/numbers" },
  { source: "/admin/settings/templates", destination: "/settings/paper" },
  { source: "/admin/settings", destination: "/settings" },
  { source: "/admin/users/:path*", destination: "/settings/people" },
  { source: "/admin/users", destination: "/settings/people" },
  { source: "/admin/:path*", destination: "/settings" },
  { source: "/admin", destination: "/settings" },
  { source: "/sales/settings/:path*", destination: "/settings/sales" },
  { source: "/sales/settings", destination: "/settings/sales" },
  { source: "/inventory/settings", destination: "/settings/items" },
  { source: "/crm/settings", destination: "/settings/crm" },
  { source: "/projects/settings/:path*", destination: "/settings/projects" },
  { source: "/projects/settings", destination: "/settings/projects" },
  // money and goods, now in the one menu
  { source: "/accounts/to-invoice", destination: "/orders?view=delivered" },
  { source: "/orders/to-invoice", destination: "/orders?view=delivered" },
  { source: "/accounts/payments-made/:path*", destination: "/payments-out/:path*" },
  { source: "/accounts/payments-made", destination: "/payments-out" },
  { source: "/accounts/payments/:path*", destination: "/payments-in/:path*" },
  { source: "/accounts/payments", destination: "/payments-in" },
  { source: "/accounts/chart", destination: "/chart-of-accounts" },
  ...["accounts", "sales"].flatMap((app) => FLAT.flatMap((p) => [{ source: `/${app}/${p}/:path*`, destination: `/${p}/:path*` }, { source: `/${app}/${p}`, destination: `/${p}` }])),
  ...["items", "adjustments", "serials", "stock"].flatMap((p) => [{ source: `/inventory/${p}/:path*`, destination: `/${p}/:path*` }, { source: `/inventory/${p}`, destination: `/${p}` }]),
  { source: "/accounts", destination: "/accounting" },
  // October 2026: deals, companies and contacts went from Sales to CRM
  { source: "/sales/pipeline", destination: "/crm/deals" },
  { source: "/sales/deals/:path*", destination: "/crm/deals/:path*" },
  { source: "/sales/companies/:path*", destination: "/contacts/:path*" },
  { source: "/sales/companies", destination: "/contacts" },
  // December 2026: one record for every customer, supplier and prospect
  { source: "/crm/companies/:path*", destination: "/contacts/:path*" },
  { source: "/crm/companies", destination: "/contacts" },
  { source: "/sales/contacts", destination: "/crm/contacts" },
  { source: "/sales/new", destination: "/crm/new" },
];

const CSP = [
  "default-src 'self'",
  // Next writes the page's data as inline scripts; only `next dev` also needs eval
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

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
  // Uploaded files and Excel imports (15 MB) need more room.
  experimental: {
    proxyClientMaxBodySize: "20mb",
    // A page visited in the last 30 s opens from the browser's copy instead of asking the server again (back to a list
    // from a record, tab to tab). Anything saved clears it at once (server actions revalidate), and chat and the bell
    // stay live over their stream.
    staleTimes: { dynamic: 30 },
  },
  /**
   * Security headers on every response. Other websites may not show the portal in a frame (clickjacking); the portal's
   * own frames still work. Pages load scripts, pictures and data from this address only, so text that slipped in as code
   * could neither fetch a script nor send anything away. HSTS is ignored by browsers on plain http, so local development
   * is unaffected.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: CSP },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  async redirects() {
    return OLD_ADDRESSES.map((r) => ({ ...r, permanent: false }));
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
