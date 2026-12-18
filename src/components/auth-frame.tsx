import { BarChart3, Layers, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo, ZiPattern } from "@/components/brand/graphics";
import { PRODUCT } from "@/lib/product";

const POINTS = [
  { icon: Layers, text: "CRM, sales, accounts, projects and inventory share one set of records" },
  { icon: BarChart3, text: "VAT for the UAE and Oman, a real ledger and reports built from your documents" }, // country-ok
  { icon: ShieldCheck, text: "Your company's data is kept apart, backed up and exportable" },
];

/**
 * The frame of the signed-out pages (sign in, trial request, invitation, password reset). The cobalt brand panel with
 * the "zi" pattern and the white logo beside the form on wide screens, the form under the full logo on phones.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-primary-solid text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <ZiPattern className="pointer-events-none absolute inset-0 text-white/10" />
        <Link href="/login" className="relative w-fit rounded-md" aria-label={PRODUCT.name}>
          <BrandLogo tone="current" className="h-9 w-auto text-white" />
        </Link>
        <div className="relative max-w-md">
          <p className="brand-heading text-4xl leading-tight font-semibold text-white!">Run the whole business from one place.</p>
          <ul className="mt-6 grid gap-3">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-sm text-white/85">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                  <p.icon className="size-4" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex gap-3 text-xs text-white/75">
          <span>
            © {new Date().getFullYear()} {PRODUCT.name}
          </span>
          <Link href="/legal/terms" className="hover:text-white hover:underline">
            Terms
          </Link>
          <Link href="/legal/privacy" className="hover:text-white hover:underline">
            Privacy
          </Link>
        </p>
      </aside>
      <main className="flex flex-col items-center justify-center gap-6 p-4 sm:p-6">
        <Link href="/login" className="lg:hidden" aria-label={PRODUCT.name}>
          <BrandLogo className="h-8 w-auto" />
        </Link>
        {children}
      </main>
    </div>
  );
}
