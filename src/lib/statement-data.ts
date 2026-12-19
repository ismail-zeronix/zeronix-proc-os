import "server-only";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { readTable } from "@/lib/import-center/file";
import { guessColumns } from "@/lib/import-center/read";
import { exact, fromMilli, toMilli } from "@/lib/money";
import { addDays, longDay } from "@/lib/quotation";
import { AFTER, BEFORE, columnsMissing, leaveOutKnown, readStatement, standing, STATEMENT_FIELDS, suggest, type StatementColumns, type StatementLine, type Suggestion } from "@/lib/statement-read";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { bookedWho } from "@/lib/bank-data";

/** Bank statements: bringing one in, and where it stands against the books. */

type Reader = Pick<Tx, "execute" | "select">;
const rowsOf = async <T>(on: Reader, q: SQL): Promise<T[]> => (await on.execute<T & Record<string, unknown>>(q)).rows as T[];
const num = (v: unknown) => exact(Number(v ?? 0));
const { bankStatements: S, bankStatementLines: L, bankAccounts: B } = schema;

/** Only an account a bank keeps has statements. */
export async function statementAccount(on: Reader, id: number) {
  const [a] = await on.select({ id: B.id, accountId: B.accountId, name: B.name, kind: B.kind, isActive: B.isActive }).from(B).where(eq(B.id, id));
  return a && (a.kind === "bank" || a.kind === "card") ? a : null;
}

export interface StatementRow {
  id: number;
  fileName: string;
  fromOn: string;
  toOn: string;
  opening: number;
  closing: number;
  status: "open" | "done";
  doneAt: Date | null;
  doneBy: string | null;
  lines: number;
  matched: number;
}

export async function statementList(bankAccountId: number): Promise<StatementRow[]> {
  const list = await rowsOf<StatementRow>(db as unknown as Reader, sql`
    SELECT s.id, s.file_name AS "fileName", s.from_on::text AS "fromOn", s.to_on::text AS "toOn", s.opening::float AS opening, s.closing::float AS closing, s.status, s.done_at AS "doneAt", u.name AS "doneBy",
      (SELECT count(*)::int FROM bank_statement_lines l WHERE l.statement_id = s.id) AS lines,
      (SELECT count(*)::int FROM bank_statement_lines l WHERE l.statement_id = s.id AND EXISTS (SELECT 1 FROM bank_matches m WHERE m.statement_line_id = l.id)) AS matched
    FROM bank_statements s LEFT JOIN users u ON u.id = s.done_by WHERE s.bank_account_id = ${bankAccountId} ORDER BY s.id DESC`);
  return list.map((s) => ({ ...s, id: Number(s.id), opening: num(s.opening), closing: num(s.closing) }));
}

/* ---------- bringing one in ---------- */

export interface Preview {
  sheet: string;
  headers: string[];
  columns: StatementColumns;
  /** What has to be said before it can be read. */
  missing: string | null;
  lines: StatementLine[];
  problems: { no: number; text: string }[];
  /** Lines an earlier statement already had. */
  known: number;
  opening: number;
  closing: number;
  /** The file says the balances itself; otherwise the opening one is typed in. */
  fromFile: boolean;
  /** Why it cannot be saved as it is. */
  stop: string | null;
  /** Worth knowing, but no reason to stop. */
  note: string | null;
}

