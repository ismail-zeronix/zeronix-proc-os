import { BarChart3, Layers, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArcRings, BrandMark, DotPattern } from "@/components/brand/graphics";
import { saasLook } from "@/lib/edition";
import { PRODUCT } from "@/lib/product";

const POINTS = [
  { icon: Layers, text: "CRM, sales, accounts, projects and inventory share one set of records" },
  { icon: BarChart3, text: "UAE VAT, a real ledger and reports built from your documents" },
  { icon: ShieldCheck, text: "Your company's data is kept apart, backed up and exportable" },
];

/**
 * The frame of the signed-out pages (sign in, trial request, invitation, password reset). The SaaS look: the indigo
 * brand panel with its arcs beside the form on wide screens, the form alone with the mark on phones. Zeronix's install:
 * the form centred on a light page, as before.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  if (!saasLook()) return <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">{children}</main>;
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-sidebar text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <DotPattern className="pointer-events-none absolute inset-0 text-white/15" gap={22} />
        <ArcRings className="pointer-events-none absolute -right-40 -bottom-40 w-[36rem] text-sidebar-foreground" accent="#49CA96" />
        <Link href="/login" className="relative flex w-fit items-center gap-2.5 rounded-md">
          <BrandMark className="size-8 text-white" accent="#49CA96" />
          <span className="text-lg font-semibold">{PRODUCT.name}</span>
        </Link>
        <div className="relative max-w-md">
          <p className="brand-heading text-4xl leading-tight font-semibold text-white!">Run the whole business from one place.</p>
          <ul className="mt-6 grid gap-3">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-sm text-white/85">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-sidebar-indicator">
                  <p.icon className="size-4" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex gap-3 text-xs text-sidebar-foreground">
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
        <Link href="/login" className="flex items-center gap-2 lg:hidden">
          <BrandMark className="size-8 text-primary" />
          <span className="text-base font-semibold text-heading">{PRODUCT.name}</span>
        </Link>
        {children}
      </main>
    </div>
  );
}
