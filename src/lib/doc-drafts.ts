import "server-only";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { DocType } from "@/components/doc-editor/state";
import { removeStoredFile } from "@/lib/files-store";
import { currentOrgId, setTxOrg, withOrg } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * Drafts of the document editor (auto save). A draft is not a document: it takes no number, posts nothing, moves no stock
 * and is in no report. Only the person who typed it can open it, except a shared one: a supplier bill Claude entered, which
 * everyone with Accounts opens, saves as a bill or deletes, and which does not expire.
 */

const D = schema.docDrafts;
const KEEP_DAYS = 30;

/** The drafts a person may open, change and use up: their own, and with Accounts the shared ones. */
const reach = (userId: number, finance: boolean) => (finance ? or(eq(D.userId, userId), eq(D.shared, true)) : eq(D.userId, userId));

/** The scans of drafts that are gone go too: without their draft they would show to everyone in Files. Returns what to take off the disk. */
async function dropScans(tx: Tx, draftIds: readonly number[]): Promise<string[]> {
  if (!draftIds.length) return [];
  const F = schema.files;
  return (await tx.delete(F).where(and(eq(F.relatedType, "bill_draft"), inArray(F.relatedId, [...draftIds]))).returning({ name: F.storedName })).map((f) => f.name);
}
const offDisk = async (names: readonly string[]) => void (await Promise.all(names.map((n) => removeStoredFile(n).catch((e) => console.error("[drafts] scan not removed", e)))));

/** The draft became this bill: its scans go with it. In the transaction that saves the bill. */
export const scansToBill = (tx: Tx, draftId: number, billId: number) => tx.update(schema.files).set({ relatedType: "bill", relatedId: billId }).where(and(eq(schema.files.relatedType, "bill_draft"), eq(schema.files.relatedId, draftId)));

const LINES = { quote: ["quote_items", "quote_id"], order: ["sales_order_items", "order_id"], invoice: ["invoice_items", "invoice_id"], bill: ["bill_items", "bill_id"], po: ["purchase_order_items", "po_id"] } as const;

/** A saved document's version: its newest line. Saving a document writes its lines again, so any save gives a new one. */
export async function docVersion(tx: Tx | typeof db, type: DocType, id: number): Promise<number> {
  const [table, col] = LINES[type];
  const { rows } = await tx.execute<{ v: number }>(sql`SELECT coalesce(max(id), 0)::int AS v FROM ${sql.identifier(table)} WHERE ${sql.identifier(col)} = ${id}`);
  return Number(rows[0].v);
}

/** What every save from the editor carries: its draft, and the version of the document it was opened on. */
export const editorFields = { draftId: z.number().int().positive().nullable().optional(), version: z.number().int().nullable().optional() };

/** Someone else saved the document while this one was being changed: theirs would be lost. Call it with the document locked. */
export async function assertSameVersion(tx: Tx, type: DocType, id: number, version: number | null | undefined): Promise<void> {
  if (version != null && (await docVersion(tx, type, id)) !== version) throw new UserError(`Someone else changed this ${type} meanwhile. Reload the page to see it; your changes are kept as a draft.`);
}

/**
 * The draft becomes the document: it goes in the same transaction, so one draft can never make two documents (a double
 * click, or the same draft open in two tabs). `finance`: the shared drafts too.
 */
export async function consumeDraft(tx: Tx, userId: number, draftId: number | null | undefined, finance = false): Promise<void> {
  if (!draftId) return;
  await setTxOrg(tx, await currentOrgId());
  const gone = await tx.delete(D).where(and(eq(D.id, draftId), reach(userId, finance))).returning({ id: D.id });
  if (!gone.length) throw new UserError("This draft was already saved or deleted, maybe in another tab. Check the list before you save it again.");
}

export interface DraftInput {
  id: number | null;
  type: DocType;
  docId: number | null;
  version: number;
  title: string;
  total: number;
  data: unknown;
}

