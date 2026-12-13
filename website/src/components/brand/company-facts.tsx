import { BadgeCheck, Building2, Globe } from "lucide-react";
import Link from "next/link";
import { AUTHORISED_BRANDS, LEGAL_NAME, MAIN_SITE, TRADE_LICENCE, VAT_TRN } from "@/lib/company";

/**
 * About page under the written body, and the home page (2026-12-13): the brands we are authorised for (logos, partner ids when filled in) and the
 * company's registration facts. Coded, not in the post body, so the numbers come from lib/company.ts and stay in step
 * with the footer, Contact and the Organization schema (Google Merchant Center misrepresentation review, 2026-12-05).
 */
export function CompanyFacts() {
  return (
    <section aria-labelledby="authorised-brands" className="container-site grid gap-4 py-6 sm:gap-6 lg:py-10">
      <div className="grid max-w-3xl gap-2">
        <h2 id="authorised-brands" className="text-h2">
          Authorised reseller
        </h2>
        <p className="text-lead text-muted-ink">
          {LEGAL_NAME} is an authorised reseller of Lenovo, HP and Dell. Every machine is genuine, UAE stock, with the
          manufacturer&apos;s warranty.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6">
        {AUTHORISED_BRANDS.map((b) => (
          <li key={b.name}>
            <Link href={b.href} className="grid h-full place-items-center gap-3 rounded-card border border-line bg-white p-6 transition-colors hover:border-brand-700">
              {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
              <img src={b.logo} alt={`${b.name} logo`} width={64} height={64} className="size-16" />
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <BadgeCheck aria-hidden className="size-4 text-brand-700" />
                Authorised {b.name} reseller
              </span>
              {b.partnerId && <span className="text-xs text-muted-ink">Partner ID {b.partnerId}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <dl className="grid gap-4 rounded-card bg-panel p-5 text-sm sm:grid-cols-2">
        <div className="flex gap-3">
          <Building2 aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" />
          <div className="grid gap-0.5">
            <dt className="text-muted-ink">Registered company</dt>
            <dd className="font-semibold text-ink">
              {LEGAL_NAME}, trade licence {TRADE_LICENCE.number} ({TRADE_LICENCE.authority}), TRN {VAT_TRN}
            </dd>
          </div>
        </div>
        <div className="flex gap-3">
          <Globe aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" />
          <div className="grid gap-0.5">
            <dt className="text-muted-ink">Our websites</dt>
            <dd className="text-ink">
              <a href={MAIN_SITE.url} className="font-semibold hover:text-brand-900">
                {MAIN_SITE.label}
              </a>{" "}
              is the main business site of {LEGAL_NAME}. zeronixtech.com is our online store.
            </dd>
          </div>
        </div>
      </dl>
    </section>
  );
}
