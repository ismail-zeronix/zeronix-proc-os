import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Book } from "@/lib/book";
import { invoiceState, SPOT_METHODS } from "@/lib/invoicing";
import { assertInLedgerPeriod } from "@/lib/ledger/documents";
import { collectTitle } from "@/lib/ledger/notes";
import { qtyText, type LineUnit } from "@/lib/item-units";
import { fromMilli, money, toMilli } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { dayString, toAmount } from "@/lib/validation";

/**
 * Correcting a saved document (invoice, bill, expense, payment): it is changed where it is, with a reason. The caller
 * reverses its entry and posts a new one; here are the rules they share, and the record of what it said before.
 */

export const correctionSchema = z.object({
  reason: z.string().trim().min(3, "Say why it is changed").max(300),
  /** How many times it had been changed when the form was opened: somebody else's change is never overwritten. */
  version: z.number().int().min(0),
});
export type CorrectionInput = z.input<typeof correctionSchema>;

export type CorrectedDoc = "invoice" | "bill" | "payment" | "supplier_payment";

const V = schema.documentVersions;

async function versionsSaved(tx: Tx | typeof db, docType: CorrectedDoc, docId: number): Promise<number> {
  const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(V).where(and(eq(V.docType, docType), eq(V.docId, docId)));
  return r.n;
}
export const versionOf = (docType: CorrectedDoc, docId: number) => versionsSaved(db, docType, docId);

/** The document must still be as it was when the form was opened. Call it with the document's row locked. */
export async function assertSameVersion(tx: Tx, docType: CorrectedDoc, docId: number, version: number): Promise<void> {
  if ((await versionsSaved(tx, docType, docId)) !== version) throw new UserError("Somebody else changed this in the meantime. Close it, look at it again, and make your change on the new version.");
}

/**
 * What is in the books on these days may still change: the books are not locked up to them (filing a tax return locks its
 * period), and they are not before the books started. `instead`: what to do when they are.
 */
