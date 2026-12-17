import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@/db";
import { adminIds, notifyDecided } from "@/lib/doc-edit";
import { DOC_LABEL, docHref, isVoidRequest, type DocType } from "@/lib/doc-edit-rules";
import { notify } from "@/lib/notifications";
import { money } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";

/**
 * Anyone with Accounts cancels or voids a saved document, with a reason. It answers the change requests still waiting on
 * the document: one to void it is carried out, one to change something else on it no longer applies.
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

/** A salesperson cancelled or voided something: the admins are told, with the reason. Nobody has to approve it. */
export async function notifyVoided(p: { docType: DocType; docId: number; number: string; amount: number; why: string; me: { id: number; name: string; role: string } }) {
  if (p.me.role === "admin") return;
  await notify({
    userIds: await adminIds(),
    kind: "system",
    rule: "doc_voided",
    priority: "normal",
    title: `${p.me.name} ${p.docType === "invoice" ? "cancelled" : "voided"} ${DOC_LABEL[p.docType].toLowerCase()} ${p.number} (${money(p.amount)})`,
    body: p.why,
    link: docHref(p.docType, p.docId),
    record: { type: p.docType, id: p.docId },
    actorId: p.me.id,
    key: `doc_voided:${p.docType}:${p.docId}`,
  });
}
