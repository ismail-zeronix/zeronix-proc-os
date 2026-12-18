import { PageTabs } from "@/components/frame/page-tabs";
import { requirePage } from "@/lib/access/guard";

/** Leads and deals: the overview, the leads, the deals, and the companies and people behind them. */
export default async function CrmLayout({ children }: LayoutProps<"/crm">) {
  await requirePage("leads.see");
  return (
    <>
      <PageTabs
        label="Leads and deals"
        tabs={[
          { href: "/crm", label: "Overview", exact: true },
          { href: "/crm/leads", label: "Leads", also: ["/crm/new"] },
          { href: "/crm/deals", label: "Deals" },
          { href: "/crm/companies", label: "Companies" },
          { href: "/crm/contacts", label: "People" },
        ]}
      />
      {children}
    </>
  );
}
