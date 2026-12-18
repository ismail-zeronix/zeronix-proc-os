import { requirePage } from "@/lib/access/guard";
import { PipelineView } from "./pipeline-view";

export const metadata = { title: "Deals" };

/** Qualified leads up to Won / Lost. */
export default async function DealsPage({ searchParams }: PageProps<"/crm/deals">) {
  await requirePage("leads.see");
  return <PipelineView mode="deals" searchParams={await searchParams} />;
}
