import "server-only";
import { and, asc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schema } from "@/db";
import type { Book } from "@/lib/book";
import { EXACT, fromMinor, sumMinor, toMinor } from "@/lib/money";
import { orgBook } from "@/lib/org";
import { lineTotal, longDay } from "@/lib/quotation";
import { lineCost } from "@/lib/purchases";
import { docTax } from "@/lib/tax/doc-tax";
import type { Tx } from "@/lib/tx";
import { postEntry, reverseEntry } from "./post";
import { advanceAppliedLines, advanceReturnedLines, bankMoveLines, billLines, chequeAccount, chequeClearedLines, creditNoteLines, customerRefundLines, debitNoteLines, supplierRefundLines, expenseLines, groupSaleParts, invoiceLines, receiptLines, supplierAdvanceAppliedLines, supplierAdvanceReturnedLines, supplierPaymentLines, type InvoiceFacts, type SalePart } from "./rules";
import { accountFits } from "./settings-rules";
import { ensureLedger } from "./setup";
import { UserError } from "@/lib/user-error";
import { postBillStock, postCreditNoteStock, postDebitNoteStock, postInvoiceStock, stockBillLineIds, stockLinesOf, linkBillStock, voidBillStock, voidInvoiceStock } from "./stock-docs";

/**
 * Posting documents to the ledger. Every money action calls one of these in the transaction that saves the document,
 * and "Post existing documents" (postExistingDocuments) calls the same ones, so a document posts the same way either
 * way. Nothing posts before the cut-over date (those balances come in as the opening entry from Zoho), and a document
 * that already has its entry is skipped, so calling twice is harmless.
 */

// the period helpers live in ./period (stock-docs uses them too); re-exported here for the many callers
import { firstOpenDay, ledgerStart, liveEntry, posts, purposeOf } from "./period";
export { firstOpenDay, ledgerStart, liveEntry, posts } from "./period";

/** The live opening entry (posted from Zoho and not reversed), if any. */
export async function openingEntry(tx: Tx, orgId: number) {
  const e = schema.journalEntries;
  const rev = alias(schema.journalEntries, "rev");
  const [row] = await tx
    .select({ id: e.id, number: e.number, date: e.date, total: e.total })
    .from(e)
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), eq(e.sourceType, "opening"), isNull(e.reversalOfId), isNull(rev.id)));
  return row ?? null;
}

/** Opening invoices and bills make up the opening entry: once it is posted they cannot change, or the two would differ. */
export async function assertOpeningOpen(tx: Tx, orgId: number): Promise<void> {
  const live = await openingEntry(tx, orgId);
  if (live) throw new UserError(`The opening balances are already posted (${live.number}). An accountant must reverse that entry before opening invoices or bills can change.`);
}

/** An opening invoice or bill is from before the portal took over: it cannot be dated on or after the cut-over. */
export async function assertOpeningDate(tx: Tx, orgId: number, date: string): Promise<void> {
  const start = await ledgerStart(tx, orgId);
  if (start && date >= start) throw new UserError(`Opening balances are for before ${longDay(start)}, when the ledger starts. Enter this as a normal document instead.`);
}

/**
 * Once the opening entry is posted, anything dated before the cut-over is part of it: adding, voiding or paying such a
 * document would change what customers and suppliers owe without changing the ledger.
 */
export async function assertInLedgerPeriod(tx: Tx, orgId: number, date: string): Promise<void> {
  const start = await ledgerStart(tx, orgId);
  if (!start || date >= start) return;
  const live = await openingEntry(tx, orgId);
  if (live) throw new UserError(`${longDay(date)} is before the ledger starts (${longDay(start)}) and the opening balances are already posted. Use a date from ${longDay(start)} on, or an accountant must reverse ${live.number} first.`);
}

/** Has the ledger anything in it that hangs on the cut-over: documents or opening balances that are posted and not reversed? */
export async function ledgerInUse(tx: Tx, orgId: number): Promise<boolean> {
  const e = schema.journalEntries;
  const rev = alias(schema.journalEntries, "rev");
  const [row] = await tx
    .select({ id: e.id })
    .from(e)
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), ne(e.sourceType, "manual"), isNull(e.reversalOfId), isNull(rev.id)))
    .limit(1);
  return !!row;
}


/** The cash box or bank account a payment uses: the one saved on it, or the default of its method. */
export async function paymentAccount(tx: Tx, orgId: number, bankAccountId: number | null, method: string): Promise<{ bankAccountId: number; ledgerAccountId: number }> {
  await ensureLedger(tx, orgId);
  const b = schema.bankAccounts;
  const [row] = bankAccountId
    ? await tx.select({ id: b.id, accountId: b.accountId }).from(b).where(and(eq(b.id, bankAccountId), eq(b.organizationId, orgId)))
    : await tx
        .select({ id: b.id, accountId: b.accountId })
        .from(b)
        .where(and(eq(b.organizationId, orgId), eq(b.kind, method === "cash" ? "cash" : "bank"), eq(b.isActive, true)))
        .orderBy(sql`${b.isDefault} DESC`, asc(b.id))
        .limit(1);
  if (!row) throw new UserError(`There is no ${method === "cash" ? "cash" : "bank"} account in the books. An accountant should add one.`);
  return { bankAccountId: row.id, ledgerAccountId: row.accountId };
}

