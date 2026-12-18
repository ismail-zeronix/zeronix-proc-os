import { requirePage } from "@/lib/access/guard";
import { PipelineView } from "../deals/pipeline-view";

export const metadata = { title: "Leads" };

/** New and contacted leads, not qualified yet. Qualify moves one to Deals. */
export default async function LeadsPage({ searchParams }: PageProps<"/crm/leads">) {
  await requirePage("leads.see");
  return <PipelineView mode="leads" searchParams={await searchParams} />;
}