/** What the books held on the evening before a day. */
const booksBefore = async (on: Reader, accountId: number, day: string) =>
  num((await rowsOf<{ b: number }>(on, sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float AS b FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_id = ${accountId} AND e.date < ${day}`))[0].b);

/** Reads the file and says what would be saved. The file is sent again to save it, so nothing is kept before that. */
export async function previewStatement(on: Reader, bankAccountId: number, file: File, ask: { sheet?: string; columns?: StatementColumns; opening?: number }, amount: (n: number) => string): Promise<Preview | { sheets: string[] }> {
  const account = await statementAccount(on, bankAccountId);
  if (!account) throw new UserError("Only a bank or card account has statements.");
  const table = await readTable(file, STATEMENT_FIELDS, ask.sheet);
  if ("sheets" in table) return table;
  const columns = ask.columns ?? (guessColumns(table.headers, STATEMENT_FIELDS) as StatementColumns);
  const missing = columnsMissing(columns);
  const none: Preview = { sheet: table.sheet, headers: table.headers, columns, missing, lines: [], problems: [], known: 0, opening: 0, closing: 0, fromFile: false, stop: null, note: null };
  if (missing) return none;
  const read = readStatement(table.rows, columns);
  if (!read.lines.length) return { ...none, problems: read.problems.slice(0, 20), stop: "No line with a date and an amount was found. Check which column is which." };

  const days = read.lines.map((l) => l.date).sort();
  const had = await on.select({ date: L.bookedOn, description: L.description, reference: L.reference, amount: L.amount }).from(L).innerJoin(S, eq(S.id, L.statementId)).where(and(eq(S.bankAccountId, account.id), sql`${L.bookedOn} BETWEEN ${days[0]} AND ${days.at(-1)}`));
  const { fresh, known } = leaveOutKnown(read.lines, had);
  const [before] = await on.select().from(S).where(eq(S.bankAccountId, account.id)).orderBy(desc(S.id)).limit(1);
  const sum = (list: readonly StatementLine[]) => list.reduce((s, l) => s + toMilli(l.amount), 0);
  const fromFile = read.opening != null;
  const start = fromFile ? fromMilli(toMilli(read.opening!) + sum(known)) : (ask.opening ?? before?.closing ?? (await booksBefore(on, account.accountId, days[0])));
  const end = fromMilli(toMilli(start) + sum(fresh));
  const out: Preview = { ...none, lines: fresh, problems: read.problems.slice(0, 20), known: known.length, opening: start, closing: end, fromFile };
  if (before?.status === "open") return { ...out, stop: `Finish the statement up to ${longDay(before.toOn)} first.` };
  if (!fresh.length) return { ...out, stop: "Every line of this file is on an earlier statement already." };
  if (read.problems.length) return { ...out, stop: `${read.problems.length === 1 ? "One row" : `${read.problems.length} rows`} could not be read. Check which column is which, or put the file right.` };
  // the file's own last balance against its first one and everything between
  if (read.closing != null && toMilli(read.closing) !== toMilli(end)) return { ...out, stop: `The balances in the file do not follow from its lines: they end at ${amount(read.closing)}, the lines add up to ${amount(end)}. Some lines are missing, or a column is not the right one.` };
  if (before && toMilli(before.closing) !== toMilli(start)) out.note = `The last statement ended at ${amount(before.closing)}, this one starts at ${amount(start)}. A statement between them may be missing.`;
  return out;
}

/* ---------- where it stands ---------- */

export interface BookRow {
  /** The journal line. */
  id: number;
  entryId: number;
  number: string;
  date: string;
  memo: string;
  who: string | null;
  reference: string;
  sourceType: string;
  sourceId: number | null;
  amount: number;
  undone: boolean;
  /** The line of a statement it is matched to, and that statement. */
  lineId: number | null;
  statementId: number | null;
}

const REFERENCE = sql`coalesce(CASE e.source_type
  WHEN 'receipt' THEN (SELECT p.reference FROM payments p WHERE p.id = e.source_id)
  WHEN 'supplier_payment' THEN (SELECT p.reference FROM supplier_payments p WHERE p.id = e.source_id)
  WHEN 'expense' THEN (SELECT string_agg(p.reference, ' ') FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.bill_id = e.source_id AND a.voided_at IS NULL)
  WHEN 'bank_move' THEN (SELECT concat_ws(' ', m.reference, m.notes) FROM bank_moves m WHERE m.id = e.source_id)
  END, '')`;

/** Every entry of one account in a stretch of days, with the statement line it is matched to. */
async function bookRows(on: Reader, accountId: number, where: SQL): Promise<BookRow[]> {
  const list = await rowsOf<BookRow>(on, sql`
    SELECT l.id, e.id AS "entryId", e.number, e.date::text AS date, e.memo, ${bookedWho} AS who, ${REFERENCE} AS reference, e.source_type AS "sourceType", e.source_id AS "sourceId", (l.debit - l.credit)::float AS amount,
      (e.reversal_of_id IS NOT NULL OR EXISTS (SELECT 1 FROM journal_entries r WHERE r.reversal_of_id = e.id)) AS undone, m.statement_line_id AS "lineId", x.statement_id AS "statementId"
    FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id LEFT JOIN bank_matches m ON m.journal_line_id = l.id LEFT JOIN bank_statement_lines x ON x.id = m.statement_line_id
    WHERE l.account_id = ${accountId} AND ${where} ORDER BY e.date, e.id, l.line_no`);
  return list.map((r) => ({ ...r, id: Number(r.id), entryId: Number(r.entryId), sourceId: r.sourceId == null ? null : Number(r.sourceId), amount: num(r.amount), lineId: r.lineId == null ? null : Number(r.lineId), statementId: r.statementId == null ? null : Number(r.statementId) }));
}

/** Undone in the books: both halves stay out of the way, except a cheque that went to the bank and came back. */
const gone = (r: BookRow) => r.undone && r.sourceType !== "cheque";

export interface SheetLine {
  id: number;
  date: string;
  description: string;
  reference: string;
  amount: number;
  matched: BookRow[];
  suggestion: (Suggestion & { row: BookRow }) | null;
}

export interface Sheet {
  id: number;
  bankAccountId: number;
  accountId: number;
  fileName: string;
  fromOn: string;
  toOn: string;
  opening: number;
  closing: number;
  status: "open" | "done";
  lines: SheetLine[];
  /** In the books up to the last day, and on no statement so far. */
  outstanding: BookRow[];
  books: number;
  outstandingSum: number;
  ahead: number;
  atBank: number;
  difference: number;
  todo: number;
  /** How far apart the two were on the day it starts: nothing on the statement itself can put that right. */
  startGap: number;
  /** When they were apart: entries shortly before the first statement, one of which may not have been at the bank yet. */
  earlier: BookRow[];
  /** Entries said to have been on their way when the first statement starts. */
  waiting: number[];
  /** The last one of the account: only that one can be opened again. */
  latest: boolean;
}

export async function statementSheet(on: Reader, statementId: number): Promise<Sheet | null> {
  const [s] = await on.select({ s: S, accountId: B.accountId }).from(S).innerJoin(B, eq(B.id, S.bankAccountId)).where(eq(S.id, statementId));
  if (!s) return null;
  // one after the other: inside a transaction they share one connection
  const lines = await on.select().from(L).where(eq(L.statementId, statementId)).orderBy(L.position);
  const [first] = await on.select({ fromOn: S.fromOn, waiting: S.waiting }).from(S).where(eq(S.bankAccountId, s.s.bankAccountId)).orderBy(S.id).limit(1);
  const [last] = await on.select({ id: S.id }).from(S).where(eq(S.bankAccountId, s.s.bankAccountId)).orderBy(desc(S.id)).limit(1);
  const [before] = await on.select({ closing: S.closing }).from(S).where(and(eq(S.bankAccountId, s.s.bankAccountId), sql`${S.id} < ${statementId}`)).orderBy(desc(S.id)).limit(1);
  const [sums] = await rowsOf<{ books: number; ahead: number }>(on, sql`
      SELECT coalesce(sum(l.debit - l.credit) FILTER (WHERE e.date <= ${s.s.toOn}), 0)::float AS books,
        coalesce(sum(l.debit - l.credit) FILTER (WHERE e.date > ${s.s.toOn} AND x.statement_id <= ${statementId}), 0)::float AS ahead
      FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id LEFT JOIN bank_matches m ON m.journal_line_id = l.id LEFT JOIN bank_statement_lines x ON x.id = m.statement_line_id WHERE l.account_id = ${s.accountId}`);
  // what was booked before the first statement is taken as agreed, unless a line of the bank turns out to be it or it is
  // said to have been on its way
  const on1st = !before;
  const waits = new Set(first.waiting);
  const near = await bookRows(on, s.accountId, sql`(x.statement_id = ${statementId} OR ((x.statement_id IS NULL OR x.statement_id > ${statementId}) AND (l.id = ANY(${sql.param(first.waiting)}::int[]) OR e.date BETWEEN ${addDays(first.fromOn < s.s.fromOn ? first.fromOn : s.s.fromOn, on1st ? -60 : -BEFORE)} AND ${addDays(s.s.toOn, AFTER)})))`);
  const outstanding = near.filter((r) => r.statementId !== statementId && (r.date >= first.fromOn || waits.has(r.id)) && r.date <= s.s.toOn);
  const free = near.filter((r) => r.statementId == null && !gone(r));
  const open = lines.filter((l) => !near.some((r) => r.lineId === l.id));
  const found = s.s.status === "open" ? suggest(open.map((l) => ({ id: l.id, date: l.bookedOn, amount: l.amount, text: `${l.description} ${l.reference}` })), free.map((r) => ({ id: r.id, date: r.date, amount: r.amount, text: `${r.who ?? ""} ${r.memo} ${r.reference}` }))) : new Map<number, Suggestion>();
  const sumOf = (list: readonly BookRow[]) => fromMilli(list.reduce((t, r) => t + toMilli(r.amount), 0));
  const books = num(sums.books);
  const ahead = num(sums.ahead);
  const outstandingSum = sumOf(outstanding);
  const hits = new Set([...found.values()].map((x) => x.bookId));
  const early = near.filter((r) => r.date < first.fromOn && (r.statementId === statementId || hits.has(r.id) || waits.has(r.id)));
  const start = before ? before.closing : fromMilli(toMilli(await booksBefore(on, s.accountId, s.s.fromOn)) - toMilli(sumOf(early)));
  return {
    id: s.s.id,
    bankAccountId: s.s.bankAccountId,
    accountId: s.accountId,
    fileName: s.s.fileName,
    fromOn: s.s.fromOn,
    toOn: s.s.toOn,
    opening: s.s.opening,
    closing: s.s.closing,
    status: s.s.status,
    lines: lines.map((l) => {
      const hit = found.get(l.id);
      return { id: l.id, date: l.bookedOn, description: l.description, reference: l.reference, amount: l.amount, matched: near.filter((r) => r.lineId === l.id), suggestion: hit ? { ...hit, row: free.find((r) => r.id === hit.bookId)! } : null };
    }),
    outstanding: outstanding.filter((r) => !gone(r)),
    earlier: on1st && s.s.status === "open" ? free.filter((r) => r.date < first.fromOn && !hits.has(r.id) && !waits.has(r.id)).reverse().slice(0, 30) : [],
    waiting: first.waiting,
    books,
    outstandingSum,
    ahead,
    ...standing({ books, outstanding: outstandingSum, ahead, closing: s.s.closing }),
    todo: open.length,
    startGap: fromMilli(toMilli(s.s.opening) - toMilli(start)),
    latest: last.id === s.s.id,
  };
}

/** Entries a line of the bank could be, closest first: on no statement yet, and found by name, number or amount. */
export async function freeBookRows(on: Reader, accountId: number, near: { date: string; amount: number }, q: string): Promise<BookRow[]> {
  const list = (await bookRows(on, accountId, sql`m.id IS NULL AND e.date BETWEEN ${addDays(near.date, -400)} AND ${addDays(near.date, 60)}`)).filter((r) => !gone(r));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (r: BookRow) => `${r.who ?? ""} ${r.memo} ${r.reference} ${r.number} ${Math.abs(r.amount)} ${r.date}`.toLowerCase();
  const far = (r: BookRow) => Math.abs(Date.parse(r.date) - Date.parse(near.date)) / 86_400_000;
  const same = (r: BookRow) => (toMilli(r.amount) === toMilli(near.amount) ? 0 : Math.sign(r.amount) === Math.sign(near.amount) ? 1 : 2);
  return list
    .filter((r) => words.every((w) => text(r).includes(w.replace(/,/g, ""))))
    .sort((a, b) => same(a) - same(b) || far(a) - far(b))
    .slice(0, 60);
}