/** The account a person picked on a payment form, checked; or the default of the method when they did not pick one. */
export async function pickPaymentAccount(tx: Tx, orgId: number, bankAccountId: number | null | undefined, method: string): Promise<number> {
  if (!bankAccountId) return (await paymentAccount(tx, orgId, null, method)).bankAccountId;
  const b = schema.bankAccounts;
  const [row] = await tx.select({ id: b.id, kind: b.kind, isActive: b.isActive, name: b.name }).from(b).where(and(eq(b.id, bankAccountId), eq(b.organizationId, orgId)));
  if (!row) throw new UserError("That bank or cash account no longer exists.");
  if (!row.isActive) throw new UserError(`${row.name} is switched off.`);
  if (!accountFits(row.kind, method)) throw new UserError(`${row.name} cannot take a ${method === "cash" ? "cash" : method === "cheque" ? "cheque" : "bank"} payment.`);
  return row.id;
}

/** A document's own totals are what it says: if old lines add up a few fils differently, the first part takes the difference so the entry balances. */
function fitToSubtotal<T extends { net: number }>(parts: T[], subtotal: number): T[] {
  const diff = toMinor(subtotal, EXACT) - sumMinor(parts.map((p) => toMinor(p.net, EXACT)));
  if (diff === 0 || !parts.length) return parts;
  return parts.map((p, i) => (i === 0 ? { ...p, net: fromMinor(toMinor(p.net, EXACT) + diff, EXACT) } : p));
}

const saleParts = (lines: { qty: number; unitPrice: number; lineKind: SalePart["lineKind"]; taxCode: string }[], subtotal: number, book: Book) =>
  fitToSubtotal(groupSaleParts(lines.map((l) => ({ lineKind: l.lineKind, code: l.taxCode, net: lineTotal(l, book.decimals) }))), subtotal);

async function invoiceFacts(tx: Tx, invoiceId: number, book: Book) {
  const [i] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!i) throw new UserError("That invoice no longer exists.");
  const lines = await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
  const facts: InvoiceFacts = {
    companyId: i.companyId,
    orderId: i.orderId,
    dealId: i.dealId,
    parts: saleParts(lines, i.subtotal, book),
    vatAmount: i.vatAmount,
    total: i.total,
    number: i.number,
  };
  return { inv: i, facts };
}

/** `stock: false` leaves the stock as it is (a corrected document whose stock lines did not change). */
export interface PostOptions {
  stock?: boolean;
}

/** A tax invoice: what the customer owes, our sale and the VAT; then its stock items leave the shelf at average cost. */
export async function postInvoiceDoc(tx: Tx, orgId: number, invoiceId: number, userId: number | null, opts: PostOptions = {}): Promise<void> {
  const { inv, facts } = await invoiceFacts(tx, invoiceId, await orgBook(orgId));
  if (inv.kind !== "sale" || !posts(await ledgerStart(tx, orgId), inv.issueDate)) return;
  if (!(await liveEntry(tx, orgId, "invoice", inv.id))) {
    await postEntry(tx, { orgId, date: inv.issueDate, sourceType: "invoice", sourceId: inv.id, memo: `Invoice ${inv.number} to ${inv.customerName}`, createdBy: userId, lines: invoiceLines(facts) });
  }
  if (opts.stock !== false) await postInvoiceStock(tx, orgId, inv.id, userId);
}

/** A credit note (cancelled invoice): the sale and VAT given back on its own date; stock items coming back are stock again at what they cost. */
export async function postCreditNoteDoc(tx: Tx, orgId: number, creditNoteId: number, userId: number | null): Promise<void> {
  const [cn] = await tx.select().from(schema.creditNotes).where(eq(schema.creditNotes.id, creditNoteId));
  if (!cn) throw new UserError("That credit note no longer exists.");
  const book = await orgBook(orgId);
  const { inv, facts } = await invoiceFacts(tx, cn.invoiceId, book);
  if (inv.kind !== "sale" || !posts(await ledgerStart(tx, orgId), cn.issueDate)) return;
  if (!(await liveEntry(tx, orgId, "credit_note", cn.id))) {
    await postEntry(tx, {
      orgId,
      date: cn.issueDate,
      sourceType: "credit_note",
      sourceId: cn.id,
      memo: `Credit note ${cn.number} for invoice ${inv.number}`,
      createdBy: userId,
      lines: creditNoteLines({ ...facts, creditNumber: cn.number, parts: saleParts(await tx.select().from(schema.creditNoteItems).where(eq(schema.creditNoteItems.creditNoteId, cn.id)), cn.subtotal, book), vatAmount: cn.vatAmount, total: cn.total }),
    });
  }
  // goods kept by the customer stay a cost. Goods typed by hand were a cost when they were bought, so nothing moves for them
  if (cn.goodsBack) await postCreditNoteStock(tx, orgId, cn.id, userId);
}

/**
 * Money received from a customer: what it paid on its day, and the rest as an advance. Set against an invoice on a later
 * day, an advance has its own entry (postAllocationDoc).
 */
