import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, isNull, sql, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Owner } from "@/lib/company-owners";
import { dubaiToday } from "@/lib/dates";
import { peekNumber } from "@/lib/doc-numbers";
import { buildStatement, invoiceState, type InvoiceState } from "@/lib/invoicing";
import { paidByInvoice } from "@/lib/orders-data";
import { likeOf, type ListState } from "@/lib/list-params";
import { arDay } from "@/lib/paper-words";
import { lineTotal, longDay } from "@/lib/quotation";
import { exact } from "@/lib/money";
import { printedBank } from "@/lib/printed-bank";
import { getSettings } from "@/lib/settings";
import { companyVisible, dealVisible, invoiceVisible, quoteVisible, type Viewer } from "@/lib/auth/visibility";
import { companyBook, companyVat } from "@/lib/org";

export interface InvoiceRow {
  id: number;
  number: string;
  companyId: number;
  customerName: string;
  orderId: number | null;
  kind: "sale" | "opening";
  dealId: number | null;
  issueDate: string;
  dueDate: string;
  termsDays: number;
  total: number;
  /** Given back by credit notes, with VAT. */
  creditedTotal: number;
  status: string;
  ownerName: string | null;
  state: InvoiceState;
}

/** Every invoice with today's state (paid, part paid, due, overdue, cancelled), newest first. With `v`: only what they may see. */
export async function listInvoices(opts: { companyId?: number; v?: Viewer } = {}): Promise<InvoiceRow[]> {
  const rows = await db
    .select({
      id: schema.invoices.id,
      number: schema.invoices.number,
      companyId: schema.invoices.companyId,
      customerName: schema.invoices.customerName,
      orderId: schema.invoices.orderId,
      dealId: schema.invoices.dealId,
      kind: schema.invoices.kind,
      issueDate: schema.invoices.issueDate,
      dueDate: schema.invoices.dueDate,
      termsDays: schema.invoices.termsDays,
      total: schema.invoices.total,
      creditedTotal: schema.invoices.creditedTotal,
      status: schema.invoices.status,
      ownerName: schema.users.name,
    })
    .from(schema.invoices)
    .leftJoin(schema.deals, eq(schema.deals.id, schema.invoices.dealId))
    .leftJoin(schema.users, eq(schema.users.id, schema.deals.ownerId))
    .where(and(opts.companyId ? eq(schema.invoices.companyId, opts.companyId) : undefined, opts.v && !opts.v.seesAll ? invoiceVisible(opts.v, schema.invoices.id) : undefined))
    .orderBy(desc(schema.invoices.issueDate), desc(schema.invoices.id));
  const paid = await paidByInvoice(rows.map((r) => r.id));
  const today = dubaiToday();
  return rows.map((r) => ({ ...r, state: invoiceState(r, paid.get(r.id) ?? 0, today) }));
}

const INVOICE_SORTS: Record<string, string> = { date: '"issueDate"', number: "number", customer: '"customerName"', due: '"dueDate"', total: "total", owed: "owed" };
export const INVOICE_SORT_KEYS = Object.keys(INVOICE_SORTS);
const INVOICE_VIEWS: Record<string, string[]> = { open: ["unpaid", "part", "overdue"], overdue: ["overdue"], paid: ["paid"], cancelled: ["cancelled"] };

