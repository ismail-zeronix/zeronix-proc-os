import "server-only";
import { desc, eq, ilike, like, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { dubaiToday } from "@/lib/dates";
import { formatNumber, formatProblem, seqOf, stemOf, type NumberFormat } from "@/lib/doc-number-format";
import { fiscalYearOf } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { numberDef, NUMBERS, type NumberKey, type NumberSeries } from "@/modules";

/**
 * Document numbers. Every document has its own line in Settings › Numbers: the format is in doc_series (no row = the
 * usual one from src/modules), the running number in doc_counters. takeNumber() is the only way to get one.
 */

/** Where each document keeps its number: how a number that is already used is found. */
const WHERE: Record<NumberKey, { table: PgTable; number: PgColumn; id: PgColumn; anyCase?: boolean }> = {
  quote: { table: schema.quotes, number: schema.quotes.number, id: schema.quotes.id },
  order: { table: schema.salesOrders, number: schema.salesOrders.number, id: schema.salesOrders.id },
  delivery: { table: schema.salesOrders, number: schema.salesOrders.dnNumber, id: schema.salesOrders.id },
  invoice: { table: schema.invoices, number: schema.invoices.number, id: schema.invoices.id },
  credit_note: { table: schema.creditNotes, number: schema.creditNotes.number, id: schema.creditNotes.id },
  receipt: { table: schema.payments, number: schema.payments.number, id: schema.payments.id },
  refund: { table: schema.advanceRefunds, number: schema.advanceRefunds.number, id: schema.advanceRefunds.id },
  purchase_order: { table: schema.purchaseOrders, number: schema.purchaseOrders.number, id: schema.purchaseOrders.id },
  bill: { table: schema.bills, number: schema.bills.number, id: schema.bills.id },
  debit_note: { table: schema.debitNotes, number: schema.debitNotes.number, id: schema.debitNotes.id },
  payout: { table: schema.supplierPayments, number: schema.supplierPayments.number, id: schema.supplierPayments.id },
  bank_move: { table: schema.bankMoves, number: schema.bankMoves.number, id: schema.bankMoves.id },
  journal: { table: schema.journalEntries, number: schema.journalEntries.number, id: schema.journalEntries.id },
  item: { table: schema.items, number: schema.items.sku, id: schema.items.id, anyCase: true },
  adjustment: { table: schema.stockAdjustments, number: schema.stockAdjustments.number, id: schema.stockAdjustments.id },
  project: { table: schema.projects, number: schema.projects.number, id: schema.projects.id },
};

interface Series {
  def: NumberSeries;
  format: NumberFormat;
  /** The company's financial year the day falls in. */
  fiscalYear: number;
  /** The counter it runs on: the financial year when it starts again each year, else 0. */
  period: number;
}

const FORMATS = schema.docSeries;

async function seriesOn(tx: Tx | typeof db, key: NumberKey, date: string): Promise<Series> {
  const [o] = await tx
    .select({ start: schema.organizations.fiscalYearStartMonth, prefix: FORMATS.prefix, year: FORMATS.year, digits: FORMATS.digits, yearly: FORMATS.yearly })
    .from(schema.organizations)
    .leftJoin(FORMATS, sql`${FORMATS.organizationId} = ${schema.organizations.id} AND ${FORMATS.key} = ${key}`)
    .where(sql`${schema.organizations.id} = current_setting('app.org_id')::int`);
  if (!o) throw new Error("No organisation for a document number");
  const def = numberDef(key);
  const format: NumberFormat = o.prefix === null ? { prefix: def.prefix, year: def.year, digits: def.digits, yearly: def.yearly } : { prefix: o.prefix, year: o.year!, digits: o.digits!, yearly: o.yearly! };
  const fiscalYear = fiscalYearOf(date, o.start);
  return { def, format, fiscalYear, period: format.yearly ? fiscalYear : 0 };
}

/** The first number from `from` on that no document has yet. */
async function firstFree(tx: Tx | typeof db, s: Series, from: number): Promise<number> {
  const { table, number, anyCase } = WHERE[s.def.key];
  const at = (n: number) => formatNumber(s.format, s.fiscalYear, n);
  const [hit] = await tx.select({ n: number }).from(table).where(anyCase ? sql`lower(${number}) = lower(${at(from)})` : eq(number, at(from))).limit(1);
  if (!hit) return from;
  const stem = stemOf(s.format, s.fiscalYear).replace(/[\\%_]/g, "\\$&");
  const used = new Set((await tx.select({ n: number }).from(table).where(anyCase ? ilike(number, `${stem}%`) : like(number, `${stem}%`))).map((r) => (r.n as string).toLowerCase()));
  let n = from + 1;
  while (used.has(at(n).toLowerCase())) n++;
  return n;
}

/**
 * The next number of a document dated `date`. Call it inside the transaction that saves the document: the counter row is
 * locked, so two people saving at the same moment wait for each other, and a save that fails gives the number back. A
 * number somebody already used is passed over, so numbering never stops a sale.
 */
export async function takeNumber(tx: Tx, key: NumberKey, date: string): Promise<string> {
  const s = await seriesOn(tx, key, date);
  const C = schema.docCounters;
  const [row] = await tx
    .insert(C)
    .values({ key, period: s.period, nextNumber: 2 })
    .onConflictDoUpdate({ target: [C.organizationId, C.key, C.period], set: { nextNumber: sql`${C.nextNumber} + 1`, updatedAt: new Date() } })
    .returning({ next: C.nextNumber });
  const n = await firstFree(tx, s, row.next - 1);
  if (n !== row.next - 1) await tx.update(C).set({ nextNumber: n + 1 }).where(sql`${C.key} = ${key} AND ${C.period} = ${s.period}`);
  return formatNumber(s.format, s.fiscalYear, n);
}

/** Would a number of this series look the same on both days? Not when it carries the financial year, or starts again each year, and the days are in different years. */
export async function sameNumberYear(tx: Tx, key: NumberKey, a: string, b: string): Promise<boolean> {
  const [x, y] = [await seriesOn(tx, key, a), await seriesOn(tx, key, b)];
  return x.fiscalYear === y.fiscalYear || (!x.format.yearly && stemOf(x.format, x.fiscalYear) === stemOf(y.format, y.fiscalYear));
}

async function nextOf(tx: Tx | typeof db, s: Series): Promise<number> {
  const C = schema.docCounters;
  const [c] = await tx.select({ n: C.nextNumber }).from(C).where(sql`${C.key} = ${s.def.key} AND ${C.period} = ${s.period}`);
  return firstFree(tx, s, c?.n ?? 1);
}

/** What the next number would be today, without taking it (forms show it). */
export async function peekNumber(key: NumberKey): Promise<string> {
  const s = await seriesOn(db, key, dubaiToday());
  return formatNumber(s.format, s.fiscalYear, await nextOf(db, s));
}

export interface SeriesRow extends NumberFormat {
  key: NumberKey;
  label: string;
  tax: boolean;
  feature?: string;
  next: number;
  /** The financial year of today, as it is written in the number. */
  fiscalYear: number;
  /** The last number given, or null. */
  last: string | null;
}

/** Every document's numbering, for Settings › Numbers. */
export async function listSeries(): Promise<SeriesRow[]> {
  const today = dubaiToday();
  return Promise.all(
    NUMBERS.map(async (def) => {
      const s = await seriesOn(db, def.key, today);
      const { table, number, id } = WHERE[def.key];
      const [last] = await db.select({ n: number }).from(table).where(sql`${number} IS NOT NULL`).orderBy(desc(id)).limit(1);
      return { key: def.key, label: def.label, tax: !!def.tax, feature: def.feature, ...s.format, next: await nextOf(db, s), fiscalYear: s.fiscalYear, last: (last?.n as string | undefined) ?? null };
    }),
  );
}

export interface SeriesInput extends NumberFormat {
  next: number;
  /** Why numbers are skipped on a tax paper. */
  reason?: string;
}

/**
 * Changes how the next documents are numbered; papers already issued keep theirs. Refused only when it would be wrong: a
 * number already used, or a yearly restart without the year. Skipping ahead on a tax paper needs a reason.
 */
export async function saveSeries(tx: Tx, key: NumberKey, input: SeriesInput, by: { id: number }): Promise<{ next: string }> {
  const bad = formatProblem(input);
  if (bad) throw new UserError(bad);
  if (!Number.isInteger(input.next) || input.next < 1 || input.next > 99_999_999) throw new UserError("The next number must be between 1 and 99,999,999.");
  const today = dubaiToday();
  const C = schema.docCounters;
  const old = await seriesOn(tx, key, today);
  const oldNext = await nextOf(tx, old);
  const format: NumberFormat = { prefix: input.prefix, year: input.year, digits: input.digits, yearly: input.yearly };
  const now: Series = { ...old, format, period: format.yearly ? old.fiscalYear : 0 };
  const number = formatNumber(format, now.fiscalYear, input.next);
  const free = await firstFree(tx, now, input.next);
  if (free !== input.next) throw new UserError(`${number} is already used. The next free number is ${free}.`);
  const sameStem = stemOf(format, now.fiscalYear) === stemOf(old.format, old.fiscalYear);
  const reason = (input.reason ?? "").trim();
  if (old.def.tax && sameStem && input.next > oldNext && reason.length < 3) throw new UserError(`This skips ${input.next - oldNext} number${input.next - oldNext === 1 ? "" : "s"}. An auditor will ask about the gap, so say why.`);
  await tx
    .insert(FORMATS)
    .values({ key, ...format, updatedBy: by.id })
    .onConflictDoUpdate({ target: [FORMATS.organizationId, FORMATS.key], set: { ...format, updatedAt: new Date(), updatedBy: by.id } });
  await tx
    .insert(C)
    .values({ key, period: now.period, nextNumber: input.next })
    .onConflictDoUpdate({ target: [C.organizationId, C.key, C.period], set: { nextNumber: input.next, updatedAt: new Date() } });
  await audit(tx, {
    userId: by.id,
    action: "settings.numbers",
    entity: "settings",
    summary: `${old.def.label}: the next number is ${number}${reason ? ` (${reason})` : ""}`,
    before: { ...old.format, next: oldNext },
    after: { ...format, next: input.next, ...(reason ? { reason } : {}) },
  });
  return { next: number };
}

/** The running number of a document number written in today's format (imports carry on after the highest one). */
export async function highestUsed(key: NumberKey): Promise<number> {
  const s = await seriesOn(db, key, dubaiToday());
  const { table, number } = WHERE[key];
  const rows = await db.select({ n: number }).from(table).where(sql`${number} IS NOT NULL`);
  return rows.reduce((m, r) => Math.max(m, seqOf(s.format, s.fiscalYear, r.n as string) ?? 0), 0);
}