export async function postReceiptDoc(tx: Tx, orgId: number, paymentId: number, userId: number | null): Promise<void> {
  const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId));
  if (!p) throw new UserError("That payment no longer exists.");
  if (p.voidedAt || !posts(await ledgerStart(tx, orgId), p.paidOn) || (await liveEntry(tx, orgId, "receipt", p.id))) return;
  const a = schema.paymentAllocations;
  const allocations = await tx
    .select({ amount: a.amount, invoiceNumber: schema.invoices.number, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId })
    .from(a)
    .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
    .where(and(eq(a.paymentId, p.id), isNull(a.voidedAt), eq(a.appliedOn, p.paidOn)))
    .orderBy(asc(a.id));
  // a cheque is held first; the bank has the money once it is deposited (postChequeDoc)
  const into = p.method === "cheque" ? chequeAccount("in") : (await paymentAccount(tx, orgId, p.bankAccountId, p.method)).ledgerAccountId;
  await postEntry(tx, {
    orgId,
    date: p.paidOn,
    sourceType: "receipt",
    sourceId: p.id,
    memo: allocations.length ? `Payment ${p.number} received for ${allocations.map((x) => x.invoiceNumber).join(", ")}` : `Advance ${p.number} received`,
    createdBy: userId,
    lines: receiptLines({ bankLedgerAccountId: into, amount: p.amount, companyId: p.companyId, number: p.number, allocations }),
  });
}

/** An advance set against an invoice after the receipt was saved. */
export async function postAllocationDoc(tx: Tx, orgId: number, allocationId: number, userId: number | null): Promise<void> {
  const a = schema.paymentAllocations;
  const [row] = await tx
    .select({ a, paymentNumber: schema.payments.number, companyId: schema.payments.companyId, invoiceNumber: schema.invoices.number, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId })
    .from(a)
    .innerJoin(schema.payments, eq(schema.payments.id, a.paymentId))
    .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
    .where(eq(a.id, allocationId));
  if (!row) throw new UserError("That payment no longer exists.");
  if (row.a.voidedAt || !posts(await ledgerStart(tx, orgId), row.a.appliedOn) || (await liveEntry(tx, orgId, "payment_allocation", allocationId))) return;
  await postEntry(tx, {
    orgId,
    date: row.a.appliedOn,
    sourceType: "payment_allocation",
    sourceId: allocationId,
    memo: `Advance ${row.paymentNumber} applied to ${row.invoiceNumber}`,
    createdBy: userId,
    lines: advanceAppliedLines({ amount: row.a.amount, companyId: row.companyId, paymentNumber: row.paymentNumber, invoiceNumber: row.invoiceNumber, orderId: row.orderId, dealId: row.dealId }),
  });
}

/**
 * Takes a receipt's money off an invoice, which then owes it again; the money stays with us as an advance. An advance
 * applied later just has its own entry reversed. Money that came in with the receipt itself needs an entry of its own.
 */
export async function postAllocationRemoved(tx: Tx, orgId: number, allocationId: number, reason: string, userId: number | null, date?: string): Promise<void> {
  const a = schema.paymentAllocations;
  const [row] = await tx
    .select({ a, paymentNumber: schema.payments.number, paymentId: schema.payments.id, companyId: schema.payments.companyId, invoiceNumber: schema.invoices.number, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId })
    .from(a)
    .innerJoin(schema.payments, eq(schema.payments.id, a.paymentId))
    .innerJoin(schema.invoices, eq(schema.invoices.id, a.invoiceId))
    .where(eq(a.id, allocationId));
  if (!row) throw new UserError("That payment no longer exists.");
  const own = await liveEntry(tx, orgId, "payment_allocation", allocationId);
  if (own) return reverseDocument(tx, orgId, "payment_allocation", allocationId, reason, userId);
  if (!(await liveEntry(tx, orgId, "receipt", row.paymentId))) return;
  await postEntry(tx, {
    orgId,
    date: await firstOpenDay(tx, orgId, date ?? row.a.appliedOn),
    sourceType: "payment_allocation",
    sourceId: allocationId,
    purpose: "remove",
    memo: `${row.paymentNumber} taken off ${row.invoiceNumber}: ${reason}`,
    createdBy: userId,
    lines: advanceReturnedLines({ amount: row.a.amount, companyId: row.companyId, paymentNumber: row.paymentNumber, invoiceNumber: row.invoiceNumber, orderId: row.orderId, dealId: row.dealId }),
  });
}