/** One page of invoices for the list: filtered and sorted in the database, with how many are in each state. */
export async function invoicePage(view: string, l: ListState, v: Viewer): Promise<{ rows: InvoiceRow[]; total: number; counts: Record<string, number>; amounts: Record<string, number> }> {
  const today = dubaiToday();
  const base = sql`
    SELECT i.id, i.number, i.company_id AS "companyId", i.customer_name AS "customerName", i.order_id AS "orderId", i.kind, i.deal_id AS "dealId",
      i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate", i.terms_days AS "termsDays", i.total::float AS total, i.credited_total::float AS "creditedTotal", i.status, u.name AS "ownerName",
      coalesce(p.paid, 0)::float AS paid,
      CASE WHEN i.status = 'cancelled' THEN 0 ELSE greatest(0, i.total - i.credited_total - coalesce(p.paid, 0)) END::float AS owed,
      CASE WHEN i.status = 'cancelled' THEN 'cancelled' WHEN i.total - i.credited_total - coalesce(p.paid, 0) <= 0 THEN 'paid' WHEN i.due_date < ${today} THEN 'overdue' WHEN coalesce(p.paid, 0) > 0 THEN 'part' ELSE 'unpaid' END AS state
    FROM invoices i
    LEFT JOIN (SELECT invoice_id, sum(amount) AS paid FROM payment_allocations WHERE voided_at IS NULL GROUP BY 1) p ON p.invoice_id = i.id
    LEFT JOIN deals d ON d.id = i.deal_id
    LEFT JOIN users u ON u.id = d.owner_id
    WHERE ${invoiceVisible(v, sql`i.id`)}
    ${l.q ? sql`AND (i.number ILIKE ${likeOf(l.q)} OR i.customer_name ILIKE ${likeOf(l.q)} OR i.customer_ref ILIKE ${likeOf(l.q)})` : sql``}`;
  const states = INVOICE_VIEWS[view];
  const where = states ? sql`WHERE x.state IN (${sql.join(states.map((s) => sql`${s}`), sql`, `)})` : sql``;
  const order = sql.raw(`${INVOICE_SORTS[l.sort] ?? '"issueDate"'} ${l.dir === "asc" ? "ASC" : "DESC"}, id DESC`);
  type Raw = Omit<InvoiceRow, "state"> & { paid: number; owed: number; state: string };
  const [page, groups] = await Promise.all([
    db.execute<Raw>(sql`SELECT * FROM (${base}) x ${where} ORDER BY ${order} LIMIT ${l.size} OFFSET ${l.offset}`),
    db.execute<{ state: string; n: number; owed: number; net: number }>(sql`SELECT x.state, count(*)::int AS n, coalesce(sum(x.owed), 0)::float AS owed, coalesce(sum(x.total - x."creditedTotal"), 0)::float AS net FROM (${base}) x GROUP BY 1`),
  ]);
  const by = new Map(groups.rows.map((g) => [g.state, Number(g.n)]));
  const sumOf = (list: string[], k: "owed" | "net") => exact(groups.rows.filter((g) => list.includes(g.state)).reduce((s, g) => s + Number(g[k]), 0));
  const inStates = (list: string[]) => list.reduce((s, k) => s + (by.get(k) ?? 0), 0);
  const all = [...by.values()].reduce((s, n) => s + n, 0);
  const counts = { all, ...Object.fromEntries(Object.entries(INVOICE_VIEWS).map(([k, v]) => [k, inStates(v)])) };
  return {
    rows: page.rows.map((r) => ({ ...r, id: Number(r.id), state: invoiceState(r, r.paid, today) })),
    total: states ? inStates(states) : all,
    counts,
    // what is owed in the open views, what was sold in the others
    amounts: { open: sumOf(INVOICE_VIEWS.open, "owed"), overdue: sumOf(INVOICE_VIEWS.overdue, "owed"), paid: sumOf(["paid"], "net"), all: sumOf(["unpaid", "part", "overdue", "paid"], "net") },
  };
}

/** One document a receipt or voucher paid: how much of it, the total, and what was still open right after. */
export type PaidDocument = {
  id: number;
  number: string;
  amount: number;
  total: number;
  balanceAfter: number;
};

/** The invoice page: invoice, lines, money set against it (also voided or taken off), the credit note if cancelled, and the order. */
export const getInvoice = cache(getInvoiceUncached);

