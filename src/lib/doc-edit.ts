import "server-only";
import { and, asc, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { diffSnapshots, DOC_LABEL, docHref, FIELD_LABELS, type DocType, type Snapshot } from "@/lib/doc-edit-rules";
import { assertInLedgerPeriod } from "@/lib/ledger/documents";
import { notify, resolveFor } from "@/lib/notifications";
import { addDays, longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * The server side of editing saved Accounts documents (rules in lib/doc-edit-rules.ts). An edit keeps the document's id
 * and number: the update actions change its rows, reverse what it posted with ":edit" and post it again, then call
 * recordRevision in the same transaction.
 */

/**
 * The days a document had and will have must both be open: not on or before the lock date (a filed VAT return moves
 * it there), and inside the ledger period once the opening balances are posted.
 */
export async function assertEditableDates(tx: Tx, orgId: number, days: readonly string[]): Promise<void> {
  const [s] = await tx.select({ lockDate: schema.accountingSettings.lockDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  for (const d of new Set(days)) {
    if (s?.lockDate && d <= s.lockDate) {
      throw new UserError(`${longDay(d)} is in a closed period: the books are locked up to ${longDay(s.lockDate)} (a filed VAT return or a year end). Use a credit or debit note dated ${longDay(addDays(s.lockDate, 1))} or later, or an accountant must reopen the period first.`);
    }
    await assertInLedgerPeriod(tx, orgId, d);
  }
}

/** Stock items moved by the document: once they have, an edit could leave stock and its cost wrong, so it is refused. */
export async function assertNoStockMoves(tx: Tx, orgId: number, sourceType: string, sourceId: number, what: string): Promise<void> {
  const m = schema.stockMoves;
  const [row] = await tx.select({ n: count() }).from(m).where(and(eq(m.organizationId, orgId), eq(m.sourceType, sourceType), eq(m.sourceId, sourceId)));
  if (row.n > 0) throw new UserError(`${what} moved stock items, so it cannot be edited. Fix it with a credit or debit note instead.`);
}

export interface RevisionInput {
  orgId: number;
  userId: number;
  docType: DocType;
  docId: number;
  docNumber: string;
  reason: string;
  before: Snapshot;
  after: Snapshot;
  /** The change request this edit carries out, if any. */
  requestId?: number | null;
}

export interface RevisionDone {
  revisionId: number;
  revision: number;
  /** The person who asked, to tell once the transaction is saved (notifyDecided). */
  request: { id: number; requestedBy: number | null } | null;
}

/** Saves the edit's before and after, closes the change request it answers, and writes the audit line. */
export async function recordRevision(tx: Tx, r: RevisionInput): Promise<RevisionDone> {
  const v = schema.documentRevisions;
  const [last] = await tx.select({ revision: v.revision }).from(v).where(and(eq(v.organizationId, r.orgId), eq(v.docType, r.docType), eq(v.docId, r.docId))).orderBy(desc(v.revision)).limit(1);
  const revision = (last?.revision ?? 0) + 1;
  const [row] = await tx.insert(v).values({ organizationId: r.orgId, docType: r.docType, docId: r.docId, revision, reason: r.reason, before: r.before, after: r.after, editedBy: r.userId }).returning({ id: v.id });

  let request: RevisionDone["request"] = null;
  if (r.requestId) {
    const c = schema.changeRequests;
    const [cr] = await tx.select().from(c).where(eq(c.id, r.requestId)).for("update");
    if (!cr || cr.docType !== r.docType || cr.docId !== r.docId) throw new UserError("That change request is for another document.");
    if (cr.status !== "pending") throw new UserError("That change request was already handled.");
    await tx.update(c).set({ status: "approved", decidedBy: r.userId, decidedAt: new Date(), revisionId: row.id }).where(eq(c.id, cr.id));
    request = { id: cr.id, requestedBy: cr.requestedBy };
  }

  await audit(tx, {
    userId: r.userId,
    action: `${r.docType}.edit`,
    entity: r.docType,
    entityId: r.docId,
    summary: `${r.docNumber} edited (revision ${revision}): ${r.reason}`,
    before: r.before,
    after: r.after,
  });
  return { revisionId: row.id, revision, request };
}

/** A document's number (and that it exists), whatever its kind. */
export async function docNumberOf(tx: Tx, type: DocType, id: number): Promise<string> {
  const pick = async (t: typeof schema.invoices | typeof schema.payments | typeof schema.supplierPayments | typeof schema.creditNotes | typeof schema.debitNotes) => (await tx.select({ number: t.number }).from(t).where(eq(t.id, id)))[0]?.number;
  let n: string | undefined;
  switch (type) {
    case "invoice":
      n = await pick(schema.invoices);
      break;
    case "receipt":
      n = await pick(schema.payments);
      break;
    case "supplier_payment":
      n = await pick(schema.supplierPayments);
      break;
    case "credit_note":
      n = await pick(schema.creditNotes);
      break;
    case "debit_note":
      n = await pick(schema.debitNotes);
      break;
    case "bill":
    case "expense":
      n = (await tx.select({ number: schema.bills.number }).from(schema.bills).where(eq(schema.bills.id, id)))[0]?.number;
      break;
    case "journal":
      n = (await tx.select({ number: schema.journalEntries.number }).from(schema.journalEntries).where(and(eq(schema.journalEntries.id, id), eq(schema.journalEntries.sourceType, "manual"))))[0]?.number;
      break;
  }
  if (!n) throw new UserError("That document no longer exists.");
  return n;
}

/** Active admins: who approves change requests. */
export async function adminIds(): Promise<number[]> {
  const u = schema.users;
  return (await db.select({ id: u.id }).from(u).where(and(eq(u.role, "admin"), eq(u.isActive, true)))).map((x) => x.id);
}

const RULE = "change_request";

/** After a request is decided (carried out or rejected): the requester is told, the admins' notifications close. */
export async function notifyDecided(p: { requestId: number; requestedBy: number | null; docType: DocType; docId: number; docNumber: string; approved: boolean; why?: string; actorId: number }): Promise<void> {
  const admins = await adminIds();
  await resolveFor(admins, RULE, { type: "change_request", id: p.requestId });
  if (!p.requestedBy) return;
  await notify({
    userIds: [p.requestedBy],
    kind: "system",
    rule: RULE,
    priority: "normal",
    title: p.approved ? `${p.docNumber} was changed as you asked` : `Change to ${p.docNumber} not made`,
    body: p.approved ? undefined : p.why,
    link: docHref(p.docType, p.docId),
    record: { type: "change_request", id: p.requestId },
    actorId: p.actorId,
    key: `change_request:${p.requestId}:decided`,
  });
}

/** A new request: every admin is told, with the note. */
export async function notifyRequested(p: { requestId: number; docType: DocType; docId: number; docNumber: string; note: string; byName: string; actorId: number }): Promise<void> {
  await notify({
    userIds: await adminIds(),
    kind: "system",
    rule: RULE,
    priority: "high",
    title: `${p.byName} asks to change ${DOC_LABEL[p.docType].toLowerCase()} ${p.docNumber}`,
    body: p.note,
    link: "/accounts/change-requests",
    record: { type: "change_request", id: p.requestId },
    actorId: p.actorId,
    key: `change_request:${p.requestId}`,
  });
}

/** The pending requests of some documents (for the yellow strip on their pages). */
export async function pendingRequestsFor(docType: DocType, docIds: readonly number[]) {
  if (!docIds.length) return [];
  const c = schema.changeRequests;
  return db
    .select({ id: c.id, docId: c.docId, note: c.note, requestedAt: c.requestedAt, requestedBy: c.requestedBy, byName: schema.users.name })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.requestedBy))
    .where(and(eq(c.docType, docType), inArray(c.docId, [...docIds]), eq(c.status, "pending")))
    .orderBy(desc(c.requestedAt));
}

/** How many requests wait for an admin (the sidebar badge). */
export async function pendingChangeCount(): Promise<number> {
  const c = schema.changeRequests;
  const [r] = await db.select({ n: count() }).from(c).where(eq(c.status, "pending"));
  return r?.n ?? 0;
}

/** The Change requests page: pending ones oldest first, or the handled ones newest first. */
export async function listChangeRequests(state: "pending" | "done") {
  const c = schema.changeRequests;
  const asker = alias(schema.users, "asker");
  const decider = alias(schema.users, "decider");
  const rows = await db
    .select({ r: c, byName: asker.name, decidedByName: decider.name })
    .from(c)
    .leftJoin(asker, eq(asker.id, c.requestedBy))
    .leftJoin(decider, eq(decider.id, c.decidedBy))
    .where(state === "pending" ? eq(c.status, "pending") : ne(c.status, "pending"))
    .orderBy(state === "pending" ? asc(c.requestedAt) : desc(c.decidedAt))
    .limit(state === "pending" ? 500 : 200);
  return rows.map(({ r, byName, decidedByName }) => ({ ...r, docType: r.docType as DocType, byName, decidedByName }));
}

/** Every pending request for one kind of document (list pages without a page per document, e.g. receipts). */
export async function pendingRequestsOfType(docType: DocType, meId: number) {
  const c = schema.changeRequests;
  const rows = await db
    .select({ id: c.id, docId: c.docId, docNumber: c.docNumber, note: c.note, requestedAt: c.requestedAt, requestedBy: c.requestedBy, byName: schema.users.name })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.requestedBy))
    .where(and(eq(c.docType, docType), eq(c.status, "pending")))
    .orderBy(desc(c.requestedAt));
  return rows.map((r) => ({ id: r.id, docId: r.docId, docNumber: r.docNumber, note: r.note, byName: r.byName, requestedAt: r.requestedAt.toISOString(), mine: r.requestedBy === meId }));
}