/** Saves what is typed. Null: the draft was saved as a document or deleted elsewhere, so it is not brought back. */
export async function saveDraftRow(orgId: number, userId: number, d: DraftInput, finance = false): Promise<{ id: number; savedAt: string } | null> {
  let scans: string[] = [];
  const saved = await withOrg(orgId, async (tx) => {
    const set = { docType: d.type, title: d.title, total: d.total, data: d.data, baseVersion: d.version, savedAt: new Date() };
    if (d.id) {
      const [row] = await tx.update(D).set(set).where(and(eq(D.id, d.id), reach(userId, finance))).returning({ id: D.id });
      return row ? { id: row.id, savedAt: set.savedAt.toISOString() } : null;
    }
    const old = await tx.delete(D).where(and(eq(D.shared, false), lt(D.savedAt, sql`now() - make_interval(days => ${KEEP_DAYS})`))).returning({ id: D.id });
    scans = await dropScans(tx, old.map((x) => x.id));
    // one draft per person for a saved document
    if (d.docId) await tx.delete(D).where(and(eq(D.userId, userId), eq(D.docType, d.type), eq(D.docId, d.docId)));
    const [row] = await tx.insert(D).values({ organizationId: orgId, userId, docId: d.docId, ...set }).returning({ id: D.id });
    return { id: row.id, savedAt: set.savedAt.toISOString() };
  });
  await offDisk(scans);
  return saved;
}

export interface OpenDraft {
  id: number;
  data: unknown;
  savedAt: string;
  /** The document was saved by someone after the draft was started. */
  stale: boolean;
  /** A bill Claude entered, for the accounts team to check. */
  shared: boolean;
}

/** A draft of a new document, by its id: a person's own, or with Accounts a shared one. */
export async function newDocDraft(orgId: number, userId: number, type: DocType, id: number, finance = false): Promise<OpenDraft | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const [r] = await withOrg(orgId, (tx) => tx.select().from(D).where(and(eq(D.id, id), reach(userId, finance), eq(D.docType, type), isNull(D.docId))));
  return r ? { id: r.id, data: r.data, savedAt: r.savedAt.toISOString(), stale: false, shared: r.shared } : null;
}

/** A person's own unsaved changes to a saved document. */
export async function editDraft(orgId: number, userId: number, type: DocType, docId: number, version: number): Promise<OpenDraft | null> {
  const [r] = await withOrg(orgId, (tx) => tx.select().from(D).where(and(eq(D.userId, userId), eq(D.docType, type), eq(D.docId, docId))).orderBy(desc(D.savedAt)).limit(1));
  return r ? { id: r.id, data: r.data, savedAt: r.savedAt.toISOString(), stale: r.baseVersion !== version, shared: false } : null;
}

export interface DraftRow {
  id: number;
  docId: number | null;
  title: string;
  total: number;
  savedAt: string;
  shared: boolean;
}

/** A person's drafts of one type, and with Accounts the shared ones, newest first (the Drafts button on the lists). */
export async function myDrafts(orgId: number, userId: number, type: DocType, finance = false): Promise<DraftRow[]> {
  const rows = await withOrg(orgId, (tx) =>
    tx.select({ id: D.id, docId: D.docId, title: D.title, total: D.total, savedAt: D.savedAt, shared: D.shared }).from(D).where(and(reach(userId, finance), eq(D.docType, type), sql`(${D.shared} OR ${D.savedAt} > now() - make_interval(days => ${KEEP_DAYS}))`)).orderBy(desc(D.savedAt)).limit(finance ? 200 : 50),
  );
  return rows.map((r) => ({ ...r, savedAt: r.savedAt.toISOString() }));
}

export async function deleteDraftRow(orgId: number, userId: number, id: number, finance = false): Promise<void> {
  const scans = await withOrg(orgId, async (tx) => {
    const gone = await tx.delete(D).where(and(eq(D.id, id), reach(userId, finance))).returning({ id: D.id });
    return dropScans(tx, gone.map((x) => x.id));
  });
  await offDisk(scans);
}