async function getInvoiceUncached(id: number) {
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv) return null;
  const [items, pays, creditRows, creditItems, [order], [company], author] = await Promise.all([
    db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id)),
    db
      .select({
        id: schema.payments.id,
        allocationId: schema.paymentAllocations.id,
        number: schema.payments.number,
        paidOn: schema.payments.paidOn,
        appliedOn: schema.paymentAllocations.appliedOn,
        amount: schema.paymentAllocations.amount,
        receiptTotal: schema.payments.amount,
        method: schema.payments.method,
        reference: schema.payments.reference,
        notes: schema.payments.notes,
        voidedAt: schema.paymentAllocations.voidedAt,
        paymentVoided: schema.payments.voidedAt,
        voidReason: schema.payments.voidReason,
        byName: schema.users.name,
      })
      .from(schema.paymentAllocations)
      .innerJoin(schema.payments, eq(schema.payments.id, schema.paymentAllocations.paymentId))
      .leftJoin(schema.users, eq(schema.users.id, schema.payments.createdBy))
      .where(eq(schema.paymentAllocations.invoiceId, id))
      .orderBy(asc(schema.paymentAllocations.appliedOn), asc(schema.paymentAllocations.id)),
    db.select().from(schema.creditNotes).where(eq(schema.creditNotes.invoiceId, id)).orderBy(schema.creditNotes.id),
    db
      .select({ item: schema.creditNoteItems })
      .from(schema.creditNoteItems)
      .innerJoin(schema.creditNotes, eq(schema.creditNotes.id, schema.creditNoteItems.creditNoteId))
      .where(eq(schema.creditNotes.invoiceId, id))
      .orderBy(schema.creditNoteItems.position, schema.creditNoteItems.id),
    // an opening invoice (carried from Zoho) has no order
    inv.orderId
      ? db
          .select({ id: schema.salesOrders.id, number: schema.salesOrders.number, dnNumber: schema.salesOrders.dnNumber, dealId: schema.salesOrders.dealId })
          .from(schema.salesOrders)
          .where(eq(schema.salesOrders.id, inv.orderId))
      : Promise.resolve([]),
    db.select({ phone: schema.contacts.phone, nameAr: schema.contacts.nameAr, paperLang: schema.contacts.paperLang }).from(schema.contacts).where(eq(schema.contacts.id, inv.companyId)),
    inv.createdBy ? db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, inv.createdBy)).then((r) => r[0] ?? null) : Promise.resolve(null),
  ]);
  const paid = exact(pays.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amount, 0));
  const dp = (await companyBook()).decimals;
  const noteLines = creditItems.map((c) => c.item);
  const credits = creditRows.map((c) => ({ ...c, items: noteLines.filter((l) => l.creditNoteId === c.id) }));
  // what each line still has to give back
  const lines = items.map((i) => ({ ...i, left: exact(lineTotal(i, dp) - noteLines.filter((l) => l.invoiceItemId === i.id).reduce((s, l) => s + lineTotal(l, dp), 0)) }));
  return { ...inv, items, lines, payments: pays, credits, order, companyPhone: company?.phone ?? "", companyNameAr: company?.nameAr ?? "", paperLang: company?.paperLang ?? "", author, state: invoiceState(inv, paid, dubaiToday()) };
}

/** The invoices a receipt paid. A voided receipt keeps showing what it had paid when it was voided. */
const receiptDocuments = sql<{ id: number; number: string; amount: number }[]>`(
  SELECT coalesce(json_agg(json_build_object('id', i.id, 'number', i.number, 'amount', a.amount::float) ORDER BY a.id), '[]'::json)
  FROM payment_allocations a JOIN invoices i ON i.id = a.invoice_id
  WHERE a.payment_id = payments.id AND (a.voided_at IS NULL OR a.voided_at = payments.voided_at)
)`;

/** Money received belongs to its customer: whoever may see the customer. */
const seenBy = (v?: Viewer) => (v && !v.seesAll ? companyVisible(v, schema.payments.companyId) : undefined);
const paymentSearch = (q?: string) =>
  q ? or(ilike(schema.payments.number, likeOf(q)), ilike(schema.contacts.name, likeOf(q)), ilike(schema.payments.reference, likeOf(q))) : undefined;

/** Receipts, newest first, with the invoices each paid and what is left of it as an advance. */
export async function listPayments(opts: { limit?: number; offset?: number; companyId?: number; q?: string; sort?: "date" | "amount" | "number" | "customer"; dir?: "asc" | "desc"; v?: Viewer } = {}) {
  const by = { date: schema.payments.paidOn, amount: schema.payments.amount, number: schema.payments.number, customer: schema.contacts.name }[opts.sort ?? "date"];
  const rows = await db
    .select({
      id: schema.payments.id,
      number: schema.payments.number,
      paidOn: schema.payments.paidOn,
      amount: schema.payments.amount,
      method: schema.payments.method,
      reference: schema.payments.reference,
      voidedAt: schema.payments.voidedAt,
      companyId: schema.payments.companyId,
      customerName: schema.contacts.name,
      byName: schema.users.name,
      documents: receiptDocuments,
    })
    .from(schema.payments)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.payments.companyId))
    .leftJoin(schema.users, eq(schema.users.id, schema.payments.createdBy))
    .where(and(opts.companyId ? eq(schema.payments.companyId, opts.companyId) : undefined, paymentSearch(opts.q), seenBy(opts.v)))
    .orderBy(opts.dir === "asc" ? asc(by) : desc(by), desc(schema.payments.id))
    .limit(opts.limit ?? 500)
    .offset(opts.offset ?? 0);
  return rows.map((r) => ({ ...r, advance: r.voidedAt ? 0 : exact(r.amount - r.documents.reduce((s, d) => s + d.amount, 0)) }));
}

