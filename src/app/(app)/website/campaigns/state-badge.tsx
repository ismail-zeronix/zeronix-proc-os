import { Badge } from "@/components/ui/badge";

/** Where a campaign stands: draft, upcoming, live, ended or archived (campaign-core.ts campaignState). */
export function CampaignStateBadge({ state }: { state: string }) {
  if (state === "live") return <Badge className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">Live</Badge>;
  if (state === "upcoming") return <Badge className="bg-sky-600/10 text-sky-700 dark:text-sky-400">Upcoming</Badge>;
  if (state === "ended") return <Badge variant="outline">Ended</Badge>;
  if (state === "archived") return <Badge variant="outline">Archived</Badge>;
  return <Badge variant="secondary">Draft</Badge>;
}

/** "24 Dec 2026, 18:00" in Dubai time, or a dash. */
export function dubaiWhen(iso: string | null): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
