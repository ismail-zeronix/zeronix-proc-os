import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { ChequeStatus } from "@/lib/bank-moves";
import { dubaiToday } from "@/lib/dates";
import { likeOf, type ListState } from "@/lib/list-params";
import { exact } from "@/lib/money";
import { addDays } from "@/lib/quotation";

/** What the Bank and cash pages read. Balances come from the books, never from the documents. */

const rows = async <T>(q: SQL): Promise<T[]> => (await db.execute<T & Record<string, unknown>>(q)).rows as T[];
const num = (v: unknown) => exact(Number(v ?? 0));

export interface MoneyAccount {
  id: number;
  /** Its account in the chart of accounts. */
  accountId: number;
  name: string;
  kind: "bank" | "cash" | "card" | "petty";
  bankName: string;
  accountNumber: string;
  iban: string;
  isDefault: boolean;
  isActive: boolean;
  balance: number;
  /** In and out since the first of this month. */
  monthIn: number;
  monthOut: number;
  lastOn: string | null;
  /** The last day the bank and the books were found to agree, and a statement that is being worked through. */
  agreedTo: string | null;
  openStatement: number | null;
}

/** Every account with what it holds; a switched-off one only while the page asks for it by id. */
export async function moneyAccounts(id?: number): Promise<MoneyAccount[]> {
  const month = `${dubaiToday().slice(0, 7)}-01`;
  const list = await rows<MoneyAccount>(sql`
    SELECT b.id, b.account_id AS "accountId", b.name, b.kind, b.bank_name AS "bankName", b.account_number AS "accountNumber", b.iban, b.is_default AS "isDefault", b.is_active AS "isActive",
      coalesce(sum(l.debit - l.credit), 0)::float AS balance,
      coalesce(sum(l.debit) FILTER (WHERE e.date >= ${month}), 0)::float AS "monthIn",
      coalesce(sum(l.credit) FILTER (WHERE e.date >= ${month}), 0)::float AS "monthOut",
      max(e.date)::text AS "lastOn",
      (SELECT max(s.to_on)::text FROM bank_statements s WHERE s.bank_account_id = b.id AND s.status = 'done') AS "agreedTo",
      (SELECT s.id FROM bank_statements s WHERE s.bank_account_id = b.id AND s.status = 'open') AS "openStatement"
    FROM bank_accounts b
    LEFT JOIN journal_lines l ON l.account_id = b.account_id
    LEFT JOIN journal_entries e ON e.id = l.entry_id
    WHERE ${id ? sql`b.id = ${id}` : sql`b.is_active`}
    GROUP BY b.id ORDER BY array_position(ARRAY['bank', 'card', 'cash', 'petty'], b.kind), b.is_default DESC, b.name`);
  return list.map((a) => ({ ...a, id: Number(a.id), accountId: Number(a.accountId), balance: num(a.balance), monthIn: num(a.monthIn), monthOut: num(a.monthOut), openStatement: a.openStatement == null ? null : Number(a.openStatement) }));
}

export interface Movement {
  id: number;
  entryId: number;
  entryNumber: string;
  date: string;
  memo: string;
  /** The customer or supplier on the other side, when there is one. */
  who: string | null;
  sourceType: string;
  sourceId: number | null;
  in: number;
  out: number;
  /** What the account held after it. */
  balance: number;
  /** Undone later, or itself the undoing of another entry. */
  undone: boolean;
}

export const MOVEMENT_SORTS = ["date"] as const;

/** Who is on the other side of entry `e` (its line `l`): the customer, the supplier, or the name an expense was paid to. */
export const bookedWho = sql`coalesce((SELECT c.name FROM journal_lines o JOIN contacts c ON c.id = o.party_id WHERE o.entry_id = l.entry_id AND o.party_id IS NOT NULL ORDER BY o.line_no LIMIT 1),
  CASE WHEN e.source_type = 'expense' THEN (SELECT coalesce(c.name, b.paid_to) FROM bills b LEFT JOIN contacts c ON c.id = b.supplier_id WHERE b.id = e.source_id) END,
  CASE WHEN e.source_type = 'cheque' THEN (SELECT c.name FROM cheques q LEFT JOIN payments p ON p.id = q.payment_id LEFT JOIN supplier_payments v ON v.id = q.supplier_payment_id JOIN contacts c ON c.id = coalesce(p.company_id, v.supplier_id) WHERE q.id = e.source_id) END)`;

