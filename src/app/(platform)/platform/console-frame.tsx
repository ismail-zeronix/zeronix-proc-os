"use client";

import { Building2, Globe, History, LogOut, Package, TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import { AppFrame } from "@/components/app/app-frame";
import { Button } from "@/components/ui/button";
import type { MenuEntry } from "@/modules/menu";

const ENTRIES: MenuEntry[] = [
  { key: "companies", label: "Companies", icon: Building2, href: "/platform", exact: true },
  { key: "packages", label: "Packages", icon: Package, href: "/platform/packages" },
  { key: "countries", label: "Countries", icon: Globe, href: "/platform/countries" },
  { key: "errors", label: "Errors", icon: TriangleAlert, href: "/platform/errors" },
  { key: "history", label: "History", icon: History, href: "/platform/history" },
];

/** The platform console in the same frame as the companies' own screens, with its own menu. */
export function ConsoleFrame({ product, admin, children }: { product: string; admin: string; children: React.ReactNode }) {
  const path = usePathname();
  // a company's own pages belong to Companies
  const current = path.startsWith("/platform/tenants") || path.startsWith("/platform/new") ? "/platform" : path;
  return (
    <AppFrame
      product={product}
      company="Platform console"
      entries={ENTRIES}
      current={current}
      newActions={[
        { label: "Company", href: "/platform/new", icon: Building2 },
        { label: "Package", href: "/platform/packages?new=1", icon: Package },
      ]}
      tabs={[
        { label: "Companies", href: "/platform", icon: Building2 },
        { label: "Packages", href: "/platform/packages", icon: Package },
      ]}
      right={
        <>
          <span className="max-w-40 truncate px-2 text-sm text-muted-foreground max-sm:hidden">{admin}</span>
          <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" nativeButton={false} render={<a href="/platform/signout" />}>
            <LogOut />
          </Button>
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