/** An advance handed back, to a customer or by a supplier. Before the cut-over it is part of the opening balances. */
export async function postRefundDoc(tx: Tx, orgId: number, refundId: number, userId: number | null): Promise<void> {
  const [r] = await tx.select().from(schema.advanceRefunds).where(eq(schema.advanceRefunds.id, refundId));
  if (!r) throw new UserError("That refund no longer exists.");
  if (r.voidedAt || !posts(await ledgerStart(tx, orgId), r.refundedOn) || (await liveEntry(tx, orgId, "advance_refund", r.id))) return;
  const acc = await paymentAccount(tx, orgId, r.bankAccountId, r.method);
  const base = { orgId, date: r.refundedOn, sourceType: "advance_refund", sourceId: r.id, createdBy: userId };
  if (r.party === "customer") {
    const [p] = await tx.select({ number: schema.payments.number, companyId: schema.payments.companyId }).from(schema.payments).where(eq(schema.payments.id, r.paymentId as number));
    await postEntry(tx, { ...base, memo: `Refund ${r.number} of advance ${p.number}`, lines: customerRefundLines({ amount: r.amount, companyId: p.companyId, bankLedgerAccountId: acc.ledgerAccountId, number: r.number, paymentNumber: p.number }) });
    return;
  }
  const [p] = await tx.select({ number: schema.supplierPayments.number, supplierId: schema.supplierPayments.supplierId }).from(schema.supplierPayments).where(eq(schema.supplierPayments.id, r.supplierPaymentId as number));
  await postEntry(tx, { ...base, memo: `Refund ${r.number} of advance ${p.number}`, lines: supplierRefundLines({ amount: r.amount, supplierId: p.supplierId, bankLedgerAccountId: acc.ledgerAccountId, number: r.number, paymentNumber: p.number }) });
}

/**
 * Voiding a receipt undoes all of it: its own entry, advances applied later and money taken off invoices. Each on its own
 * day, or all on `date` (a cheque that came back was good until then).
 */
export async function reversePayment(tx: Tx, orgId: number, paymentId: number, reason: string, userId: number | null, date?: string): Promise<void> {
  await reverseDocument(tx, orgId, "receipt", paymentId, reason, userId, date);
  const rows = await tx.select({ id: schema.paymentAllocations.id }).from(schema.paymentAllocations).where(eq(schema.paymentAllocations.paymentId, paymentId));
  for (const r of rows) await reverseDocument(tx, orgId, "payment_allocation", r.id, reason, userId, date);
}

/** Money between our own accounts, owner money and bank interest. */
export async function postBankMove(tx: Tx, orgId: number, moveId: number, userId: number | null): Promise<void> {
  const [m] = await tx.select().from(schema.bankMoves).where(eq(schema.bankMoves.id, moveId));
  if (!m) throw new UserError("That entry no longer exists.");
  if (m.voidedAt || !posts(await ledgerStart(tx, orgId), m.movedOn) || (await liveEntry(tx, orgId, "bank_move", m.id))) return;
  const side = async (id: number | null) => (id ? await paymentAccount(tx, orgId, id, "") : null);
  const [from, to] = [await side(m.fromAccountId), await side(m.toAccountId)];
  const name = async (id: number | null) => (id ? ((await tx.select({ name: schema.bankAccounts.name }).from(schema.bankAccounts).where(eq(schema.bankAccounts.id, id)))[0]?.name ?? "") : "");
  const what = m.kind === "transfer" ? `Transfer from ${await name(m.fromAccountId)} to ${await name(m.toAccountId)}` : m.kind === "owner_in" ? "Owner put money in" : m.kind === "owner_out" ? "Owner took money out" : "Interest from the bank";
  await postEntry(tx, {
    orgId,
    date: m.movedOn,
    sourceType: "bank_move",
    sourceId: m.id,
    memo: `${m.number} ${what}${m.notes ? `: ${m.notes}` : ""}`,
    createdBy: userId,
    lines: bankMoveLines({ kind: m.kind, amount: m.amount, from: from?.ledgerAccountId ?? null, to: to?.ledgerAccountId ?? null, ownerAccount: m.ownerAccount, description: m.reference ? `${m.number} (${m.reference})` : m.number }),
  });
}

/** A cheque the bank has taken (deposited, or our own one paid), on that day. */
export async function postChequeDoc(tx: Tx, orgId: number, chequeId: number, userId: number | null): Promise<void> {
  const c = schema.cheques;
  const [row] = await tx
    .select({ c, received: schema.payments.number, paid: schema.supplierPayments.number })
    .from(c)
    .leftJoin(schema.payments, eq(schema.payments.id, c.paymentId))
    .leftJoin(schema.supplierPayments, eq(schema.supplierPayments.id, c.supplierPaymentId))
    .where(eq(c.id, chequeId));
  if (!row) throw new UserError("That cheque no longer exists.");
  const { c: q } = row;
  if (q.status !== "cleared" || !q.clearedOn || !posts(await ledgerStart(tx, orgId), q.clearedOn) || (await liveEntry(tx, orgId, "cheque", q.id))) return;
  const acc = await paymentAccount(tx, orgId, q.bankAccountId, "cheque");
  const description = `Cheque ${q.number} (${row.received ?? row.paid})`;
  await postEntry(tx, {
    orgId,
    date: q.clearedOn,
    sourceType: "cheque",
    sourceId: q.id,
    memo: `${description} ${q.direction === "in" ? "deposited" : "paid by the bank"}`,
    createdBy: userId,
    lines: chequeClearedLines({ direction: q.direction, amount: q.amount, bankLedgerAccountId: acc.ledgerAccountId, description }),
  });
}

