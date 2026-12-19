import "server-only";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schema } from "@/db";
import { toMilli } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * What an undone or corrected entry means for a bank statement it was matched to. A statement still open simply loses the
 * match. One the bank and the books agreed on must not change behind its back: it is opened again first. A correction that
 * leaves the same money in the same account (another category, another note) keeps its place on the statement.
 */
interface Held {
  statementLineId: number;
  accountId: number;
  amount: number;
  agreed: { account: string; toOn: string } | null;
}

const said = (number: string, a: { account: string; toOn: string }) =>
  new UserError(`${number} is on the statement of ${a.account} that was agreed up to ${longDay(a.toOn)}. Open that statement again first (Accounting › Bank and cash › ${a.account} › Statements).`);

const { bankMatches: M, bankStatementLines: L, bankStatements: S, journalLines: J, journalEntries: E, bankAccounts: B } = schema;

async function matchesOf(tx: Tx, entryIds: readonly number[]) {
  if (!entryIds.length) return [];
  return tx
    .select({ id: M.id, statementLineId: M.statementLineId, accountId: J.accountId, amount: sql<number>`(${J.debit} - ${J.credit})::float`, status: S.status, toOn: S.toOn, account: B.name, number: E.number })
    .from(M)
    .innerJoin(J, eq(J.id, M.journalLineId))
    .innerJoin(E, eq(E.id, J.entryId))
    .innerJoin(L, eq(L.id, M.statementLineId))
    .innerJoin(S, eq(S.id, L.statementId))
    .innerJoin(B, eq(B.id, S.bankAccountId))
    .where(inArray(J.entryId, [...entryIds]));
}

/** Before an entry is undone: taken off an open statement, refused when its statement is agreed. */
export async function dropMatches(tx: Tx, entryId: number): Promise<void> {
  const rows = await matchesOf(tx, [entryId]);
  const done = rows.find((r) => r.status === "done");
  if (done) throw said(done.number, done);
  if (rows.length) await tx.delete(M).where(inArray(M.id, rows.map((r) => r.id)));
}

const rev = alias(schema.journalEntries, "rev");
export const liveEntries = (tx: Tx, sourceType: string, sourceId: number) =>
  tx
    .select({ id: E.id, number: E.number })
    .from(E)
    .where(and(eq(E.sourceType, sourceType), eq(E.sourceId, sourceId), sql`${E.reversalOfId} IS NULL`, notExists(tx.select({ x: sql`1` }).from(rev).where(eq(rev.reversalOfId, E.id)))));

/** Before a document is corrected: its places on bank statements, taken off until it is booked again. */
export async function liftMatches(tx: Tx, sourceType: string, sourceId: number): Promise<Held[]> {
  const rows = await matchesOf(tx, (await liveEntries(tx, sourceType, sourceId)).map((e) => e.id));
  if (rows.length) await tx.delete(M).where(inArray(M.id, rows.map((r) => r.id)));
  return rows.map((r) => ({ statementLineId: r.statementLineId, accountId: r.accountId, amount: r.amount, agreed: r.status === "done" ? { account: r.account, toOn: r.toOn } : null }));
}

/** After it is booked again: put back where the same money is still in the same account. */
export async function layMatches(tx: Tx, sourceType: string, sourceId: number, held: readonly Held[], userId: number | null): Promise<void> {
  if (!held.length) return;
  const live = await liveEntries(tx, sourceType, sourceId);
  const lines = live.length ? await tx.select({ id: J.id, accountId: J.accountId, amount: sql<number>`(${J.debit} - ${J.credit})::float` }).from(J).where(inArray(J.entryId, live.map((e) => e.id))) : [];
  for (const h of held) {
    const i = lines.findIndex((l) => l.accountId === h.accountId && toMilli(l.amount) === toMilli(h.amount));
    if (i >= 0) await tx.insert(M).values({ statementLineId: h.statementLineId, journalLineId: lines.splice(i, 1)[0].id, createdBy: userId });
    else if (h.agreed) throw said("This payment", h.agreed);
  }
}

/** The line of one of our accounts that a document was booked to, to match it at once. */
export async function bankLineOf(tx: Tx, sourceType: string, sourceId: number, accountId: number): Promise<number[]> {
  const live = await liveEntries(tx, sourceType, sourceId);
  if (!live.length) return [];
  return (await tx.select({ id: J.id }).from(J).where(and(inArray(J.entryId, live.map((e) => e.id)), eq(J.accountId, accountId)))).map((l) => l.id);
}
