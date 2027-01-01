"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertOutreachFull } from "@/lib/prospecting/access";
import { dubaiToday } from "@/lib/dates";
import { pickedIds, recipientsFor, sendingCapacity } from "@/lib/prospecting/campaign-builder";
import { enroll, prospectIdsForCustomers } from "@/lib/prospecting/outreach";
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

/** Who to email: cold prospects picked by industry, or a hand-picked list of existing customers. */
const audienceSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("prospects"), ...pickSchema.shape }),
  z.object({ source: z.literal("customers"), customerIds: z.array(z.number().int().positive()).min(1, "Choose at least one customer").max(500) }),
]);
export type AudienceInput = z.input<typeof audienceSchema>;

const launchSchema = z
  .object({
    name: z.string().trim().min(2, "Name the campaign").max(100),
    audience: audienceSchema,
    sequenceId: z.number().int().positive().nullable(),
    steps: z.array(stepSchema).min(1, "Add at least one email").max(6, "At most 6 emails in a sequence").nullable(),
    mailboxIds: z.array(z.number().int().positive()).max(20).default([]),
    /** "now", "tomorrow" (the next working day), or a Dubai-time "YYYY-MM-DDTHH:mm" to schedule for. */
    start: z.string().refine((s) => s === "now" || s === "tomorrow" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s), "Pick when to start"),
    review: z.boolean(),
  })
  .refine((d) => !!d.sequenceId || !!d.steps, { message: "Pick an existing sequence or build one" });
export type LaunchInput = z.input<typeof launchSchema>;

/**
 * Creates the campaign by hand: an existing sequence, or one built here and then saved like any other; the campaign
 * itself; and everyone picked — cold prospects, or chosen customers (given a matching prospect row so they can be
 * enrolled the same way, see prospectIdsForCustomers) — each enrolled with their first email already rendered (see
 * enroll()). No AI is involved.
 */
export async function launchCampaign(input: LaunchInput): Promise<Result<{ campaignId: number; added: number; skipped: { name: string; reason: string }[] }>> {
  return attempt(async () => {
    const me = await assertOutreachFull();
    const d = parseInput(launchSchema, input);
    const ids = d.audience.source === "customers" ? await prospectIdsForCustomers(d.audience.customerIds) : await pickedIds(d.audience);
    if (!ids.length) throw new Problem("No prospect matches this choice any more.");

    let sequenceId = d.sequenceId;
    let createdSequence = false;
    if (!sequenceId) {
      const res = await saveSequence(null, { name: `${d.name} (sequence)`, segmentKey: "", steps: d.steps! });
      if (res.error || !res.value) throw new Problem(res.error ?? "The sequence could not be saved.");
      sequenceId = res.value;
      createdSequence = true;
    }

    const today = dubaiToday();
    let startAt: Date | null = null;
    if (d.start === "tomorrow") {
      const cap = await sendingCapacity();
      startAt = new Date(`${addWorkingDays(today, 1)}T${cap.windowStart}:00+04:00`);
    } else if (d.start !== "now") {
      startAt = new Date(`${d.start}:00+04:00`);
      if (Number.isNaN(startAt.getTime())) throw new Problem("That date and time is not valid.");
      if (startAt <= new Date()) startAt = null; // a scheduled moment that has already passed just means "now"
    }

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
