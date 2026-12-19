"use server";

import { assertAccess } from "@/lib/access/guard";
import { finishSetup, keepDraft, putOff, type SetupResult } from "@/lib/onboarding/setup";
import { UserError } from "@/lib/user-error";

/** The owner and admins set the company up; everyone else waits. */
async function assertOwner() {
  const access = await assertAccess("settings.edit");
  if (!access.admin) throw new UserError("The owner or an admin sets the company up.");
  return access;
}

/** Keeps the answers so far. */
export async function saveSetup(draft: unknown): Promise<void> {
  await keepDraft(await assertOwner(), draft);
}

/** Opens the app without finishing; the answers are kept. */
export async function setupLater(draft: unknown): Promise<void> {
  await putOff(await assertOwner(), draft);
}

/** Saves everything together. Problems come back as words, since a built app hides what an error says. */
export async function completeSetup(draft: unknown): Promise<{ ok: true; result: SetupResult } | { ok: false; error: string }> {
  try {
    return { ok: true, result: await finishSetup(await assertOwner(), draft) };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    throw e;
  }
}
