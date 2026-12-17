"use server";

import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { DOC_TYPES, type DocType, type SavedLine } from "@/components/doc-editor/state";
import { db, schema } from "@/db";
import { companyBalance, customerAdvances } from "@/lib/accounts-data";
import { assertAnyApp, assertFinance, loadAccess } from "@/lib/auth/session";
import { assertDeal, currentViewer, quoteVisible } from "@/lib/auth/visibility";
import { deleteDraftRow, saveDraftRow } from "@/lib/doc-drafts";
import { currentOrgId } from "@/lib/org";
import { projectBilling } from "@/lib/project-money";
import { round2 } from "@/lib/quotation";
import { dealItemsOf, getQuote, quoteLines } from "@/lib/quotes-data";
import { parseInput, UserError } from "@/lib/user-error";
import { customerChoices } from "./quote-actions";

/** Quotes, orders and purchase orders are typed in Sales and Accounts; invoices and bills by the accounts team only. */
const assertType = (type: DocType) => (type === "invoice" || type === "bill" ? assertFinance() : assertAnyApp("sales", "accounts"));

const draftSchema = z.object({
  id: z.number().int().positive().nullable(),
  type: z.enum(DOC_TYPES),
  docId: z.number().int().positive().nullable(),
  version: z.number().int().min(0),
  title: z.string().max(200),
  total: z.number().min(-1e12).max(1e12).transform(round2),
  data: z.record(z.string(), z.unknown()),
});

/** Auto save of the document editor. Null: the draft was already saved as a document or deleted. */
export async function saveDraft(input: z.input<typeof draftSchema>) {
  const d = parseInput(draftSchema, input);
  const me = await assertType(d.type);
  if (JSON.stringify(d.data).length > 600_000) throw new UserError("This document is too long to keep as a draft. Save it.");
  return saveDraftRow(await currentOrgId(), me.id, d, d.type === "bill");
}

export async function deleteDraft(id: number) {
  const me = await assertAnyApp("sales", "accounts");
  await deleteDraftRow(await currentOrgId(), me.id, parseInput(z.number().int().positive(), id), !!(await loadAccess())?.finance);
}

/**
 * Everything the editor shows once a customer is picked: billing details, contacts, deals, what they owe and their limit,
 * their last invoice, money held in advance, and their other quotes. `quoteId`: see customerChoices.
 */
export async function customerInfo(companyId: number, quoteId?: number) {
  await assertAnyApp("sales", "accounts");
  // refuses a customer the person may not see
  const choices = await customerChoices(companyId, quoteId);
  const v = await currentViewer(true);
  const C = schema.companies;
  const Q = schema.quotes;
  const I = schema.invoices;
  const [[c], balance, advances, [last], quotes] = await Promise.all([
    db.select({ name: C.name, address: C.address, emirate: C.emirate, trn: C.trn, phone: C.phone, creditLimit: C.creditLimit }).from(C).where(eq(C.id, companyId)),
    companyBalance(companyId),
    customerAdvances(companyId),
    db.select({ number: I.number, date: I.issueDate, total: I.total }).from(I).where(and(eq(I.companyId, companyId), eq(I.status, "issued"))).orderBy(desc(I.issueDate), desc(I.id)).limit(1),
    db
      .select({ id: Q.id, number: Q.number, status: Q.status, total: Q.total, date: sql<string>`(${Q.createdAt} AT TIME ZONE 'Asia/Dubai')::date::text` })
      .from(Q)
      .where(and(eq(Q.companyId, companyId), quoteVisible(v, { dealId: Q.dealId, ownerId: Q.ownerId, createdBy: Q.createdBy })))
      .orderBy(desc(Q.createdAt))
      .limit(12),
  ]);
  if (!c) throw new UserError("That customer no longer exists.");
  return {
    ...choices,
    name: c.name,
    address: c.address || (c.emirate ? `${c.emirate}, United Arab Emirates` : ""),
    trn: c.trn,
    phone: c.phone,
    creditLimit: c.creditLimit,
    owed: balance.owed,
    overdue: balance.overdue,
    advances: advances.map((a) => ({ id: a.id, number: a.number, paidOn: a.paidOn, left: round2(a.left) })),
    last: last ?? null,
    quotes,
  };
}
export type CustomerInfo = Awaited<ReturnType<typeof customerInfo>>;

/** What a project's invoice can bill, once the project is picked. */
export async function billingOf(dealId: number) {
  await assertFinance();
  const id = parseInput(z.number().int().positive(), dealId);
  await assertDeal(id, true);
  return projectBilling(id);
}

/** The lines of a quote or a deal, to bring into the document being typed. */
export async function linesToCopy(from: { quoteId?: number; dealId?: number }): Promise<SavedLine[]> {
  await assertAnyApp("sales", "accounts");
  if (from.quoteId) {
    const id = parseInput(z.number().int().positive(), from.quoteId);
    if (!(await getQuote(id, await currentViewer(true)))) throw new UserError("That quote no longer exists, or is not yours.");
    return (await quoteLines(id)).map((l) => ({ ...l, cost: l.costAed }));
  }
  const dealId = parseInput(z.number().int().positive(), from.dealId);
  await assertDeal(dealId, true);
  const lines = await dealItemsOf(dealId);
  if (lines.length) return lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed, supplierName: l.supplierName, itemId: l.itemId, itemSku: l.itemSku }));
  // a deal quoted on the quote page keeps its lines there
  const [q] = await db.select({ id: schema.quotes.id }).from(schema.quotes).where(eq(schema.quotes.dealId, dealId)).orderBy(desc(schema.quotes.createdAt)).limit(1);
  return q ? (await quoteLines(q.id)).map((l) => ({ ...l, cost: l.costAed })) : [];
}