export async function assertOpenDays(tx: Tx, orgId: number, days: readonly string[], instead: string): Promise<void> {
  const [s] = await tx.select({ lockDate: schema.accountingSettings.lockDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  for (const day of [...new Set(days)].sort()) {
    if (s?.lockDate && day <= s.lockDate) throw new UserError(`The books are locked up to ${longDay(s.lockDate)} (a filed tax return locks its period), so this cannot change any more. ${instead}`);
    await assertInLedgerPeriod(tx, orgId, day);
  }
}

/* ---------- what changed, in words ---------- */

export interface LineFacts extends LineUnit {
  id: number | null;
  description: string;
  qty: number;
  price: number;
  taxCode: string;
  itemId: number | null;
  serials: readonly string[];
}

/** "Date: 1 Dec 2026 → 2 Dec 2026" for every pair that differs. */
export const fieldChanges = (fields: readonly (readonly [label: string, before: string, after: string])[], sep = ": "): string[] =>
  fields.filter(([, a, b]) => a !== b).map(([label, a, b]) => `${label}${sep}${a || "empty"} → ${b || "empty"}`);

export function lineChanges(before: readonly LineFacts[], after: readonly LineFacts[], book: Book): string[] {
  const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}...` : s);
  const out: string[] = [];
  const kept = new Map(after.flatMap((l) => (l.id ? [[l.id, l] as const] : [])));
  for (const l of before) {
    const now = kept.get(l.id as number);
    if (!now) {
      out.push(`Removed: ${short(l.description)}, ${qtyText(l)} × ${money(l.price, book)}`);
      continue;
    }
    const parts = fieldChanges(
      [
      ["text", short(l.description), short(now.description)],
      ["quantity", qtyText(l), qtyText(now)],
      ["price", money(l.price, book), money(now.price, book)],
      ["tax code", l.taxCode, now.taxCode],
      ["item", l.itemId === now.itemId ? "same" : "one", l.itemId === now.itemId ? "same" : "another"],
      ["serial numbers", l.serials.join(", "), now.serials.join(", ")],
      ],
      " ",
    );
    if (parts.length) out.push(`${short(l.description)}: ${parts.join("; ")}`);
    else if (l.description !== now.description) out.push(`${short(l.description)}: text changed`);
  }
  for (const l of after) if (!l.id) out.push(`Added: ${short(l.description)}, ${qtyText(l)} × ${money(l.price, book)}`);
  return out;
}

/* ---------- the record ---------- */

/** Keeps the document as it was, with who changed it and why. */
export async function saveVersion(tx: Tx, v: { docType: CorrectedDoc; docId: number; version: number; reason: string; changes: string[]; before: unknown; userId: number }): Promise<void> {
  if (!v.changes.length) throw new UserError("Nothing was changed.");
  await tx.insert(V).values({ docType: v.docType, docId: v.docId, version: v.version + 1, reason: v.reason, changes: v.changes, before: v.before, changedBy: v.userId });
}

/** The corrections of a document, latest first. */
export async function listCorrections(docType: CorrectedDoc, docId: number) {
  return db
    .select({ id: V.id, version: V.version, reason: V.reason, changes: V.changes, at: V.changedAt, by: schema.users.name })
    .from(V)
    .leftJoin(schema.users, eq(schema.users.id, V.changedBy))
    .where(and(eq(V.docType, docType), eq(V.docId, docId)))
    .orderBy(desc(V.version));
}

/* ---------- payments ---------- */

/** What can be changed on a payment received or made. */
export const paymentEditSchema = z
  .object({
    paidOn: dayString("Pick a valid date"),
    amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toAmount),
    method: z.enum(SPOT_METHODS),
    reference: z.string().trim().max(120).default(""),
    notes: z.string().trim().max(500).default(""),
    bankAccountId: z.number().int().positive().nullable().optional(),
  })
  .refine((d) => d.method !== "bank" || !!d.reference, "Add the bank reference (transfer number) so the payment can be found on the statement.");
export type PaymentEditInput = z.input<typeof paymentEditSchema>;

export async function accountName(tx: Tx, bankAccountId: number): Promise<string> {
  const [a] = await tx.select({ name: schema.bankAccounts.name }).from(schema.bankAccounts).where(eq(schema.bankAccounts.id, bankAccountId));
  return a?.name ?? "";
}

/**
 * The amounts a corrected payment sets against its documents. One document: it follows the payment, up to what is open on
 * it, and the rest stays as an advance. Several: they stay as they are, so the payment cannot be less than them.
 */
export function newAllocations<A extends { amount: number; /** Still owed on the document, without this payment. */ open: number; number: string }>(p: { before: number; after: number; refunded: number; parts: readonly A[]; book: Book }): (A & { now: number })[] {
  const free = fromMilli(toMilli(p.after) - toMilli(p.refunded));
  if (free < 0) throw new UserError(`${money(p.refunded, p.book)} of this payment was handed back, so it cannot be less than that.`);
  if (p.parts.length === 1) {
    const [x] = p.parts;
    const all = toMilli(x.amount) === toMilli(p.before);
    const now = Math.min(all ? Math.min(p.after, x.open) : x.amount, free);
    if (!(now > 0)) throw new UserError(`Nothing of it would be left for ${x.number}. Take the payment off ${x.number} first, or void it.`);
    return [{ ...x, now }];
  }
  const used = p.parts.reduce((s, x) => s + toMilli(x.amount), 0);
  if (toMilli(free) < used) throw new UserError(`${money(fromMilli(used), p.book)} of it is set against ${p.parts.map((x) => x.number).join(", ")}. Take some of that off first, then change the amount.`);
  return p.parts.map((x) => ({ ...x, now: x.amount }));
}

/**
 * The task to collect an invoice follows the invoice: its due date and amount. It is done once the change makes it paid,
 * and open again when it was paid and is not any more; a task somebody closed by hand stays closed.
 */
export async function syncCollectTask(tx: Tx, inv: { number: string; customerName: string; status: string; total: number; creditedTotal: number; dueDate: string }, paid: number, wasPaid: boolean, today: string, book: Book): Promise<void> {
  const T = schema.tasks;
  const isPaid = invoiceState(inv, paid, today).balance <= 0;
  const usual = "Record the payment when it arrives.";
  await tx
    .update(T)
    .set({
      dueDate: inv.dueDate,
      notes: sql`CASE WHEN ${T.notes} LIKE ${`%${usual}`} THEN ${`${inv.customerName}: ${money(inv.total, book)} due ${inv.dueDate}. ${usual}`} ELSE ${T.notes} END`,
      ...(isPaid === wasPaid ? {} : { status: isPaid ? ("done" as const) : ("open" as const), doneAt: isPaid ? new Date() : null }),
    })
    .where(eq(T.title, collectTitle(inv.number)));
}