/** A document's lines as what the ledger needs per VAT code; `stock` are the lines that are stock items coming in. */
function billParts(lines: { id?: number; qty: number; unitCost: number; taxCode: string }[], subtotal: number, book: Book, stock?: ReadonlySet<number>) {
  const parts = fitToSubtotal(docTax(lines.map((l) => ({ net: lineCost(l, book.decimals), code: l.taxCode })), book).parts.filter((p) => p.net > 0), subtotal);
  if (!stock?.size) return parts;
  return parts.map((p) => ({ ...p, stock: fromMinor(sumMinor(lines.filter((l) => l.taxCode === p.code && stock.has(l.id as number)).map((l) => toMinor(lineCost(l, book.decimals), EXACT))), EXACT) }));
}

/** A debit note, posted under its bill (purpose debit:<id>). Stock items going back have their own entry (stock-docs.ts). */
export async function postDebitNoteDoc(tx: Tx, orgId: number, debitNoteId: number, userId: number | null): Promise<void> {
  const [d] = await tx.select().from(schema.debitNotes).where(eq(schema.debitNotes.id, debitNoteId));
  if (!d) throw new UserError("That debit note no longer exists.");
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, d.billId));
  if (!b || !posts(await ledgerStart(tx, orgId), d.issueDate)) return;
  const purpose = `debit:${d.id}`;
  if (await liveEntry(tx, orgId, "bill", b.id, purpose)) return postDebitNoteStock(tx, orgId, d.id, userId);
  const items = await tx.select().from(schema.debitNoteItems).where(eq(schema.debitNoteItems.debitNoteId, d.id));
  const book = await orgBook(orgId);
  await postEntry(tx, {
    orgId,
    date: d.issueDate,
    sourceType: "bill",
    sourceId: b.id,
    purpose,
    memo: `Debit note ${d.number} for bill ${b.number}`,
    createdBy: userId,
    lines: debitNoteLines({
      number: d.number,
      billNumber: b.number,
      supplierId: b.supplierId,
      category: b.category,
      orderId: b.orderId,
      dealId: b.dealId,
      parts: billParts(items, d.subtotal, book),
      vatAmount: d.vatAmount,
      total: d.total,
    }),
  });
  await postDebitNoteStock(tx, orgId, d.id, userId);
}

/** A supplier bill (or an expense paid on the spot). Opening bills came in with the Zoho balances. */
export async function postBillDoc(tx: Tx, orgId: number, billId: number, userId: number | null, opts: PostOptions = {}): Promise<void> {
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId));
  if (!b) throw new UserError("That bill no longer exists.");
  if (b.kind === "opening" || b.status === "void" || !posts(await ledgerStart(tx, orgId), b.billDate)) return;
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  if (await liveEntry(tx, orgId, sourceType, b.id)) {
    // posted before: only what may still be missing (stock items linked later, backfill)
    await postBillStock(tx, orgId, b.id, userId);
    return;
  }
  const items = await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id));
  // units already on the shelf keep their lines in Inventory (a corrected bill whose stock did not change)
  const onShelf = await stockBillLineIds(tx, orgId, sourceType, b.id);
  const facts = {
    number: b.number,
    supplierId: b.supplierId,
    category: b.category,
    orderId: b.orderId,
    dealId: b.dealId,
    parts: billParts(items, b.subtotal, await orgBook(orgId), onShelf.size || opts.stock === false ? onShelf : await stockLinesOf(tx, orgId, b.billDate, items)),
    vatAmount: b.vatAmount,
    total: b.total,
  };
  const who = b.supplierId ? ((await tx.select({ name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, b.supplierId)))[0]?.name ?? "") : b.paidTo;
  if (b.kind === "expense") {
    const [voucher] = await tx
      .select({ bankAccountId: schema.supplierPayments.bankAccountId, method: schema.supplierPayments.method })
      .from(schema.supplierPaymentAllocations)
      .innerJoin(schema.supplierPayments, eq(schema.supplierPayments.id, schema.supplierPaymentAllocations.paymentId))
      .where(eq(schema.supplierPaymentAllocations.billId, b.id))
      .limit(1);
    const acc = await paymentAccount(tx, orgId, voucher?.bankAccountId ?? null, voucher?.method ?? "cash");
    await postEntry(tx, { orgId, date: b.billDate, sourceType, sourceId: b.id, memo: `Expense ${b.number} paid to ${who}`, createdBy: userId, lines: expenseLines({ ...facts, bankLedgerAccountId: acc.ledgerAccountId }) });
  } else {
    await postEntry(tx, { orgId, date: b.billDate, sourceType, sourceId: b.id, memo: `Bill ${b.number} from ${who}${b.supplierRef ? ` (${b.supplierRef})` : ""}`, createdBy: userId, lines: billLines(facts) });
  }
  if (opts.stock !== false) await postBillStock(tx, orgId, b.id, userId);
  else await linkBillStock(tx, orgId, sourceType, b.id);
}

/**
 * Paying a supplier: what it paid on its day, and the rest as an advance. An expense's own voucher is part of the
 * expense's entry, so it posts nothing here.
 */
