import "server-only";
import { and, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { longDay, money } from "@/lib/quotation";

/** How far apart two invoices or receipts of the same amount still look like one entered twice. */
export const TWIN_DAYS = { invoice: 7, receipt: 3 } as const;

/**
 * This customer, and the ones that look like the same firm saved again: one name begins with the other ("AL LAVISHA
 * COMPUTER" and "AL LAVISHA COMPUTERS TRADING L.L.C"), or the TRN or phone is the same.
 */
async function sameFirm(companyId: number): Promise<number[]> {
  const c = schema.companies;
  const [me] = await db.select({ name: c.nameNorm, trn: c.trn, phone: c.phoneE164 }).from(c).where(eq(c.id, companyId));
  if (!me) return [];
  const rows = await db
    .select({ id: c.id })
    .from(c)
    .where(
      or(
        eq(c.id, companyId),
        me.name.length >= 8 ? or(sql`starts_with(${c.nameNorm}, ${me.name})`, sql`(length(${c.nameNorm}) >= 8 AND starts_with(${me.name}, ${c.nameNorm}))`) : undefined,
        me.trn ? eq(c.trn, me.trn) : undefined,
        me.phone ? eq(c.phoneE164, me.phone) : undefined,
      ),
    );
  return rows.map((r) => r.id);
}

/**
 * An invoice or receipt about to be saved that looks like one already there: the same customer (or the same firm under
 * another name), the same amount, days apart. Returns what to ask in words, or null. It only warns: two equal sales in
 * a week do happen.
 */
export async function findTwin(p: { kind: "invoice" | "receipt"; companyId: number; amount: number; date: string }): Promise<string | null> {
  const ids = await sameFirm(p.companyId);
  if (!ids.length) return null;
  const days = TWIN_DAYS[p.kind];
  const from = sql`${p.date}::date - ${days}::int`;
  const to = sql`${p.date}::date + ${days}::int`;
  if (p.kind === "invoice") {
    const i = schema.invoices;
    const [x] = await db
      .select({ number: i.number, name: i.customerName, date: i.issueDate })
      .from(i)
      .where(and(inArray(i.companyId, ids), ne(i.status, "cancelled"), eq(i.total, p.amount), gte(i.issueDate, from), lte(i.issueDate, to)))
      .orderBy(sql`${i.id} DESC`)
      .limit(1);
    return x ? `${x.number} of ${longDay(x.date)} is also ${money(p.amount)}, to ${x.name}.` : null;
  }
  const r = schema.payments;
  const [x] = await db
    .select({ number: r.number, name: schema.companies.name, date: r.paidOn })
    .from(r)
    .innerJoin(schema.companies, eq(schema.companies.id, r.companyId))
    .where(and(inArray(r.companyId, ids), isNull(r.voidedAt), eq(r.amount, p.amount), gte(r.paidOn, from), lte(r.paidOn, to)))
    .orderBy(sql`${r.id} DESC`)
    .limit(1);
  return x ? `${x.number} of ${longDay(x.date)} is also ${money(p.amount)}, from ${x.name}.` : null;
}