/** What went through one account, with the balance after each line (worked out over all of them, whatever is searched). */
export async function accountMovements(accountId: number, list: Pick<ListState, "q" | "dir" | "size" | "offset">, from?: string, to?: string): Promise<{ rows: Movement[]; total: number; in: number; out: number }> {
  const like = likeOf(list.q);
  const filter = sql`TRUE
    ${from ? sql`AND x.date >= ${from}` : sql``}
    ${to ? sql`AND x.date <= ${to}` : sql``}
    ${list.q ? sql`AND (x.memo ILIKE ${like} OR x.who ILIKE ${like} OR x.number ILIKE ${like} OR x.description ILIKE ${like} OR x.debit::text LIKE ${like} OR x.credit::text LIKE ${like})` : sql``}`;
  // the balance needs every line; the name of the other side is looked up for all of them only when it is searched
  const base = sql`WITH x AS (
    SELECT l.id, l.entry_id, l.line_no, e.number, e.date, e.memo, e.source_type, e.source_id, l.description, l.debit, l.credit,
      sum(l.debit - l.credit) OVER (ORDER BY e.date, e.id, l.line_no) AS balance, e.reversal_of_id
      ${list.q ? sql`, ${bookedWho} AS who` : sql``}
    FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
    WHERE l.account_id = ${accountId})`;
  const dir = list.dir === "asc" ? "ASC" : "DESC";
  const order = (t: "x" | "l") => sql.raw(`${t}.date ${dir}, ${t}.entry_id ${dir}, ${t}.line_no ${dir}`);
  const [page, [sum]] = await Promise.all([
    rows<Movement & { debit: number; credit: number }>(sql`${base}
      SELECT l.id, l.entry_id AS "entryId", l.number AS "entryNumber", l.date::text AS date, l.memo, ${bookedWho} AS who, l.source_type AS "sourceType", l.source_id AS "sourceId", l.debit::float AS "in", l.credit::float AS "out", l.balance::float AS balance,
        (l.reversal_of_id IS NOT NULL OR EXISTS (SELECT 1 FROM journal_entries r WHERE r.reversal_of_id = l.entry_id)) AS undone
      FROM (SELECT x.* FROM x WHERE ${filter} ORDER BY ${order("x")} LIMIT ${list.size} OFFSET ${list.offset}) l JOIN journal_entries e ON e.id = l.entry_id ORDER BY ${order("l")}`),
    rows<{ n: number; i: number; o: number }>(sql`${base} SELECT count(*)::int AS n, coalesce(sum(x.debit), 0)::float AS i, coalesce(sum(x.credit), 0)::float AS o FROM x WHERE ${filter}`),
  ]);
  return {
    rows: page.map((r) => ({ ...r, id: Number(r.id), entryId: Number(r.entryId), sourceId: r.sourceId == null ? null : Number(r.sourceId), in: num(r.in), out: num(r.out), balance: num(r.balance) })),
    total: Number(sum.n),
    in: num(sum.i),
    out: num(sum.o),
  };
}

/* ---------- cheques ---------- */

export interface ChequeRow {
  id: number;
  direction: "in" | "out";
  number: string;
  /** The customer's bank, or the account of ours it is drawn on or went into. */
  bank: string;
  account: string | null;
  dueOn: string;
  amount: number;
  status: ChequeStatus;
  clearedOn: string | null;
  returnedOn: string | null;
  returnReason: string;
  who: string;
  contactId: number;
  /** The receipt or voucher it came with. */
  paymentId: number;
  payment: string;
  paidOn: string;
}

export type ChequeView = "in" | "out" | "done" | "returned" | "all";
export const CHEQUE_VIEWS: readonly { key: ChequeView; label: string }[] = [
  { key: "in", label: "In hand" },
  { key: "out", label: "We gave" },
  { key: "done", label: "At the bank" },
  { key: "returned", label: "Returned" },
  { key: "all", label: "All" },
];
const VIEW: Record<ChequeView, SQL> = {
  in: sql`q.direction = 'in' AND q.status = 'held'`,
  out: sql`q.direction = 'out' AND q.status = 'held'`,
  done: sql`q.status = 'cleared'`,
  returned: sql`q.status = 'returned'`,
  all: sql`TRUE`,
};
export const CHEQUE_SORTS = ["due", "amount", "who", "number"] as const;

