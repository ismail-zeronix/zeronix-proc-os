"use server";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { bankLineOf } from "@/lib/ledger/bank-matches";
import { fromMilli, money, toMilli } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { freeBookRows, statementSheet, type BookRow } from "@/lib/statement-data";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";

/** Working through a bank statement: which entry of the books each of its lines is, until both agree. */

const id = z.number().int().positive();
const { bankStatements: S, bankStatementLines: L, bankMatches: M, bankAccounts: B, journalLines: J } = schema;

const refresh = () => revalidatePath("/bank", "layout");

/** The statement, held for this change and still open. */
async function lockOpen(tx: Tx, statementId: number) {
  const [s] = await tx.select().from(S).where(eq(S.id, statementId)).for("update");
  if (!s) throw new UserError("That statement no longer exists.");
  if (s.status !== "open") throw new UserError("This statement is agreed. Open it again to change it.");
  return s;
}

async function lockLine(tx: Tx, lineId: number) {
  const [l] = await tx.select().from(L).where(eq(L.id, lineId));
  if (!l) throw new UserError("That line no longer exists.");
  const s = await lockOpen(tx, l.statementId);
  const [a] = await tx.select({ accountId: B.accountId, name: B.name }).from(B).where(eq(B.id, s.bankAccountId));
  return { l, s, a };
}

/** Says which entries a line of the bank is. They have to add up to it. */
async function match(tx: Tx, line: Awaited<ReturnType<typeof lockLine>>, journalLineIds: readonly number[], userId: number) {
  const { l, a } = line;
  const book = await companyBook();
  const ids = [...new Set(journalLineIds)];
  const rows = await tx.select({ id: J.id, accountId: J.accountId, amount: sql<number>`(${J.debit} - ${J.credit})::float` }).from(J).where(inArray(J.id, ids));
  if (!ids.length || rows.length !== ids.length || rows.some((r) => r.accountId !== a.accountId)) throw new UserError(`Pick entries of ${a.name}.`);
  const sum = fromMilli(rows.reduce((t, r) => t + toMilli(r.amount), 0));
  if (toMilli(sum) !== toMilli(l.amount)) throw new UserError(`These entries come to ${money(sum, book)}, and the bank shows ${money(l.amount, book)}.`);
  const [used] = await tx.select({ id: M.id }).from(M).where(inArray(M.journalLineId, ids)).limit(1);
  if (used) throw new UserError("One of these entries is matched to another line already.");
  await tx.delete(M).where(eq(M.statementLineId, l.id));
  await tx.insert(M).values(ids.map((journalLineId) => ({ statementLineId: l.id, journalLineId, createdBy: userId })));
}

async function work<T>(fn: (tx: Tx, userId: number) => Promise<T>): Promise<T> {
  const me = await assertCan("bank.make");
  const orgId = await currentOrgId();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    return fn(tx, me.id);
  });
  refresh();
  return r;
}

export async function matchLine(lineId: number, journalLineIds: number[]) {
  const ids = parseInput(z.array(id).min(1, "Pick at least one entry").max(200), journalLineIds);
  await work(async (tx, userId) => match(tx, await lockLine(tx, parseInput(id, lineId)), ids, userId));
}

export async function unmatchLine(lineId: number) {
  await work(async (tx) => {
    const { l } = await lockLine(tx, parseInput(id, lineId));
    await tx.delete(M).where(eq(M.statementLineId, l.id));
  });
}

/** Takes every suggestion that nothing else fits as well. */
export async function matchSure(statementId: number) {
  return work(async (tx, userId) => {
    const s = await lockOpen(tx, parseInput(id, statementId));
    const sheet = await statementSheet(tx, s.id);
    const sure = sheet!.lines.filter((l) => l.suggestion?.sure);
    if (sure.length) await tx.insert(M).values(sure.map((l) => ({ statementLineId: l.id, journalLineId: l.suggestion!.bookId, createdBy: userId })));
    return { n: sure.length };
  });
}

/** An entry just made from a line of the bank: matched to it at once when the amount is the same. */
export async function matchNew(lineId: number, made: { sourceType: "bank_move" | "expense"; id: number }) {
  const d = parseInput(z.object({ sourceType: z.enum(["bank_move", "expense"]), id }), made);
  return work(async (tx, userId) => {
    const line = await lockLine(tx, parseInput(id, lineId));
    const ids = await bankLineOf(tx, d.sourceType, d.id, line.a.accountId);
    const [r] = ids.length ? await tx.select({ sum: sql<number>`sum(${J.debit} - ${J.credit})::float` }).from(J).where(inArray(J.id, ids)) : [];
    if (!r || toMilli(r.sum) !== toMilli(line.l.amount)) return { matched: false };
    await match(tx, line, ids, userId);
    return { matched: true };
  });
}

