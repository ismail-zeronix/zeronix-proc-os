import { BarChart3, Layers, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ArcRings, BrandMark, DotPattern } from "@/components/brand/graphics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRODUCT } from "@/lib/product";
import { DsNav } from "../../ds-nav";

const POINTS = [
  { icon: Layers, text: "CRM, sales, accounts, projects and inventory share one set of records" },
  { icon: BarChart3, text: "UAE VAT, a real ledger and reports built from your documents" },
  { icon: ShieldCheck, text: "Your company's data is kept apart, backed up and exportable" },
];

/** The sign-in page as it would look: brand panel on wide screens, the form on its own on phones. Not a working form. */
export default function LoginPreview() {
  return (
    <div className="flex min-h-svh flex-col">
      <DsNav current="/design-system/previews/login" />
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <aside className="relative hidden overflow-hidden bg-sidebar text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
          <DotPattern className="pointer-events-none absolute inset-0 text-white/15" gap={22} />
          <ArcRings className="pointer-events-none absolute -right-40 -bottom-40 w-[36rem] text-sidebar-foreground" accent="#49CA96" />
          <div className="relative flex items-center gap-2.5">
            <BrandMark className="size-8 text-white" accent="#49CA96" />
            <span className="text-lg font-semibold">{PRODUCT.name}</span>
          </div>
          <div className="relative max-w-md">
            <h1 className="brand-heading text-4xl leading-tight font-semibold text-white!">Run the whole business from one place.</h1>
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
          <p className="relative text-xs text-sidebar-foreground">© 2026 {PRODUCT.name} · Terms · Privacy</p>
        </aside>

        <main className="flex items-center justify-center p-6">
          <div className="grid w-full max-w-sm gap-6">
            <div className="grid gap-1">
              <BrandMark className="mb-3 size-9 text-primary lg:hidden" />
              <h2 className="brand-heading text-2xl font-semibold">Sign in</h2>
              <p className="text-sm text-muted-foreground">to your company&apos;s workspace</p>
            </div>
            <form className="grid gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="lp-email">Work email</Label>
                <Input id="lp-email" type="email" placeholder="you@company.ae" className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="lp-pw">Password</Label>
                  <Link href="#" className="text-xs text-primary hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <Input id="lp-pw" type="password" className="h-9" />
              </div>
              <Button type="button" size="lg" className="w-full">
                Sign in
              </Button>
            </form>
            <p className="border-t pt-4 text-center text-sm text-muted-foreground">
              New here?{" "}
              <Link href="#" className="font-medium text-primary hover:underline">
                Request a free trial
              </Link>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