const FROM = sql`FROM cheques q
  LEFT JOIN payments p ON p.id = q.payment_id LEFT JOIN supplier_payments v ON v.id = q.supplier_payment_id
  JOIN contacts c ON c.id = coalesce(p.company_id, v.supplier_id) LEFT JOIN bank_accounts b ON b.id = q.bank_account_id`;

export async function chequePage(view: ChequeView, list: ListState): Promise<{ rows: ChequeRow[]; total: number; tiles: Record<ChequeView, { n: number; amount: number }>; due: { in: number; out: number } }> {
  const by = { due: sql`q.due_on`, amount: sql`q.amount`, who: sql`lower(c.name)`, number: sql`q.number` }[list.sort] ?? sql`q.due_on`;
  const dir = list.dir === "asc" ? sql`ASC` : sql`DESC`;
  const like = likeOf(list.q);
  const search = list.q ? sql`AND (q.number ILIKE ${like} OR c.name ILIKE ${like} OR coalesce(p.number, v.number) ILIKE ${like} OR q.amount::text LIKE ${like})` : sql``;
  const today = dubaiToday();
  const tile = (k: ChequeView) => sql`count(*) FILTER (WHERE ${VIEW[k]})::int AS ${sql.raw(`"${k}N"`)}, coalesce(sum(q.amount) FILTER (WHERE ${VIEW[k]}), 0)::float AS ${sql.raw(`"${k}A"`)}`;
  const [page, [n], [t]] = await Promise.all([
    rows<ChequeRow>(sql`
      SELECT q.id, q.direction, q.number, q.bank, b.name AS account, q.due_on::text AS "dueOn", q.amount::float AS amount, q.status, q.cleared_on::text AS "clearedOn", q.returned_on::text AS "returnedOn", q.return_reason AS "returnReason",
        c.name AS who, c.id AS "contactId", coalesce(p.id, v.id) AS "paymentId", coalesce(p.number, v.number) AS payment, coalesce(p.paid_on, v.paid_on)::text AS "paidOn"
      ${FROM} WHERE ${VIEW[view]} ${search} ORDER BY ${by} ${dir}, q.id ${dir} LIMIT ${list.size} OFFSET ${list.offset}`),
    rows<{ n: number }>(sql`SELECT count(*)::int AS n ${FROM} WHERE ${VIEW[view]} ${search}`),
    rows<Record<string, number>>(sql`SELECT ${sql.join(CHEQUE_VIEWS.map((x) => tile(x.key)), sql`, `)},
      count(*) FILTER (WHERE ${VIEW.in} AND q.due_on <= ${today})::int AS "dueIn", count(*) FILTER (WHERE ${VIEW.out} AND q.due_on <= ${today})::int AS "dueOut" FROM cheques q`),
  ]);
  return {
    rows: page.map((r) => ({ ...r, id: Number(r.id), contactId: Number(r.contactId), paymentId: Number(r.paymentId), amount: num(r.amount) })),
    total: Number(n.n),
    tiles: Object.fromEntries(CHEQUE_VIEWS.map((x) => [x.key, { n: Number(t[`${x.key}N`]), amount: num(t[`${x.key}A`]) }])) as Record<ChequeView, { n: number; amount: number }>,
    due: { in: Number(t.dueIn), out: Number(t.dueOut) },
  };
}

/** Cheques still held, both ways: how much, and what is due within a week (the side block of Bank and cash). */
export async function heldCheques(): Promise<{ direction: "in" | "out"; n: number; amount: number; due: number; soon: number }[]> {
  const today = dubaiToday();
  const r = await rows<{ direction: "in" | "out"; n: number; amount: number; due: number; soon: number }>(sql`
    SELECT d.direction, count(q.id)::int AS n, coalesce(sum(q.amount), 0)::float AS amount, count(q.id) FILTER (WHERE q.due_on <= ${today})::int AS due,
      coalesce(sum(q.amount) FILTER (WHERE q.due_on <= ${addDays(today, 7)}), 0)::float AS soon
    FROM (VALUES ('in'), ('out')) d(direction) LEFT JOIN cheques q ON q.direction = d.direction AND q.status = 'held' GROUP BY 1 ORDER BY 1`);
  return r.map((x) => ({ ...x, amount: num(x.amount), soon: num(x.soon) }));
}

/** Cheques to act on today, for the menu and the home: `name` and `pos`. */
export const dueCheques = (today: string) => sql`SELECT c.name, q.due_on AS pos ${FROM} WHERE q.status = 'held' AND q.due_on <= ${today}::date`;