/** How many receipts there are, and what came in (voided ones left out), for the list's heading. */
export async function paymentTotals(q?: string, v?: Viewer) {
  const [r] = await db
    .select({
      n: sql<number>`count(*)::int`,
      live: sql<number>`count(*) FILTER (WHERE ${schema.payments.voidedAt} IS NULL)::int`,
      cash: sql<number>`coalesce(sum(${schema.payments.amount}) FILTER (WHERE ${schema.payments.voidedAt} IS NULL AND ${schema.payments.method} = 'cash'), 0)::float`,
      bank: sql<number>`coalesce(sum(${schema.payments.amount}) FILTER (WHERE ${schema.payments.voidedAt} IS NULL AND ${schema.payments.method} NOT IN ('cash', 'cheque')), 0)::float`,
      cheque: sql<number>`coalesce(sum(${schema.payments.amount}) FILTER (WHERE ${schema.payments.voidedAt} IS NULL AND ${schema.payments.method} = 'cheque'), 0)::float`,
    })
    .from(schema.payments)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.payments.companyId))
    .where(and(paymentSearch(q), seenBy(v)));
  return r;
}

/** One receipt with what the receipt voucher prints: each invoice it paid, what that invoice still owed right after, and the advance. */
export async function getPayment(id: number) {
  const [p] = await db
    .select({
      id: schema.payments.id,
      number: schema.payments.number,
      paidOn: schema.payments.paidOn,
      amount: schema.payments.amount,
      method: schema.payments.method,
      reference: schema.payments.reference,
      notes: schema.payments.notes,
      voidedAt: schema.payments.voidedAt,
      voidReason: schema.payments.voidReason,
      sellerSnapshot: schema.payments.sellerSnapshot,
      companyId: schema.payments.companyId,
      customerName: schema.contacts.name,
      customerNameAr: schema.contacts.nameAr,
      paperLang: schema.contacts.paperLang,
      customerTrn: schema.contacts.taxNumber,
      byName: schema.users.name,
    })
    .from(schema.payments)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.payments.companyId))
    .leftJoin(schema.users, eq(schema.users.id, schema.payments.createdBy))
    .where(eq(schema.payments.id, id));
  if (!p) return null;
  const docs = await db.execute<PaidDocument>(sql`
    SELECT i.id, i.number, a.amount::float AS amount, i.total::float AS total,
      greatest(0, i.total - i.credited_total - coalesce((SELECT sum(b.amount) FROM payment_allocations b WHERE b.invoice_id = i.id AND b.voided_at IS NULL AND (b.applied_on < a.applied_on OR (b.applied_on = a.applied_on AND b.id <= a.id))), 0))::float AS "balanceAfter"
    FROM payment_allocations a JOIN invoices i ON i.id = a.invoice_id
    JOIN payments p ON p.id = a.payment_id
    WHERE a.payment_id = ${id} AND (a.voided_at IS NULL OR a.voided_at = p.voided_at)
    ORDER BY a.id`);
  const documents = docs.rows;
  return { ...p, documents, advance: p.voidedAt ? 0 : exact(p.amount - documents.reduce((s, d) => s + d.amount, 0)) };
}

/** What is left of a customer's receipts, not yet set against an invoice, oldest first. */
export async function customerAdvances(companyId: number) {
  const res = await db.execute<{ id: number; number: string; paidOn: string; amount: number; left: number }>(sql`
    SELECT * FROM (
      SELECT p.id, p.number, p.paid_on::text AS "paidOn", p.amount::float AS amount,
        (p.amount - coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.payment_id = p.id AND a.voided_at IS NULL), 0) - coalesce((SELECT sum(r.amount) FROM advance_refunds r WHERE r.payment_id = p.id AND r.voided_at IS NULL), 0))::float AS "left"
      FROM payments p WHERE p.company_id = ${companyId} AND p.voided_at IS NULL
    ) x WHERE x."left" >= 0.005 ORDER BY x."paidOn", x.id`);
  return res.rows;
}

