"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertFinance, requireAdmin } from "@/lib/auth/session";
import { docNumberOf, notifyDecided, notifyRequested } from "@/lib/doc-edit";
import { DOC_TYPES, type DocType } from "@/lib/doc-edit-rules";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { parseInput, UserError } from "@/lib/user-error";

/**
 * Change requests: anyone in Accounts who may not edit a saved document asks an admin to change it, with a note. An
 * admin carries it out by editing the document (the update actions close it) or rejects it with a reason.
 */

const requestSchema = z.object({
  docType: z.enum(DOC_TYPES),
  docId: z.number().int().positive(),
  note: z.string().trim().min(5, "Say what should change").max(1000),
});

function refresh() {
  revalidatePath("/accounts", "layout");
}

export async function requestChange(input: z.input<typeof requestSchema>) {
  const me = await assertFinance();
  const d = parseInput(requestSchema, input);
  const orgId = await currentOrgId();
  const c = schema.changeRequests;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const docNumber = await docNumberOf(tx, d.docType, d.docId);
    const [open] = await tx.select({ id: c.id }).from(c).where(and(eq(c.docType, d.docType), eq(c.docId, d.docId), eq(c.status, "pending"), eq(c.requestedBy, me.id)));
    if (open) throw new UserError("You already asked for a change to this document. Withdraw that request first to send a new one.");
    const [row] = await tx.insert(c).values({ organizationId: orgId, docType: d.docType, docId: d.docId, docNumber, note: d.note, requestedBy: me.id }).returning({ id: c.id });
    await audit(tx, { userId: me.id, action: "change_request.create", entity: d.docType, entityId: d.docId, summary: `Change to ${docNumber} asked: ${d.note}`, after: { requestId: row.id, note: d.note } });
    return { id: row.id, docNumber };
  });
  await notifyRequested({ requestId: r.id, docType: d.docType, docId: d.docId, docNumber: r.docNumber, note: d.note, byName: me.name, actorId: me.id });
  refresh();
  return { id: r.id };
}

/** The person who asked takes it back, while it is still pending. */
export async function withdrawChange(requestId: number) {
  const me = await assertFinance();
  const orgId = await currentOrgId();
  const c = schema.changeRequests;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [cr] = await tx.select().from(c).where(eq(c.id, requestId)).for("update");
    if (!cr) throw new UserError("That request no longer exists.");
    if (cr.requestedBy !== me.id) throw new UserError("Only the person who asked can withdraw it.");
    if (cr.status !== "pending") throw new UserError("It was already handled.");
    await tx.update(c).set({ status: "withdrawn", decidedBy: me.id, decidedAt: new Date() }).where(eq(c.id, cr.id));
    await audit(tx, { userId: me.id, action: "change_request.withdraw", entity: cr.docType, entityId: cr.docId, summary: `Change request for ${cr.docNumber} withdrawn` });
    return cr;
  });
  await notifyDecided({ requestId: r.id, requestedBy: null, docType: r.docType as DocType, docId: r.docId, docNumber: r.docNumber, approved: false, actorId: me.id });
  refresh();
}

/** An admin says no, with a reason the requester sees. */
export async function rejectChange(requestId: number, reason: string) {
  const me = await requireAdmin();
  const why = parseInput(z.string().trim().min(3, "Say why it is not changed").max(300), reason);
  const orgId = await currentOrgId();
  const c = schema.changeRequests;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [cr] = await tx.select().from(c).where(eq(c.id, requestId)).for("update");
    if (!cr) throw new UserError("That request no longer exists.");
    if (cr.status !== "pending") throw new UserError("It was already handled.");
    await tx.update(c).set({ status: "rejected", decidedBy: me.id, decidedAt: new Date(), decisionNote: why }).where(eq(c.id, cr.id));
    await audit(tx, { userId: me.id, action: "change_request.reject", entity: cr.docType, entityId: cr.docId, summary: `Change to ${cr.docNumber} rejected: ${why}`, after: { requestId: cr.id, reason: why } });
    return cr;
  });
  await notifyDecided({ requestId: r.id, requestedBy: r.requestedBy, docType: r.docType as DocType, docId: r.docId, docNumber: r.docNumber, approved: false, why, actorId: me.id });
  refresh();
}