export async function postSupplierPaymentDoc(tx: Tx, orgId: number, paymentId: number, userId: number | null): Promise<void> {
  const [p] = await tx.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, paymentId));
  if (!p) throw new UserError("That payment no longer exists.");
  if (p.voidedAt || !posts(await ledgerStart(tx, orgId), p.paidOn) || (await liveEntry(tx, orgId, "supplier_payment", p.id))) return;
  const a = schema.supplierPaymentAllocations;
  const all = await tx
    .select({ amount: a.amount, billNumber: schema.bills.number, billKind: schema.bills.kind, appliedOn: a.appliedOn, voidedAt: a.voidedAt })
    .from(a)
    .innerJoin(schema.bills, eq(schema.bills.id, a.billId))
    .where(eq(a.paymentId, p.id))
    .orderBy(asc(a.id));
  if (all.some((x) => x.billKind === "expense")) return;
  const allocations = all.filter((x) => !x.voidedAt && x.appliedOn === p.paidOn);
  const outOf = p.method === "cheque" ? chequeAccount("out") : (await paymentAccount(tx, orgId, p.bankAccountId, p.method)).ledgerAccountId;
  await postEntry(tx, {
    orgId,
    date: p.paidOn,
    sourceType: "supplier_payment",
    sourceId: p.id,
    memo: allocations.length ? `Payment ${p.number} for ${allocations.map((x) => x.billNumber).join(", ")}` : `Advance ${p.number} paid`,
    createdBy: userId,
    lines: supplierPaymentLines({ bankLedgerAccountId: outOf, amount: p.amount, supplierId: p.supplierId, number: p.number, allocations }),
  });
}

/** An advance to a supplier set against a bill after the voucher was saved. */
export async function postSupplierAllocationDoc(tx: Tx, orgId: number, allocationId: number, userId: number | null): Promise<void> {
  const a = schema.supplierPaymentAllocations;
  const [row] = await tx
    .select({ a, paymentNumber: schema.supplierPayments.number, supplierId: schema.supplierPayments.supplierId, billNumber: schema.bills.number })
    .from(a)
    .innerJoin(schema.supplierPayments, eq(schema.supplierPayments.id, a.paymentId))
    .innerJoin(schema.bills, eq(schema.bills.id, a.billId))
    .where(eq(a.id, allocationId));
  if (!row) throw new UserError("That payment no longer exists.");
  if (row.a.voidedAt || !posts(await ledgerStart(tx, orgId), row.a.appliedOn) || (await liveEntry(tx, orgId, "supplier_allocation", allocationId))) return;
  await postEntry(tx, {
    orgId,
    date: row.a.appliedOn,
    sourceType: "supplier_allocation",
    sourceId: allocationId,
    memo: `Advance ${row.paymentNumber} applied to ${row.billNumber}`,
    createdBy: userId,
    lines: supplierAdvanceAppliedLines({ amount: row.a.amount, supplierId: row.supplierId, paymentNumber: row.paymentNumber, billNumber: row.billNumber }),
  });
}

/** Takes a voucher's money off a bill, which is owed again; the supplier holds the money as an advance. */
export async function postSupplierAllocationRemoved(tx: Tx, orgId: number, allocationId: number, reason: string, userId: number | null, date?: string): Promise<void> {
  const a = schema.supplierPaymentAllocations;
  const [row] = await tx
    .select({ a, paymentNumber: schema.supplierPayments.number, paymentId: schema.supplierPayments.id, supplierId: schema.supplierPayments.supplierId, billNumber: schema.bills.number })
    .from(a)
    .innerJoin(schema.supplierPayments, eq(schema.supplierPayments.id, a.paymentId))
    .innerJoin(schema.bills, eq(schema.bills.id, a.billId))
    .where(eq(a.id, allocationId));
  if (!row) throw new UserError("That payment no longer exists.");
  const own = await liveEntry(tx, orgId, "supplier_allocation", allocationId);
  if (own) return reverseDocument(tx, orgId, "supplier_allocation", allocationId, reason, userId);
  if (!(await liveEntry(tx, orgId, "supplier_payment", row.paymentId))) return;
  await postEntry(tx, {
    orgId,
    date: await firstOpenDay(tx, orgId, date ?? row.a.appliedOn),
    sourceType: "supplier_allocation",
    sourceId: allocationId,
    purpose: "remove",
    memo: `${row.paymentNumber} taken off ${row.billNumber}: ${reason}`,
    createdBy: userId,
    lines: supplierAdvanceReturnedLines({ amount: row.a.amount, supplierId: row.supplierId, paymentNumber: row.paymentNumber, billNumber: row.billNumber }),
  });
}

/** Voiding a voucher undoes all of it: its own entry, advances applied later and money taken off bills. */
export async function reverseSupplierPayment(tx: Tx, orgId: number, paymentId: number, reason: string, userId: number | null, date?: string): Promise<void> {
  await reverseDocument(tx, orgId, "supplier_payment", paymentId, reason, userId, date);
  const rows = await tx.select({ id: schema.supplierPaymentAllocations.id }).from(schema.supplierPaymentAllocations).where(eq(schema.supplierPaymentAllocations.paymentId, paymentId));
  for (const r of rows) await reverseDocument(tx, orgId, "supplier_allocation", r.id, reason, userId, date);
}

