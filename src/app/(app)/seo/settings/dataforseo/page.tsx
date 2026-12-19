import { requireSettings } from "@/lib/settings/access";
import { getDfs } from "@/lib/website/dataforseo";
import { DFS_DEFAULTS, monthOf, spentIn } from "@/lib/website/dataforseo-core";
import { DAILY_DEFAULT, spendByKind, spendNow } from "@/lib/website/dfs-guard";
import { listProjects } from "@/lib/website/seo-projects";
import { dubaiDay } from "@/lib/website/traffic";
import { SettingsCard, StatusPill } from "../../../website/settings/card";
import { DataForSeoForm } from "../dataforseo-form";

export const metadata = { title: "DataForSEO · SEO settings" };

/** DataForSEO: the login, and the one monthly budget and daily limit every project spends from. */
export default async function DataForSeoSettingsPage() {
  await requireSettings("seo-dataforseo");
  const [dfs, projects, now, byKind] = await Promise.all([getDfs(), listProjects(), spendNow(), spendByKind()]);
  const month = monthOf(dubaiDay());
  const connected = Boolean(dfs?.login && dfs.password);
  const budgetUsd = dfs?.budgetUsd ?? DFS_DEFAULTS.budgetUsd;
  const spentUsd = dfs ? spentIn(dfs, month) : 0;
  return (
    <SettingsCard
      section="seo-dataforseo"
      // the form says when it is not connected; once it is, the month's spend sits beside the title
      status={connected ? <StatusPill tone={dfs?.lastError ? "warn" : "ok"}>{`Today $${now.todayUsd.toFixed(2)} of $${now.dailyUsd} · month $${spentUsd.toFixed(2)} of $${budgetUsd}`}</StatusPill> : undefined}
    >
      <DataForSeoForm
        dfs={{ login: dfs?.login ?? "", connected, budgetUsd, dailyUsd: dfs?.dailyUsd ?? DAILY_DEFAULT, byKind: byKind.filter((k) => k.kind !== "free"), lastError: dfs?.lastError ?? "", byProject: projects.map((p) => ({ domain: p.domain, usd: p.spendMonth === month ? p.spendUsd : 0 })) }}
      />
    </SettingsCard>
  );
}
