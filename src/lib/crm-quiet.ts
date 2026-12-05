import "server-only";
import { ruleConfigs } from "@/lib/notifications/rules";
import { getSetting } from "@/lib/settings";

/**
 * After how many days without anything logged a deal counts as quiet: the "Deal gone quiet" alert's limit (Admin ›
 * Settings › Notifications), so the red chip and the alert agree. 5 when the alert is off.
 */
export async function quietDays(): Promise<number> {
  const rule = ruleConfigs(await getSetting("notify_rules")).deal_quiet;
  return rule.enabled && rule.limit > 0 ? rule.limit : 5;
}
