import { requireSettings } from "@/lib/settings/access";
import { getDfs } from "@/lib/website/dataforseo";
import { DFS_DEFAULTS, monthOf, spentIn } from "@/lib/website/dataforseo-core";
import { dubaiDay } from "@/lib/website/traffic";
import { SettingsCard, StatusPill } from "../card";
import { DataForSeoForm } from "../dataforseo-form";

export const metadata = { title: "DataForSEO · Website settings" };

/** DataForSEO: the login, the monthly budget and the competitors tracked in Website › SEO. */
export default async function DataForSeoSettingsPage() {
  await requireSettings("website-dataforseo");
  const dfs = await getDfs();
  const connected = Boolean(dfs?.login && dfs.password);
  const budgetUsd = dfs?.budgetUsd ?? DFS_DEFAULTS.budgetUsd;
  const spentUsd = dfs ? spentIn(dfs, monthOf(dubaiDay())) : 0;
  return (
    <SettingsCard
      section="website-dataforseo"
      // the form says when it is not connected; once it is, the month's spend sits beside the title
      status={connected ? <StatusPill tone={dfs?.lastError ? "warn" : "ok"}>{`$${spentUsd.toFixed(2)} of $${budgetUsd} spent this month`}</StatusPill> : undefined}
    >
      <DataForSeoForm canEdit dfs={{ login: dfs?.login ?? "", connected, budgetUsd, spentUsd, competitors: dfs?.competitors ?? DFS_DEFAULTS.competitors, lastError: dfs?.lastError ?? "" }} />
    </SettingsCard>
  );
}