/** An entry from before the first statement that the bank did not have yet on that day, or not after all. */
export async function setWaiting(statementId: number, journalLineId: number, waiting: boolean) {
  await work(async (tx) => {
    const s = await lockOpen(tx, parseInput(id, statementId));
    const [first] = await tx.select({ id: S.id }).from(S).where(eq(S.bankAccountId, s.bankAccountId)).orderBy(S.id).limit(1);
    if (first.id !== s.id) throw new UserError("Only the first statement of an account has entries from before it.");
    const [j] = await tx.select({ id: J.id }).from(J).innerJoin(B, eq(B.accountId, J.accountId)).where(and(eq(J.id, parseInput(id, journalLineId)), eq(B.id, s.bankAccountId)));
    if (!j) throw new UserError("That entry is not in this account.");
    const others = s.waiting.filter((x) => x !== j.id);
    await tx.update(S).set({ waiting: waiting ? [...others, j.id] : others }).where(eq(S.id, s.id));
  });
}

/** Entries of the books that a line could be, to choose from. */
export async function findEntries(lineId: number, q: string): Promise<BookRow[]> {
  await assertCan("bank.make");
  const text = parseInput(z.string().trim().max(100), q);
  const orgId = await currentOrgId();
  return db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { l, a } = await lockLine(tx, parseInput(id, lineId));
    return freeBookRows(tx, a.accountId, { date: l.bookedOn, amount: l.amount }, text);
  });
}

/** The bank and the books agree: every line is matched and nothing is left between them. */
export async function finishStatement(statementId: number) {
  const book = await companyBook();
  await work(async (tx, userId) => {
    const s = await lockOpen(tx, parseInput(id, statementId));
    const sheet = (await statementSheet(tx, s.id))!;
    if (sheet.todo) throw new UserError(`${sheet.todo === 1 ? "One line" : `${sheet.todo} lines`} of the bank ${sheet.todo === 1 ? "is" : "are"} not matched yet.`);
    if (sheet.difference) throw new UserError(`The bank and the books are still ${money(Math.abs(sheet.difference), book)} apart.`);
    await tx.update(S).set({ status: "done", doneAt: new Date(), doneBy: userId }).where(eq(S.id, s.id));
    const [a] = await tx.select({ name: B.name }).from(B).where(eq(B.id, s.bankAccountId));
    await audit(tx, { userId, action: "bank_statement.agree", entity: "bank_statement", entityId: s.id, summary: `${a.name} agreed with the bank up to ${longDay(s.toOn)}: ${money(s.closing, book)}`, after: { books: sheet.books, outstanding: sheet.outstandingSum, closing: s.closing } });
  });
}

/** Opens an agreed statement again to put something right. Only the last one: the later ones stand on it. */
export async function reopenStatement(statementId: number) {
  const me = await assertCan("bank.cancel");
  const orgId = await currentOrgId();
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [s] = await tx.select().from(S).where(eq(S.id, parseInput(id, statementId))).for("update");
    if (!s || s.status !== "done") throw new UserError("That statement is open already.");
    const [last] = await tx.select({ id: S.id, toOn: S.toOn, status: S.status }).from(S).where(eq(S.bankAccountId, s.bankAccountId)).orderBy(desc(S.id)).limit(1);
    if (last.id !== s.id) throw new UserError(`A later statement (up to ${longDay(last.toOn)}) stands on this one. ${last.status === "open" ? "Remove" : "Open"} that one first.`);
    await tx.update(S).set({ status: "open", doneAt: null, doneBy: null }).where(eq(S.id, s.id));
    await audit(tx, { userId: me.id, action: "bank_statement.reopen", entity: "bank_statement", entityId: s.id, summary: `Bank statement up to ${longDay(s.toOn)} opened again` });
  });
  refresh();
}

/** The wrong file: the statement and its matches go, the books stay as they are. */
export async function removeStatement(statementId: number) {
  const book = await companyBook();
  return work(async (tx, userId) => {
    const s = await lockOpen(tx, parseInput(id, statementId));
    await tx.delete(S).where(and(eq(S.id, s.id), eq(S.status, "open")));
    await audit(tx, { userId, action: "bank_statement.remove", entity: "bank_statement", entityId: s.id, summary: `Bank statement up to ${longDay(s.toOn)} removed`, before: { fileName: s.fileName, closing: money(s.closing, book) } });
    return { account: s.bankAccountId };
  });
}
