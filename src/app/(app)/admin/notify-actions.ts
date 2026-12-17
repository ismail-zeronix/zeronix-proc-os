"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { RULES } from "@/lib/notifications/rules";
import { runScan } from "@/lib/notifications/scan";
import { setSetting } from "@/lib/settings";
import { parseInput } from "@/lib/user-error";

const amount = z.number().min(0).max(1000);
const configSchema = z.object({ enabled: z.boolean(), limit: amount, warn: amount, escalate: amount });

/** Saves every rule's on/off and limits. Unknown rules are dropped. */
export async function saveNotifyRules(input: Record<string, z.input<typeof configSchema>>) {
  await requireAdmin();
  const clean: Record<string, z.output<typeof configSchema>> = {};
  for (const r of RULES) if (input[r.key]) clean[r.key] = configSchema.parse(input[r.key]);
  await setSetting("notify_rules", JSON.stringify(clean));
  revalidatePath("/admin/settings");
}

/** Whether everyone with open alerts gets the morning email. */
export async function setDigestEmail(on: boolean) {
  await requireAdmin();
  await setSetting("notify_digest_email", parseInput(z.boolean(), on) ? "on" : "off");
  revalidatePath("/admin/settings");
}

/** Runs the rule check now instead of waiting for the next 5-minute round. */
export async function runNotifyCheck() {
  await requireAdmin();
  return runScan();
}
