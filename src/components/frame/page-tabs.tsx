"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The pages of one app that has several (Leads and deals, Projects), as a line of tabs on top. */
export function PageTabs({ label, tabs }: { label: string; tabs: { href: string; label: string; exact?: boolean; also?: string[] }[] }) {
  const path = usePathname();
  const under = (h: string) => path === h || path.startsWith(`${h}/`);
  return (
    <nav aria-label={label} className="-mt-1 mb-3 flex gap-4 overflow-x-auto border-b text-sm">
      {tabs.map((t) => {
        const on = t.exact ? path === t.href : under(t.href) || !!t.also?.some(under);
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 px-0.5 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "border-primary font-medium text-heading" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
