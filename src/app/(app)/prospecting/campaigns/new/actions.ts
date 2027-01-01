"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertOutreachFull } from "@/lib/prospecting/access";
import { dubaiToday } from "@/lib/dates";
import { pickedIds, recipientsFor, sendingCapacity } from "@/lib/prospecting/campaign-builder";
import { enroll } from "@/lib/prospecting/outreach";
import { addWorkingDays } from "@/lib/prospecting/outreach-rules";
import { saveSequence } from "../../outreach-actions";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { parseInput } from "@/lib/user-error";

const pickSchema = z.object({
  industry: z.string().trim().min(1).max(80),
  take: z.number().int().min(0).max(500),
  onlyReady: z.boolean(),
  onlyPersonalized: z.boolean(),
});
export type PickInput = z.input<typeof pickSchema>;

/** The prospects a choice covers, with who each would be emailed at. */
export async function previewPick(input: PickInput): Promise<Result<{ count: number; rows: Awaited<ReturnType<typeof recipientsFor>> }>> {
  return attempt(async () => {
    await assertOutreachFull();
    const ids = await pickedIds(pickSchema.parse(input));
    return { count: ids.length, rows: await recipientsFor(ids.slice(0, 6)) };
  });
}

const stepSchema = z.object({ subject: z.string().trim().max(150).default(""), body: z.string().trim().min(10, "Write the email").max(3000), delayDays: z.number().int().min(0).max(30) });
const launchSchema = pickSchema
  .extend({
    name: z.string().trim().min(2, "Name the campaign").max(100),
    sequenceId: z.number().int().positive().nullable(),
    steps: z.array(stepSchema).min(1, "Add at least one email").max(6, "At most 6 emails in a sequence").nullable(),
    mailboxIds: z.array(z.number().int().positive()).max(20).default([]),
    /** "now" or "tomorrow" (the next working day). */
    start: z.string().regex(/^(now|tomorrow)$/, "Pick when to start"),
    review: z.boolean(),
  })
  .refine((d) => !!d.sequenceId || !!d.steps, { message: "Pick an existing sequence or build one" });
export type LaunchInput = z.input<typeof launchSchema>;

/**
 * Creates the campaign by hand: an existing sequence, or one built here and then saved like any other; the campaign
 * itself; and every picked prospect, enrolled with their first email already rendered (see enroll()). No AI is involved.
 */
export async function launchCampaign(input: LaunchInput): Promise<Result<{ campaignId: number; added: number; skipped: { name: string; reason: string }[] }>> {
  return attempt(async () => {
    const me = await assertOutreachFull();
    const d = parseInput(launchSchema, input);
    const ids = await pickedIds(d);
    if (!ids.length) throw new Problem("No prospect matches this choice any more.");

    let sequenceId = d.sequenceId;
    let createdSequence = false;
    if (!sequenceId) {
      const res = await saveSequence(null, { name: `${d.name} (sequence)`, segmentKey: "", steps: d.steps! });
      if (res.error || !res.value) throw new Problem(res.error ?? "The sequence could not be saved.");
      sequenceId = res.value;
      createdSequence = true;
    }

    const cap = await sendingCapacity();
    const today = dubaiToday();
    const day = d.start === "tomorrow" ? addWorkingDays(today, 1) : today;
    const startAt = d.start === "tomorrow" ? new Date(`${day}T${cap.windowStart}:00+04:00`) : null;

    // From here, any failure (including one enroll() throws, not just "nobody added") must leave no empty
    // campaign or freshly-created sequence behind.
    let campaignId: number | null = null;
    try {
      const [c] = await db.insert(schema.outreachCampaigns).values({ name: d.name, sequenceId, ownerId: me.id, mailboxIds: d.mailboxIds, review: d.review, startAt, status: "active" }).returning({ id: schema.outreachCampaigns.id });
      campaignId = c.id;
      const res = await enroll(c.id, ids, me.id);
      if (!res.added) throw new Problem(`None of them could be added: ${[...new Set(res.skipped.map((s) => s.reason))].slice(0, 3).join("; ")}.`);
      revalidatePath("/prospecting", "layout");
      return { campaignId: c.id, added: res.added, skipped: res.skipped };
    } catch (err) {
      if (campaignId) await db.delete(schema.outreachCampaigns).where(eq(schema.outreachCampaigns.id, campaignId));
      if (createdSequence) await db.delete(schema.outreachSequences).where(eq(schema.outreachSequences.id, sequenceId));
      throw err;
    }
  });
}
