import { requirePage } from "@/lib/access/guard";

/** CRM: the overview, the leads, the deals, and the companies and people behind them (tabs: modules/nav.ts). */
export default async function CrmLayout({ children }: LayoutProps<"/crm">) {
  await requirePage("leads.see");
  return children;
}