/** A customer's open invoices, oldest first, for a new receipt or for applying an advance. */
export async function openInvoices(companyId: number) {
  const rows = await listInvoices({ companyId });
  return rows
    .filter((i) => i.state.balance > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id)
    .map((i) => ({ id: i.id, number: i.number, issueDate: i.issueDate, dueDate: i.dueDate, total: i.total, balance: i.state.balance, label: i.state.label }));
}

/**
 * Statement of account for one customer between two days: the balance brought forward, then invoices, credit notes and
 * payments in date order with the running balance.
 */
/** "For INV-1, INV-2 · FT123", or that nothing was paid with it yet. */
const paymentNote = (numbers: string[], ref: string) => {
  const say = (word: string, none: string) => [numbers.length ? `${word} ${numbers.join(", ")}` : none, ref].filter(Boolean).join(" · ");
  return { en: say("For", "Advance"), ar: say("عن", "دفعة مقدمة") };
};

export async function statement(companyId: number, from: string, to: string) {
  const [company] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, companyId));
  if (!company) return null;
  const [invs, credits, pays, refunds] = await Promise.all([
    db
      .select({ date: schema.invoices.issueDate, number: schema.invoices.number, amount: schema.invoices.total, due: schema.invoices.dueDate, ref: schema.invoices.customerRef })
      .from(schema.invoices)
      // an opening invoice removed by mistake has no credit note to take it back out
      .where(and(eq(schema.invoices.companyId, companyId), sql`NOT (${schema.invoices.kind} = 'opening' AND ${schema.invoices.status} = 'cancelled')`)),
    db
      .select({ date: schema.creditNotes.issueDate, number: schema.creditNotes.number, amount: schema.creditNotes.total, invoice: schema.invoices.number })
      .from(schema.creditNotes)
      .innerJoin(schema.invoices, eq(schema.invoices.id, schema.creditNotes.invoiceId))
      .where(eq(schema.invoices.companyId, companyId)),
    db
      .select({ date: schema.payments.paidOn, number: schema.payments.number, amount: schema.payments.amount, documents: receiptDocuments, method: schema.payments.method, ref: schema.payments.reference })
      .from(schema.payments)
      .where(and(eq(schema.payments.companyId, companyId), isNull(schema.payments.voidedAt))),
    db
      .select({ date: schema.advanceRefunds.refundedOn, number: schema.advanceRefunds.number, amount: schema.advanceRefunds.amount, of: schema.payments.number })
      .from(schema.advanceRefunds)
      .innerJoin(schema.payments, eq(schema.payments.id, schema.advanceRefunds.paymentId))
      .where(and(eq(schema.payments.companyId, companyId), isNull(schema.advanceRefunds.voidedAt))),
  ]);
  const entries = [
    ...refunds.map((r) => ({ date: r.date, kind: "refund" as const, number: r.number, amount: r.amount, note: { en: `Advance ${r.of} refunded`, ar: `رد الدفعة المقدمة ${r.of}` } })),
    ...invs.map((i) => ({ date: i.date, kind: "invoice" as const, number: i.number, amount: i.amount, note: { en: `Due ${longDay(i.due)}${i.ref ? ` · PO ${i.ref}` : ""}`, ar: `تستحق ${arDay(i.due)}${i.ref ? ` · أمر الشراء ${i.ref}` : ""}` } })),
    ...credits.map((c) => ({ date: c.date, kind: "credit" as const, number: c.number, amount: c.amount, note: { en: `For ${c.invoice}`, ar: `عن ${c.invoice}` } })),
    ...pays.map((p) => ({ date: p.date, kind: "payment" as const, number: p.number, amount: p.amount, note: paymentNote(p.documents.map((d) => d.number), p.ref) })),
  ];
  const before = buildStatement(entries.filter((e) => e.date < from));
  const within = buildStatement(
    entries.filter((e) => e.date >= from && e.date <= to),
    before.closing,
  );
  return { company, from, to, opening: before.closing, lines: within.lines, closing: within.closing };
}

