import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@/db";
import { notifyDecided } from "@/lib/doc-edit";
import { isVoidRequest, type DocType } from "@/lib/doc-edit-rules";
import type { Tx } from "@/lib/tx";

/**
 * Cancelling or voiding a saved document is for admins, like editing it: anyone else in Accounts asks through a change
 * request (AskVoidButton). Voiding answers what was waiting on the document: the requests to void it are carried out,
 * a request to change something else on it no longer applies.
 */
export async function closeRequestsOnVoid(tx: Tx, types: readonly DocType[], docId: number, userId: number) {
  const c = schema.changeRequests;
  const open = await tx.select().from(c).where(and(inArray(c.docType, [...types]), eq(c.docId, docId), eq(c.status, "pending"))).for("update");
  const closed: Parameters<typeof notifyDecided>[0][] = [];
  for (const r of open) {
    const approved = isVoidRequest(r.note);
    const why = approved ? "" : "The document was voided.";
    await tx.update(c).set({ status: approved ? "approved" : "rejected", decidedBy: userId, decidedAt: new Date(), decisionNote: why }).where(eq(c.id, r.id));
    closed.push({ requestId: r.id, requestedBy: r.requestedBy, docType: r.docType as DocType, docId, docNumber: r.docNumber, approved, why, actorId: userId });
  }
  return closed;
}

/** Tells the people who asked, once the transaction is saved. */
export async function notifyClosed(closed: Awaited<ReturnType<typeof closeRequestsOnVoid>>) {
  for (const c of closed) await notifyDecided(c);
}