/**
 * Undoes what a voided document posted. A document from before the cut-over has nothing in the ledger, so nothing happens.
 */
export async function reverseDocument(tx: Tx, orgId: number, sourceType: string, sourceId: number, reason: string, userId: number | null, /** The day it is undone; left out, the day of the entry (or the first open day after a lock). */ date?: string): Promise<void> {
  const e = schema.journalEntries;
  const rev = alias(schema.journalEntries, "rev");
  const live = await tx
    .select({ id: e.id })
    .from(e)
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), eq(e.sourceType, sourceType), eq(e.sourceId, sourceId), isNull(e.reversalOfId), isNull(rev.id), or(purposeOf("post"), purposeOf("remove"))))
    .orderBy(sql`${e.purpose} LIKE 'post%'`, asc(e.id)); // what was taken off first, then the document itself
  for (const r of live) await reverseEntry(tx, { orgId, entryId: r.id, reason, date, createdBy: userId });
}

/** Before a corrected invoice is saved: its entry is reversed, and its stock taken back when the stock lines change too. */
export async function undoInvoiceDoc(tx: Tx, orgId: number, inv: { id: number; number: string }, reason: string, userId: number | null, stock: boolean): Promise<void> {
  if (stock) await voidInvoiceStock(tx, orgId, inv, reason, userId, `The items on ${inv.number} have moved since (bought, sold, returned or counted), so their quantity, serial numbers and date cannot change any more. Prices and the other details can. To take goods back, give a credit note.`);
  await reverseDocument(tx, orgId, "invoice", inv.id, reason, userId);
}

/** The same for a bill or expense. Its new entry puts all its stock lines in Inventory, so an entry that moved them there later goes too. */
export async function undoBillDoc(tx: Tx, orgId: number, b: { id: number; kind: string; number: string }, reason: string, userId: number | null, stock: boolean): Promise<void> {
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  if (stock) await voidBillStock(tx, orgId, b, reason, userId, `The items on ${b.number} have moved since (sold, returned or counted), so their quantity, cost, serial numbers and date cannot change any more. The other details can. If the supplier charged less or took goods back, enter a debit note.`);
  const late = await liveEntry(tx, orgId, sourceType, b.id, "stock");
  if (late) await reverseEntry(tx, { orgId, entryId: late.id, reason, createdBy: userId });
  await reverseDocument(tx, orgId, sourceType, b.id, reason, userId);
}

export interface BackfillResult {
  posted: number;
  byType: Record<string, number>;
  start: string;
}

/**
 * Posts every document dated on or after the cut-over that is not in the ledger yet, oldest first (bills before the
 * invoices of the same day, so goods are in stock when they are sold). Voided payments and bills are left out: posted
 * and reversed they would add nothing. With `dryRun` it works everything out and rolls it back, to show what would post.
 */