/** Bank details (the default bank account) and our TRN, printed on invoices and statements. */
export async function documentDetails() {
  const [s, bank, vat] = await Promise.all([getSettings(), printedBank(), companyVat()]);
  // a company that is not registered for VAT (yet) prints no tax number
  return { trn: vat ? s.quote_trn : "", bank };
}

/** Customers with something owed, for a company page badge: balance and overdue amount. */
export async function companyBalance(companyId: number) {
  const rows = await listInvoices({ companyId });
  const open = rows.filter((r) => r.state.balance > 0);
  return {
    invoices: rows.length,
    owed: exact(open.reduce((s, r) => s + r.state.balance, 0)),
    overdue: exact(open.filter((r) => r.state.key === "overdue").reduce((s, r) => s + r.state.balance, 0)),
  };
}


/** The number the next invoice will get (for the "Make invoice" dialog). */
export const nextInvoiceNumber = (): Promise<string> => peekNumber("invoice");

/**
 * Numbers for the Accounts sidebar badges, in one query: orders to invoice, overdue invoices, and bills overdue or due
 * within a week. Same rules as invoiceState() and billState() (balance = total - credited - paid, both rounded to fils),
 * checked against them in tests/accounts-badges.test.ts.
 */
export async function accountsBadges(): Promise<{ toInvoice: number; overdue: number; billsDue: number }> {
  const today = dubaiToday();
  const res = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM sales_orders WHERE status IN ('open', 'delivered')) AS "toInvoice",
      (SELECT count(*)::int FROM invoices i
        WHERE i.status <> 'cancelled' AND i.due_date < ${today}::date
          AND round(i.total - i.credited_total - round(coalesce((SELECT sum(a.amount) FROM payment_allocations a
                WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0), 2), 2) > 0) AS overdue,
      (SELECT count(*)::int FROM bills b
        WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void' AND b.due_date <= ${today}::date + 7
          AND round(b.total - b.credited_total - round(coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a
                WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0), 2), 2) > 0) AS "billsDue"`);
  const r = res.rows[0] as { toInvoice: number; overdue: number; billsDue: number };
  return { toInvoice: Number(r.toInvoice), overdue: Number(r.overdue), billsDue: Number(r.billsDue) };
}

export interface CustomerRow {
  id: number;
  name: string;
  region: string;
  trn: string;
  industry: string;
  /** Main owner first. */
  owners: Owner[];
  /** The decision maker, else the first contact. */
  contact: { name: string; jobTitle: string; phone: string; email: string } | null;
  contacts: number;
  openDeals: number;
  /** Money received and not yet set against an invoice. */
  advance: number;
  /** Sent quotes still waiting for an answer, and their value before VAT. */
  openQuotes: number;
  openQuotesValue: number;
  /** Orders not delivered yet. */
  toDeliver: number;
  /** Invoiced less credit notes, with VAT. What was owed from before the books is not a sale. */
  sales: number;
  lastInvoice: string | null;
  /** First won deal, order or invoice. */
  since: string | null;
  invoices: number;
  owed: number;
  overdue: number;
  lastPaid: string | null;
}

/**
 * Customers, with who looks after them, what is going on, what they bought and what each owes. Only the ones the viewer
 * may see; biggest overdue, then biggest balance first. Each kind of paper is read once and added up by customer, so a
 * company with thousands of them waits no longer than one with ten.
 */
export async function listCustomers(v: Viewer): Promise<CustomerRow[]> {
  const today = dubaiToday();
  // counts of deals and quotes only include the ones the viewer may see
  const quoteOk = quoteVisible(v, { dealId: sql`q.deal_id`, ownerId: sql`q.owner_id`, createdBy: sql`q.created_by` });
  const r = await db.execute<CustomerRow & Record<string, unknown>>(sql`
    WITH who AS MATERIALIZED (SELECT c.* FROM contacts c JOIN contact_customers r ON r.contact_id = c.id WHERE ${companyVisible(v, sql`c.id`)}),
    ppl AS (
      SELECT DISTINCT ON (p.company_id) p.company_id, count(*) OVER (PARTITION BY p.company_id)::int AS n,
        json_build_object('name', p.name, 'jobTitle', p.job_title, 'phone', coalesce(nullif(p.phone, ''), p.whatsapp), 'email', p.email) AS first
      FROM contact_people p ORDER BY p.company_id, p.is_decision_maker DESC, p.id),
    own AS (SELECT o.company_id, json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY o.position) AS list FROM company_owners o JOIN users u ON u.id = o.user_id GROUP BY 1),
    dl AS (
      SELECT d.company_id, count(*) FILTER (WHERE d.stage NOT IN ('won', 'lost') AND ${dealVisible(v, sql`d.id`)})::int AS open,
        min(coalesce(d.closed_at, d.created_at)) FILTER (WHERE d.stage = 'won') AS won
      FROM deals d GROUP BY 1),
    qt AS (SELECT q.company_id, count(*)::int AS n, sum(q.subtotal)::float AS value FROM quotes q WHERE q.status = 'sent' AND q.valid_until >= ${today} AND ${quoteOk} GROUP BY 1),
    so AS (SELECT o.company_id, count(*) FILTER (WHERE o.status = 'open')::int AS open, min(o.created_at) AS first FROM sales_orders o GROUP BY 1),
    paid AS (SELECT a.invoice_id, sum(a.amount) AS amount FROM payment_allocations a WHERE a.voided_at IS NULL GROUP BY 1),
    inv AS (
      SELECT x.company_id, count(*) FILTER (WHERE x.kind = 'sale')::int AS n, sum(x.net) FILTER (WHERE x.kind = 'sale')::float AS sales, max(x.issue_date) FILTER (WHERE x.kind = 'sale') AS last,
        min(x.issue_date) FILTER (WHERE x.kind = 'sale') AS first, sum(x.owed)::float AS owed, sum(x.owed) FILTER (WHERE x.due_date < ${today}::date)::float AS overdue
      FROM (SELECT i.company_id, i.kind, i.issue_date, i.due_date, i.total - i.credited_total AS net, greatest(0, i.total - i.credited_total - coalesce(p.amount, 0)) AS owed
        FROM invoices i LEFT JOIN paid p ON p.invoice_id = i.id WHERE i.status <> 'cancelled') x GROUP BY 1),
    used AS (SELECT a.payment_id, sum(a.amount) AS amount FROM payment_allocations a WHERE a.voided_at IS NULL GROUP BY 1),
    back AS (SELECT b.payment_id, sum(b.amount) AS amount FROM advance_refunds b WHERE b.voided_at IS NULL AND b.payment_id IS NOT NULL GROUP BY 1),
    pay AS (
      SELECT p.company_id, max(p.paid_on) AS last, sum(p.amount - coalesce(u.amount, 0) - coalesce(b.amount, 0))::float AS advance
      FROM payments p LEFT JOIN used u ON u.payment_id = p.id LEFT JOIN back b ON b.payment_id = p.id WHERE p.voided_at IS NULL GROUP BY 1)
    SELECT c.id, c.name, c.region, c.tax_number AS trn, c.industry,
      coalesce(own.list, (SELECT json_agg(json_build_object('id', u.id, 'name', u.name)) FROM users u WHERE u.id = c.owner_id), '[]'::json) AS owners,
      ppl.first AS contact, coalesce(ppl.n, 0) AS contacts, coalesce(dl.open, 0) AS "openDeals", coalesce(qt.n, 0) AS "openQuotes", coalesce(qt.value, 0) AS "openQuotesValue",
      coalesce(so.open, 0) AS "toDeliver", coalesce(inv.n, 0) AS invoices, coalesce(inv.sales, 0) AS sales, inv.last::text AS "lastInvoice",
      coalesce(inv.owed, 0) AS owed, coalesce(inv.overdue, 0) AS overdue, coalesce(pay.advance, 0) AS advance, pay.last::text AS "lastPaid",
      least(to_char(least(so.first, dl.won) AT TIME ZONE 'Asia/Dubai', 'YYYY-MM-DD'), inv.first::text) AS since
    FROM who c LEFT JOIN ppl ON ppl.company_id = c.id LEFT JOIN own ON own.company_id = c.id LEFT JOIN dl ON dl.company_id = c.id LEFT JOIN qt ON qt.company_id = c.id
      LEFT JOIN so ON so.company_id = c.id LEFT JOIN inv ON inv.company_id = c.id LEFT JOIN pay ON pay.company_id = c.id
    ORDER BY overdue DESC, owed DESC, c.name`);
  return r.rows.map((c) => ({ ...c, sales: exact(c.sales), owed: exact(c.owed), overdue: exact(c.overdue), advance: exact(c.advance) }));
}
