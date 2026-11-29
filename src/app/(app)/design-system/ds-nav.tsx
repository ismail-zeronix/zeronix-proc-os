import Link from "next/link";
import { BrandMark } from "@/components/brand/graphics";

const LINKS = [
  { href: "/design-system", label: "Foundations and components" },
  { href: "/design-system/previews/dashboard", label: "Dashboard" },
  { href: "/design-system/previews/login", label: "Login" },
  { href: "/design-system/previews/crm", label: "CRM" },
  { href: "/design-system/previews/accounts", label: "Accounts" },
  { href: "/design-system/previews/table", label: "Data table" },
];

/** The design system's own row of links, under the header. */
export function DsNav({ current }: { current: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b bg-card px-3 py-2 md:px-4">
      <span className="mr-2 flex items-center gap-2 text-sm font-semibold text-heading">
        <BrandMark className="size-5 text-primary" /> Design system
      </span>
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.href === current ? "page" : undefined}
          className={`rounded-md px-2 py-1 text-xs font-medium ${l.href === current ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
        >
          {l.label}
        </Link>
      ))}
      <span className="ml-auto text-xs text-muted-foreground">Sample data · SaaS theme preview</span>
    </div>
  );
}