export async function postExistingDocuments(tx: Tx, orgId: number, userId: number | null, dryRun = false): Promise<BackfillResult> {
  const start = await ledgerStart(tx, orgId);
  if (!start) throw new UserError("Set the cut-over date first.");
  const work = async (t: Tx): Promise<BackfillResult> => {
    type Job = { date: string; order: number; id: number; type: string; run: () => Promise<void> };
    const jobs: Job[] = [];
    const before = async () => Number((await t.execute<{ n: number }>(sql`SELECT count(*)::int n FROM journal_entries WHERE organization_id = ${orgId}`)).rows[0].n);

    for (const b of await t
      .select({ id: schema.bills.id, date: schema.bills.billDate, kind: schema.bills.kind })
      .from(schema.bills)
      .where(and(gte(schema.bills.billDate, start), ne(schema.bills.status, "void"), inArray(schema.bills.kind, ["bill", "expense"]))))
      jobs.push({ date: b.date, order: 1, id: b.id, type: b.kind, run: () => postBillDoc(t, orgId, b.id, userId) });
    for (const i of await t.select({ id: schema.invoices.id, date: schema.invoices.issueDate }).from(schema.invoices).where(and(eq(schema.invoices.kind, "sale"), gte(schema.invoices.issueDate, start))))
      jobs.push({ date: i.date, order: 2, id: i.id, type: "invoice", run: () => postInvoiceDoc(t, orgId, i.id, userId) });
    for (const c of await t.select({ id: schema.creditNotes.id, date: schema.creditNotes.issueDate }).from(schema.creditNotes).where(gte(schema.creditNotes.issueDate, start)))
      jobs.push({ date: c.date, order: 3, id: c.id, type: "credit_note", run: () => postCreditNoteDoc(t, orgId, c.id, userId) });
    for (const d of await t.select({ id: schema.debitNotes.id, date: schema.debitNotes.issueDate }).from(schema.debitNotes).where(gte(schema.debitNotes.issueDate, start)))
      jobs.push({ date: d.date, order: 3, id: d.id, type: "debit_note", run: () => postDebitNoteDoc(t, orgId, d.id, userId) });
    for (const p of await t.select({ id: schema.payments.id, date: schema.payments.paidOn }).from(schema.payments).where(and(gte(schema.payments.paidOn, start), isNull(schema.payments.voidedAt))))
      jobs.push({ date: p.date, order: 4, id: p.id, type: "receipt", run: () => postReceiptDoc(t, orgId, p.id, userId) });
    for (const p of await t
      .select({ id: schema.supplierPayments.id, date: schema.supplierPayments.paidOn })
      .from(schema.supplierPayments)
      .where(and(gte(schema.supplierPayments.paidOn, start), isNull(schema.supplierPayments.voidedAt))))
      jobs.push({ date: p.date, order: 5, id: p.id, type: "supplier_payment", run: () => postSupplierPaymentDoc(t, orgId, p.id, userId) });
    // advances applied on a later day than the money came in; on the same day they are part of the receipt's entry
    for (const a of (await t.execute<{ id: number; date: string }>(sql`SELECT a.id, a.applied_on::text AS date FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.voided_at IS NULL AND a.applied_on >= ${start} AND a.applied_on > p.paid_on`)).rows)
      jobs.push({ date: a.date, order: 6, id: Number(a.id), type: "advance_applied", run: () => postAllocationDoc(t, orgId, Number(a.id), userId) });
    for (const a of (await t.execute<{ id: number; date: string }>(sql`SELECT a.id, a.applied_on::text AS date FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.voided_at IS NULL AND a.applied_on >= ${start} AND a.applied_on > p.paid_on`)).rows)
      jobs.push({ date: a.date, order: 7, id: Number(a.id), type: "supplier_advance_applied", run: () => postSupplierAllocationDoc(t, orgId, Number(a.id), userId) });

    for (const r of await t.select({ id: schema.advanceRefunds.id, date: schema.advanceRefunds.refundedOn }).from(schema.advanceRefunds).where(and(gte(schema.advanceRefunds.refundedOn, start), isNull(schema.advanceRefunds.voidedAt))))
      jobs.push({ date: r.date, order: 8, id: r.id, type: "advance_refund", run: () => postRefundDoc(t, orgId, r.id, userId) });

    for (const m of await t.select({ id: schema.bankMoves.id, date: schema.bankMoves.movedOn }).from(schema.bankMoves).where(and(gte(schema.bankMoves.movedOn, start), isNull(schema.bankMoves.voidedAt))))
      jobs.push({ date: m.date, order: 9, id: m.id, type: "bank_move", run: () => postBankMove(t, orgId, m.id, userId) });
    for (const c of await t.select({ id: schema.cheques.id, date: schema.cheques.clearedOn }).from(schema.cheques).where(and(eq(schema.cheques.status, "cleared"), gte(schema.cheques.clearedOn, start))))
      jobs.push({ date: c.date as string, order: 10, id: c.id, type: "cheque", run: () => postChequeDoc(t, orgId, c.id, userId) });

    jobs.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.id - b.id);
    const byType: Record<string, number> = {};
    let posted = 0;
    for (const j of jobs) {
      const n0 = await before();
      await j.run();
      const added = (await before()) - n0;
      if (added > 0) {
        posted += added;
        byType[j.type] = (byType[j.type] ?? 0) + added;
      }
    }
    return { posted, byType, start };
  };
  if (!dryRun) return work(tx);
  // a savepoint: do it all, remember what happened, undo it
  let result: BackfillResult | null = null;
  await tx
    .transaction(async (sp) => {
      result = await work(sp);
      throw new DryRunDone();
    })
    .catch((e) => {
      if (!(e instanceof DryRunDone)) throw e;
    });
  return result as unknown as BackfillResult;
}

class DryRunDone extends Error {}

/** For document pages: the journal entries a document posted, with their lines, oldest first. */
export async function documentEntries(tx: Tx, orgId: number, refs: { sourceType: string; sourceId: number }[]) {
  if (!refs.length) return [];
  const e = schema.journalEntries;
  const rev = alias(schema.journalEntries, "rev");
  const entries = await tx
    .select({ id: e.id, number: e.number, date: e.date, sourceType: e.sourceType, purpose: e.purpose, reversedBy: rev.number, isReversal: sql<boolean>`${e.reversalOfId} IS NOT NULL` })
    .from(e)
    .leftJoin(rev, eq(rev.reversalOfId, e.id))
    .where(and(eq(e.organizationId, orgId), sql`(${e.sourceType}, ${e.sourceId}) IN (${sql.join(refs.map((r) => sql`(${r.sourceType}, ${r.sourceId})`), sql`, `)})`))
    .orderBy(asc(e.id));
  if (!entries.length) return [];
  const l = schema.journalLines;
  const a = schema.ledgerAccounts;
  const lines = await tx
    .select({ entryId: l.entryId, accountId: a.id, account: a.name, debit: sql<number>`sum(${l.debit})::float`, credit: sql<number>`sum(${l.credit})::float` })
    .from(l)
    .innerJoin(a, eq(a.id, l.accountId))
    .where(inArray(l.entryId, entries.map((x) => x.id)))
    .groupBy(l.entryId, a.id, a.name, sql`${l.debit} > 0`)
    .orderBy(asc(l.entryId), sql`min(${l.lineNo})`);
  return entries.map((x) => ({ ...x, lines: lines.filter((y) => y.entryId === x.id) }));
}

