import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schema } from "@/db";
import { addDays } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { exact } from "@/lib/money";

/**
 * Small ledger reads shared by document posting (documents.ts) and stock posting (stock-docs.ts): when the ledger
 * starts, the first open day after the lock date, a document's live entry, and what is in Inventory.
 */

/** The day the ledger starts, or null while it is not switched on. */
export async function ledgerStart(tx: Tx, orgId: number): Promise<string | null> {
  const [s] = await tx.select({ cutover: schema.accountingSettings.cutoverDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return s?.cutover ?? null;
}

export const posts = (start: string | null, date: string) => !!start && date >= start;

/** This day, or the first day after the lock date when it is locked. */
export async function firstOpenDay(tx: Tx, orgId: number, day: string): Promise<string> {
  const [s] = await tx.select({ lockDate: schema.accountingSettings.lockDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return s?.lockDate && day <= s.lockDate ? addDays(s.lockDate, 1) : day;
}

/** SQL: the entry was posted for this purpose, the first time or again after a correction ("post", "post~2"...). */
export const purposeOf = (purpose: string) => sql`split_part(${schema.journalEntries.purpose}, '~', 1) = ${purpose}`;

/** A document's entry for a purpose that still stands (not reversed). */
export async function liveEntry(tx: Tx, orgId: number, sourceType: string, sourceId: number, purpose = "post") {
  const e = schema.journalEntries;
  const rev = alias(schema.journalEntries, "rev");
  const [row] = await tx
    .select({ id: e.id })
    .from(e)
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), eq(e.sourceType, sourceType), eq(e.sourceId, sourceId), isNull(e.reversalOfId), isNull(rev.id), purposeOf(purpose)));
  return row ?? null;
}

/** What Inventory holds in the books at the end of a day. */
export async function inventoryValue(tx: Tx, orgId: number, day: string): Promise<number> {
  const r = await tx.execute<{ b: number }>(sql`
    SELECT coalesce(sum(l.debit - l.credit), 0)::float AS b
    FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
    WHERE l.organization_id = ${orgId} AND a.system_key = 'inventory' AND e.date <= ${day}`);
  return exact(Number(r.rows[0]?.b ?? 0));
}

/** What one bill or expense put in Inventory, net of reversals. */
export async function inStockOf(tx: Tx, orgId: number, sourceType: string, sourceId: number): Promise<number> {
  const e = schema.journalEntries;
  const l = schema.journalLines;
  const rev = alias(schema.journalEntries, "rev");
  const [{ inStock }] = await tx
    .select({ inStock: sql<number>`coalesce(sum(${l.debit} - ${l.credit}), 0)::float` })
    .from(l)
    .innerJoin(e, eq(e.id, l.entryId))
    .innerJoin(schema.ledgerAccounts, eq(schema.ledgerAccounts.id, l.accountId))
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), eq(e.sourceType, sourceType), eq(e.sourceId, sourceId), isNull(e.reversalOfId), isNull(rev.id), eq(schema.ledgerAccounts.systemKey, "inventory")));
  return exact(inStock);
}
