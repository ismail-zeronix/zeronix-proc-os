import { Mail } from "lucide-react";
import Image from "next/image";
import { SOFTWARE_EMAILS } from "@/lib/sales-team";

/**
 * "Our other brands" on the About page: the two Zeronix Technology LLC sister brands, each with its own logo, a banner,
 * a short brief and a followed link to its site (a real backlink, so no nofollow). The dark banner colours are each
 * brand's own logo colours, not this site's theme, because both logos are drawn for a dark background.
 */

type SisterBrand = {
  name: string;
  url: string;
  host: string;
  kind: string;
  tagline: string;
  brief: string;
  points: string[];
};

const EAZYTIME: SisterBrand = {
  name: "EazyTime",
  url: "https://eazytime.app/",
  host: "eazytime.app",
  kind: "Time & attendance software",
  tagline: "Time and attendance for contract and multi-site teams",
  brief:
    "EazyTime is our cloud time and attendance platform for UAE businesses. It takes clock-ins from ZKTeco and other biometric terminals, the mobile app with GPS, kiosks and QR or NFC, then handles shifts, overtime and leave and produces payroll-ready reports. Cloud or on-premise, built and supported in Dubai.",
  points: [
    "Face, fingerprint, GPS, NFC and QR clock-in",
    "Geofenced attendance for every site",
    "UAE labour-law overtime and leave rules",
    "Shift and roster builder",
    "Emirates ID, visa and passport expiry alerts",
    "Sends attendance to SAP, Zoho, Odoo or any HRMS",
  ],
};

const BIOMETRIC: SisterBrand = {
  name: "biometricdevice",
  url: "https://biometricdevice.ae/",
  host: "biometricdevice.ae",
  kind: "Biometric attendance & access control",
  tagline: "Biometric attendance and access control, installed across the UAE",
  brief:
    "biometricdevice.ae supplies, installs and supports biometric attendance and access control systems in all seven emirates. It covers construction sites, factories, offices, retail, hospitality, labour camps and schools, starting with a free site survey and a fixed written quote.",
  points: [
    "Face, fingerprint and palm terminals",
    "Card and RFID readers, turnstiles and speed gates",
    "ZKTeco, Suprema and Hikvision hardware",
    "WPS payroll export with UAE overtime rules",
    "Attendance and access control on one employee list",
    "Free site survey and fixed quotation",
  ],
};

export function SisterBrands() {
  return (
    <section aria-labelledby="sister-brands" className="container-site grid gap-4 py-6 sm:gap-6 lg:py-10">
      <div className="grid max-w-3xl gap-2">
        <h2 id="sister-brands" className="text-h2">
          Our other brands
        </h2>
        <p className="text-lead text-muted-ink">
          Zeronix Technology LLC also runs two specialist brands for workforce attendance: our own attendance software, and
          a team that supplies and installs biometric devices.
        </p>
      </div>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <BrandCard brand={EAZYTIME} banner={<EazyTimeBanner />} />
        <BrandCard brand={BIOMETRIC} banner={<BiometricBanner />} />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-surface-soft px-4 py-3 text-sm text-ink">
        <Mail aria-hidden className="size-4 shrink-0 text-brand-700" />
        For software queries (EazyTime, attendance and access control) or anything else, email
        {SOFTWARE_EMAILS.map((e, i) => (
          <span key={e}>
            <a href={`mailto:${e}`} className="font-semibold text-brand-900 hover:underline">
              {e}
            </a>
            {i < SOFTWARE_EMAILS.length - 1 ? <span className="px-1.5 text-muted-ink">|</span> : null}
          </span>
        ))}
      </p>
    </section>
  );
}

function BrandCard({ brand, banner }: { brand: SisterBrand; banner: React.ReactNode }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-card border border-line/70 bg-card">
      <a href={brand.url} target="_blank" rel="noopener" aria-label={`${brand.name}, ${brand.kind} (opens ${brand.host})`} className="block">
        {banner}
      </a>
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-6">
        <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">{brand.kind}</p>
        <h3 className="text-h3">{brand.tagline}</h3>
        <p className="text-muted-ink">{brand.brief}</p>
        <ul className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
          {brand.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span aria-hidden className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-brand-700" />
              {p}
            </li>
          ))}
        </ul>
        <a
          href={brand.url}
          target="_blank"
          rel="noopener"
          className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-900 px-4 py-2 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-800"
        >
          Visit {brand.host}
          <span aria-hidden>↗</span>
        </a>
      </div>
    </article>
  );
}

/** EazyTime has no photo banner of its own: its logo (white wordmark) and the app's history screen on its navy. */
function EazyTimeBanner() {
  return (
    <div className="relative aspect-2/1 overflow-hidden bg-[#0f172a]">
      <div aria-hidden className="absolute -top-1/3 -left-1/4 size-[80%] rounded-full bg-[#e8336d]/25 blur-3xl" />
      <div className="relative flex h-full flex-col justify-center gap-3 p-5 pr-[42%] sm:p-8 sm:pr-[42%]">
        <Image src="/images/sister-brands/eazytime-logo.svg" alt="EazyTime" width={180} height={36} unoptimized className="h-7 w-auto sm:h-9" />
        <p className="text-sm font-medium text-white/85 sm:text-base">Biometric and mobile attendance, payroll-ready.</p>
      </div>
      <div className="absolute top-[12%] right-[8%] w-[28%] overflow-hidden rounded-t-2xl border-4 border-b-0 border-white/90 shadow-2xl">
        <Image src="/images/sister-brands/eazytime-app.png" alt="The EazyTime attendance app on a phone" width={640} height={1336} sizes="(min-width: 1024px) 160px, 30vw" className="h-auto w-full" />
      </div>
    </div>
  );
}

/** biometricdevice: its own site photo with its logo (icon + wordmark, as the site draws it) laid over a dark fade. */
function BiometricBanner() {
  return (
    <div className="relative aspect-2/1 overflow-hidden bg-[#0b1114]">
      <Image
        src="/images/sister-brands/biometricdevice-banner.png"
        alt="A site worker clocking in on a fingerprint attendance terminal at a UAE construction site"
        fill
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="object-cover object-right"
      />
      <div aria-hidden className="absolute inset-0 bg-linear-to-r from-[#0b1114] via-[#0b1114]/75 to-transparent" />
      <div className="relative flex h-full flex-col justify-center gap-3 p-5 sm:p-8">
        <div className="flex items-center gap-2.5">
          <Image src="/images/sister-brands/biometricdevice-icon.svg" alt="Biometric Device logo" width={40} height={40} unoptimized className="size-8 sm:size-10" />
          <div className="leading-none text-white">
            <p className="text-xl tracking-tight sm:text-2xl">
              biometric<span className="font-bold">device</span>
            </p>
            <p className="mt-1 text-[0.625rem] tracking-[0.3em] text-[#67e8f9] uppercase">Time &amp; Attendance</p>
          </div>
        </div>
        <p className="max-w-[55%] text-sm font-medium text-white/85 sm:text-base">Supply, install and support in all 7 emirates.</p>
      </div>
    </div>
  );
}
