"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { DRAFT_KINDS, DRAFT_SHAPE, type DraftKind } from "@/lib/draft-kinds";
import { parseInput, UserError } from "@/lib/user-error";

const D = schema.docDrafts;
const kinds = z.enum(Object.keys(DRAFT_KINDS) as [DraftKind, ...DraftKind[]]);

const draftSchema = z.object({
  id: z.number().int().positive().nullable(),
  kind: kinds,
  label: z.string().trim().max(200),
  total: z.number().min(0).max(1e12).catch(0),
  values: z.record(z.string(), z.unknown()),
});

/**
 * Keeps what is typed in a new document so far. Only its own writer sees it, and it has no number and is in no book
 * until it is issued. A draft that is gone (issued or deleted in another tab) is not made again.
 */
export async function saveDraft(input: z.input<typeof draftSchema>): Promise<{ id: number } | null> {
  const d = parseInput(draftSchema, input);
  const me = await assertCan(DRAFT_KINDS[d.kind].right);
  const data = { shape: DRAFT_SHAPE[d.kind], values: d.values };
  if (JSON.stringify(data).length > 400_000) throw new UserError("This is too long to keep as a draft.");
  const set = { label: d.label, total: d.total, data, updatedAt: new Date() };
  const [row] = d.id
    ? await db.update(D).set(set).where(and(eq(D.id, d.id), eq(D.userId, me.id), eq(D.kind, d.kind))).returning({ id: D.id })
    : await db.insert(D).values({ ...set, kind: d.kind, userId: me.id }).returning({ id: D.id });
  return row ?? null;
}

/** Deletes one of this person's drafts and gives back what it held, so "Undo" can keep it again (saveDraft). */
export async function deleteDraft(kind: DraftKind, id: number): Promise<{ label: string; total: number; values: Record<string, unknown> } | null> {
  const k = parseInput(kinds, kind);
  const me = await assertCan(DRAFT_KINDS[k].right);
  const [gone] = await db
    .delete(D)
    .where(and(eq(D.id, parseInput(z.number().int().positive(), id)), eq(D.userId, me.id), eq(D.kind, k)))
    .returning({ label: D.label, total: D.total, data: D.data });
  revalidatePath("/", "layout");
  if (!gone) return null;
  const values = (gone.data as { values?: Record<string, unknown> } | null)?.values ?? {};
  return { label: gone.label, total: Number(gone.total), values };
}
