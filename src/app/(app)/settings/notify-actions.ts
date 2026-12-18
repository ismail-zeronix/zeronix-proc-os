"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { ruleConfigs, RULES } from "@/lib/notifications/rules";
import { currentOrgId, withOrg } from "@/lib/org";
import { getSetting, setSettings } from "@/lib/settings";
import { parseInput } from "@/lib/user-error";

const amount = z.number().min(0).max(1000);
const configSchema = z.object({ enabled: z.boolean(), limit: amount, warn: amount, escalate: amount });

/** Saves the alerts on the screen: on or off and after how long. Unknown ones are dropped, ones not sent stay as they are. */
export async function saveNotifyRules(input: Record<string, z.input<typeof configSchema>>) {
  const me = await assertCan("settings.edit");
  const before = ruleConfigs(await getSetting("notify_rules"));
  const next = { ...before };
  for (const r of RULES) if (input[r.key]) next[r.key] = parseInput(configSchema, input[r.key]);
  const changed = RULES.filter((r) => JSON.stringify(before[r.key]) !== JSON.stringify(next[r.key]));
  if (!changed.length) return;
  await withOrg(await currentOrgId(), async (tx) => {
    await setSettings({ notify_rules: JSON.stringify(next) }, me.id, tx);
    await audit(tx, { userId: me.id, action: "settings.alerts", entity: "settings", summary: `Alerts: ${changed.map((r) => r.label).join(", ")}`, before: Object.fromEntries(changed.map((r) => [r.key, before[r.key]])), after: Object.fromEntries(changed.map((r) => [r.key, next[r.key]])) });
  });
  revalidatePath("/settings", "layout");
}
