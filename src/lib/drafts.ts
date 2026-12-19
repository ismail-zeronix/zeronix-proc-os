import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DraftKind } from "@/lib/draft-kinds";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

const D = schema.docDrafts;

/** A person's own drafts of one kind, newest first. Nobody else sees them: nothing is in the books yet. */
export async function listDrafts(userId: number, kind: DraftKind) {
  return db.select({ id: D.id, label: D.label, total: D.total, updatedAt: D.updatedAt }).from(D).where(and(eq(D.userId, userId), eq(D.kind, kind))).orderBy(desc(D.updatedAt)).limit(50);
}
export type DraftRow = Awaited<ReturnType<typeof listDrafts>>[number];

/** The draft to carry on with, or null when it is gone, somebody else's, or from an older version of the form. */
export async function openDraft<T>(userId: number, kind: DraftKind, id: number, shape: number): Promise<{ id: number; data: T } | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const [d] = await db.select({ id: D.id, data: D.data }).from(D).where(and(eq(D.id, id), eq(D.userId, userId), eq(D.kind, kind)));
  const box = d?.data as { shape?: number; values?: T } | undefined;
  return box?.shape === shape && box.values ? { id: d.id, data: box.values } : null;
}

/** The draft becomes the document: gone in the same transaction, so the same draft can never be issued twice. */
export async function spendDraft(tx: Tx, userId: number, kind: DraftKind, id: number | null | undefined): Promise<void> {
  if (!id) return;
  const gone = await tx.delete(D).where(and(eq(D.id, id), eq(D.userId, userId), eq(D.kind, kind))).returning({ id: D.id });
  if (!gone.length) throw new UserError("This draft was already used or deleted, maybe in another tab. Check the list before you enter it again.");
}
