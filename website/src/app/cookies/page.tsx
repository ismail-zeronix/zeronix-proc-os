import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/catalog/page-parts";
import { CookieSettingsLink } from "@/components/layout/consent-banner";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Cookie policy and consent settings",
  description: "Which cookies and browser storage ZeronixTech uses, why, for how long, and how to change your choice.",
  alternates: { canonical: "/cookies" },
};

/** When this list last changed; bump with the table. */
const UPDATED = "2 December 2026";

type Row = { name: string; by: string; purpose: string; kept: string };

/**
 * /cookies (owner 2026-12-02): what the site stores, grouped like the cookie banner (lib/consent.ts). Analytics and
 * marketing rows are only set after the visitor allows them; the necessary ones keep the site working.
 */
const GROUPS: { title: string; text: string; rows: Row[] }[] = [
  {
    title: "Necessary",
    text: "These keep the site working and are always on. They are not used for tracking.",
    rows: [
      { name: "zx_customer", by: "ZeronixTech", purpose: "Keeps you signed in to your account (cookie)", kept: "30 days" },
      { name: "zx-cart, zx-quote-list", by: "ZeronixTech", purpose: "Your cart and quote list (browser storage)", kept: "Until you clear them" },
      { name: "zx-cart-id", by: "ZeronixTech", purpose: "A random code for your cart, so we can keep a copy of it and help you finish your order (browser storage; see the privacy policy, Shopping)", kept: "Until you order; then a new code" },
      { name: "zx-offer", by: "ZeronixTech", purpose: "An offer from a cart reminder email, so the checkout can apply it (browser storage)", kept: "Until you order or it ends (7 days)" },
      { name: "zx-consent", by: "ZeronixTech", purpose: "Remembers your cookie choice (browser storage)", kept: "Until you change it" },
      { name: "zx-chat-*", by: "ZeronixTech", purpose: "Keeps your live chat with our team open between pages (browser storage)", kept: "Until the chat ends or you clear it" },
      { name: "Visit counter", by: "ZeronixTech", purpose: "Counts page views and which page brought you here, without cookies and without identifying you", kept: "This browser tab; the first visit is remembered for later enquiries" },
    ],
  },
  {
    title: "Analytics",
    text: "Only after you allow Analytics. They show us which pages help and where people get stuck.",
    rows: [
      { name: "_ga, _ga_*", by: "Google Analytics", purpose: "Tells visits apart to count visitors and pages", kept: "Up to 2 years" },
      { name: "_clck, _clsk", by: "Microsoft Clarity", purpose: "Anonymous session replays and heatmaps of how pages are used", kept: "Up to 1 year / 1 day" },
    ],
  },
  {
    title: "Marketing",
    text: "Only after you allow Marketing. They measure whether our Google ads lead to enquiries.",
    rows: [{ name: "_gcl_au and similar", by: "Google Ads", purpose: "Links an ad click to a later enquiry", kept: "About 90 days" }],
  },
];

export default function CookiesPage() {
  return (
    <section className="container-site grid max-w-4xl gap-6 py-6 lg:py-10">
      <Breadcrumbs items={[{ href: "/cookies", label: "Cookie policy" }]} />
      <div className="grid gap-2">
        <h1 className="text-h1">Cookie policy</h1>
        <p className="text-lead text-muted-ink">
          What ZeronixTech stores in your browser, why, and for how long. You choose what to allow, and you can change it at any time.
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <CookieSettingsLink className="inline-flex h-10 items-center rounded-lg bg-brand-900 px-4 text-sm font-semibold text-on-brand hover:bg-brand-800" />
          <Link href="/privacy" className="text-sm font-semibold text-brand-900 hover:underline">
            Privacy policy
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-line/70 bg-panel p-4 text-sm sm:p-6">
        <h2 className="text-h3">How consent works here</h2>
        <p className="mt-2 text-muted-ink">
          We use Google Consent Mode. Until you choose, Google Analytics and Google Ads store nothing in your browser and receive only anonymous signals
          without cookies, which Google uses to estimate totals. Microsoft Clarity does not load at all until you allow Analytics. The site, your cart,
          quotes and chat work the same whatever you choose.
        </p>
      </div>

      {GROUPS.map((g) => (
        <div key={g.title} className="grid gap-3">
          <div>
            <h2 className="text-h2">{g.title}</h2>
            <p className="mt-1 text-sm text-muted-ink">{g.text}</p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
              <thead className="bg-surface-soft text-xs text-muted-ink">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Set by</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Why</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Kept for</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {g.rows.map((r) => (
                  <tr key={r.name}>
                    <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-ink">{r.name}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{r.by}</td>
                    <td className="px-3 py-2.5 text-muted-ink">{r.purpose}</td>
                    <td className="px-3 py-2.5 text-muted-ink">{r.kept}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="grid gap-2 text-sm text-muted-ink">
        <p>
          Google and Microsoft set the exact names and lifetimes of their cookies and may change them. You can also delete cookies and site data in your
          browser settings at any time.
        </p>
        <p>
          Questions about your data? Write to{" "}
          <a href="mailto:info@zeronix.ae" className="font-semibold text-brand-900 hover:underline">
            info@zeronix.ae
          </a>
          . Last updated {UPDATED}.
        </p>
      </div>
    </section>
  );
}