/** What a document page shows: requests waiting (as the strip wants them) and its edits with what changed. */
export async function docChangeState(docType: DocType, docId: number, meId: number) {
  const [requests, revisions] = await Promise.all([pendingRequestsFor(docType, [docId]), revisionsOf(docType, docId)]);
  return {
    requests: requests.map((r) => ({ id: r.id, note: r.note, byName: r.byName, requestedAt: r.requestedAt.toISOString(), mine: r.requestedBy === meId })),
    revisions: revisions.map((r) => ({ revision: r.revision, reason: r.reason, editedAt: r.editedAt.toISOString(), byName: r.byName, changes: diffSnapshots(r.before as Snapshot, r.after as Snapshot, FIELD_LABELS) })),
  };
}

/** The edits of one document, newest first (History dialog). */
export async function revisionsOf(docType: DocType, docId: number) {
  const v = schema.documentRevisions;
  return db
    .select({ id: v.id, revision: v.revision, reason: v.reason, before: v.before, after: v.after, editedAt: v.editedAt, byName: schema.users.name })
    .from(v)
    .leftJoin(schema.users, eq(schema.users.id, v.editedBy))
    .where(and(eq(v.docType, docType), eq(v.docId, docId)))
    .orderBy(desc(v.revision));
}

export interface NoteEditLine {
  /** The invoice or bill line it gives back. */
  lineId: number;
  description: string;
  qty: number;
  unitPrice: number;
  taxCode: string;
}

/**
 * The notes on one invoice or bill as their rows need them: lines, whether an admin may still edit each one (the newest
 * note, no goods back, document not cancelled; the server checks the rest), pending requests and History.
 */
export async function notesEditState(kind: "credit_note" | "debit_note", docId: number, docOpen: boolean, meId: number) {
  const isCredit = kind === "credit_note";
  const notes = isCredit
    ? await db.select({ id: schema.creditNotes.id, goodsBack: schema.creditNotes.goodsBack, eventDate: schema.creditNotes.eventDate, supplierRef: sql<string>`''` }).from(schema.creditNotes).where(eq(schema.creditNotes.invoiceId, docId)).orderBy(asc(schema.creditNotes.id))
    : await db.select({ id: schema.debitNotes.id, goodsBack: schema.debitNotes.goodsBack, eventDate: sql<string | null>`null`, supplierRef: schema.debitNotes.supplierRef }).from(schema.debitNotes).where(eq(schema.debitNotes.billId, docId)).orderBy(asc(schema.debitNotes.id));
  if (!notes.length) return {};
  const ids = notes.map((n) => n.id);
  const lines = isCredit
    ? await db.select({ noteId: schema.creditNoteItems.creditNoteId, lineId: schema.creditNoteItems.invoiceItemId, description: schema.creditNoteItems.description, qty: schema.creditNoteItems.qty, unitPrice: schema.creditNoteItems.unitPrice, taxCode: schema.creditNoteItems.taxCode }).from(schema.creditNoteItems).where(inArray(schema.creditNoteItems.creditNoteId, ids)).orderBy(asc(schema.creditNoteItems.position))
    : await db.select({ noteId: schema.debitNoteItems.debitNoteId, lineId: schema.debitNoteItems.billItemId, description: schema.debitNoteItems.description, qty: schema.debitNoteItems.qty, unitPrice: schema.debitNoteItems.unitCost, taxCode: schema.debitNoteItems.taxCode }).from(schema.debitNoteItems).where(inArray(schema.debitNoteItems.debitNoteId, ids)).orderBy(asc(schema.debitNoteItems.position));
  const states = await Promise.all(ids.map((id) => docChangeState(kind, id, meId)));
  const newest = ids[ids.length - 1];
  const out: Record<number, { editable: boolean; eventDate: string | null; supplierRef: string; lines: NoteEditLine[]; requests: Awaited<ReturnType<typeof docChangeState>>["requests"]; revisions: Awaited<ReturnType<typeof docChangeState>>["revisions"] }> = {};
  notes.forEach((n, i) => {
    const own = lines.filter((l) => l.noteId === n.id && l.lineId != null).map((l) => ({ lineId: l.lineId as number, description: l.description, qty: l.qty, unitPrice: l.unitPrice, taxCode: l.taxCode }));
    out[n.id] = { editable: docOpen && !n.goodsBack && n.id === newest && own.length > 0, eventDate: n.eventDate, supplierRef: n.supplierRef, lines: own, ...states[i] };
  });
  return out;
}
