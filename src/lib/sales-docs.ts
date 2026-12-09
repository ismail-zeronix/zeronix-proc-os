import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { allowedApps } from "@/lib/apps";
import { audit } from "@/lib/audit";
import { assertDeal, canSeeCompany, currentViewer } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { assertSameVersion, consumeDraft, editorFields } from "@/lib/doc-drafts";
import { recordRevision } from "@/lib/doc-edit";
import type { Snapshot } from "@/lib/doc-edit-rules";
import { nextSeq } from "@/lib/doc-numbers";
import { termsLabel, yearNumber } from "@/lib/invoicing";
import { lineItems } from "@/lib/items-check";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { costFields, discountFields, money, quoteNumber, quoteStatusLabel, round2, totals } from "@/lib/quotation";
import { acceptQuote } from "@/lib/quote-accept";
import { trnProblem } from "@/lib/sales";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { dayString, toFils, toQty2 } from "@/lib/validation";

/** Saving a quote and turning it into a sales order, each inside the caller's transaction (a direct order does both in one). */

export const quoteLineSchema = z.object({
  description: z.string().trim().min(1, "Describe each line").max(500),
  qty: z.number().positive("Quantity must be above zero").max(100000).transform(toQty2),
  costAed: z.number().min(0).max(1e9).transform(toFils).nullable().optional(),
  unitPriceAed: z.number().positive("Every line needs a selling price").max(1e9).transform(toFils),
  supplierName: z.string().trim().max(160).default(""),
  /** The price before a discount, and the discount (the unit price is after it). */
  listPrice: z.number().min(0).max(1e9).nullable().optional(),
  discountPct: z.number().min(0).max(99.99).nullable().optional(),
  lineKind: z.enum(["product", "service"]).default("product"),
  /** The heading it prints under. */
  section: z.string().trim().max(200).default(""),
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
});

export const saveQuoteSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  /** A CRM deal to link it to (a lead being quoted); leave empty for an instant quote to a customer. */
  dealId: z.number().int().positive().nullable().optional(),
  contactId: z.number().int().positive().nullable().optional(),
  /** The salesperson it is in the name of. */
  ownerId: z.number().int().positive("Pick the salesperson"),
  validUntil: dayString("Pick the valid-until date"),
  termsDays: z.number().int().min(0).max(365),
  vatPct: z.number().min(0).max(100),
  lines: z.array(quoteLineSchema).min(1, "Add at least one line").max(300),
  terms: z.string().trim().max(4000).default(""),
  notes: z.string().trim().max(2000).default(""),
  /** Changing a saved quote: why, kept in its History. */
  reason: z.string().trim().max(300).optional(),
  ...editorFields,
});
export type QuoteValues = z.output<typeof saveQuoteSchema>;

export const convertSchema = z.object({
  customerRef: z.string().trim().max(80).default(""),
  customerRefDate: dayString("Pick a valid date").nullable().optional(),
  termsDays: z.number().int().min(0).max(365),
  deliveryAddress: z.string().trim().max(500).default(""),
  notes: z.string().trim().max(2000).default(""),
});

/** Who saves: an admin may also change a quote that was answered or ordered, and a confirmed order. */
type Saver = { id: number; role: string };

/** The live sales order or invoice a quote became. */
async function convertedTo(tx: Tx | typeof db, quoteId: number): Promise<string | null> {
  const [order] = await tx.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, quoteId), ne(schema.salesOrders.status, "cancelled")));
  if (order) return order.number;
  const [inv] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "cancelled")));
  return inv?.number ?? null;
}

/** A quote that became a sales order or an invoice stays as it is: cancel that instead. */
export async function assertNotConverted(tx: Tx | typeof db, quoteId: number, number?: string) {
  const name = number ? `Quote ${number}` : "This quote";
  const [order] = await tx.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, quoteId), ne(schema.salesOrders.status, "cancelled")));
  if (order) throw new UserError(`${name} became sales order ${order.number} and cannot be changed. Cancel the order instead.`);
  const [inv] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "cancelled")));
  if (inv) throw new UserError(`${name} became invoice ${inv.number} and cannot be changed. Cancel the invoice instead.`);
}

/** The deal's accepted quote and its newest open one (draft or sent, also when past its date). */
export async function quotesInPlay(tx: Tx, dealId: number) {
  const rows = await tx
    .select({ id: schema.quotes.id, number: schema.quotes.number, status: schema.quotes.status })
    .from(schema.quotes)
    .where(eq(schema.quotes.dealId, dealId))
    .orderBy(desc(schema.quotes.createdAt));
  return { accepted: rows.find((q) => q.status === "accepted"), open: rows.find((q) => q.status === "draft" || q.status === "sent") };
}

/** The customer, the salesperson, the contact and the deal of a quote: all must exist, fit together and be the person's to use. */
export async function checkQuote(quoteId: number | null, d: QuoteValues): Promise<void> {
  const v = await currentViewer(true);
  // editing a quote you may see keeps its customer, even one you could not pick yourself (a quote in your name)
  const [current] = quoteId ? await db.select({ companyId: schema.quotes.companyId, status: schema.quotes.status }).from(schema.quotes).where(eq(schema.quotes.id, quoteId)) : [];
  if (current?.companyId !== d.companyId && !(await canSeeCompany(v, d.companyId))) throw new UserError("That customer does not exist or is not yours.");
  // a quote the customer answered keeps its old date
  const answered = current?.status === "accepted" || current?.status === "rejected";
  if (!answered && d.validUntil < dubaiToday()) throw new UserError("The valid-until date is in the past.");
  const [owner] = await db.select({ id: schema.users.id, role: schema.users.role, apps: schema.users.apps, isActive: schema.users.isActive }).from(schema.users).where(eq(schema.users.id, d.ownerId));
  if (!owner?.isActive || !(allowedApps(owner).includes("sales") || allowedApps(owner).includes("accounts"))) throw new UserError("Pick a salesperson who uses Sales or Accounts.");
  if (d.contactId) {
    const [c] = await db.select({ companyId: schema.contacts.companyId }).from(schema.contacts).where(eq(schema.contacts.id, d.contactId));
    if (c?.companyId !== d.companyId) throw new UserError("That contact is not at this customer.");
  }
  const dealId = d.dealId ?? null;
  if (dealId && !answered) {
    await assertDeal(dealId, true);
    const [deal] = await db.select({ companyId: schema.deals.companyId, kind: schema.deals.kind }).from(schema.deals).where(eq(schema.deals.id, dealId));
    if (!deal) throw new UserError("That deal no longer exists.");
    if (deal.companyId !== d.companyId) throw new UserError("That deal belongs to another customer.");
    if (deal.kind === "project") throw new UserError("A project is quoted from its BOQ in Projects.");
  }
}

/** What a quote says, for its History (before and after an edit). */
async function quoteSnapshot(tx: Tx, id: number): Promise<Snapshot> {
  const { quotes: q, quoteItems: i, companies, contacts, users, deals } = schema;
  const [r] = await tx
    .select({ customer: companies.name, contact: contacts.name, salesperson: users.name, deal: deals.title, validUntil: q.validUntil, termsDays: q.termsDays, terms: q.terms, notes: q.notes, vatPct: q.vatPct, subtotal: q.subtotal, vatAmount: q.vatAmount, total: q.total })
    .from(q)
    .leftJoin(companies, eq(companies.id, q.companyId))
    .leftJoin(contacts, eq(contacts.id, q.contactId))
    .leftJoin(users, eq(users.id, q.ownerId))
    .leftJoin(deals, eq(deals.id, q.dealId))
    .where(eq(q.id, id));
  const lines = await tx.select({ section: i.section, description: i.description, qty: i.qty, unitPrice: i.unitPrice }).from(i).where(eq(i.quoteId, id)).orderBy(asc(i.position), asc(i.id));
  return { ...r, lines: lines.map((l) => `${l.section ? `${l.section}: ` : ""}${l.description} · ${l.qty} × ${money(l.unitPrice)}`) };
}

export async function writeQuote(tx: Tx, me: Saver, quoteId: number | null, d: QuoteValues): Promise<{ id: number; number: string; oldDealId: number | null }> {
  const dealId = d.dealId ?? null;
  const t = totals(d.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed ?? null })), d.vatPct);
  const year = Number(dubaiToday().slice(0, 4));
  let id = quoteId;
  let number = "";
  let before: { total: number; status: string; dealId: number | null; says: Snapshot } | null = null;
  // answered, or already an order or invoice: only an admin corrects it, and the deal, its value and its other quotes stay as they are
  let closed = false;
  if (dealId) await tx.execute(sql`SELECT pg_advisory_xact_lock(7012, ${dealId})`);
  if (id) {
    const [q] = await tx.select({ number: schema.quotes.number, status: schema.quotes.status, dealId: schema.quotes.dealId, companyId: schema.quotes.companyId, projectId: schema.projects.id }).from(schema.quotes).leftJoin(schema.projects, eq(schema.projects.dealId, schema.quotes.dealId)).where(eq(schema.quotes.id, id)).for("update", { of: schema.quotes });
    if (!q) throw new UserError("That quote no longer exists.");
    if (q.projectId) throw new UserError("A project's quote is changed from its BOQ in Projects.");
    const became = await convertedTo(tx, id);
    closed = !!became || (q.status !== "draft" && q.status !== "sent");
    if (closed && me.role !== "admin") throw new UserError(became ? `Quote ${q.number} became ${became} and cannot be changed. Ask an admin.` : `Quote ${q.number} was ${quoteStatusLabel(q.status).toLowerCase()} and cannot be changed. Ask an admin.`);
    if (closed && (dealId !== q.dealId || d.companyId !== q.companyId)) throw new UserError("The customer and the deal of this quote stay as they are.");
  }
  if (dealId && !closed) {
    const { accepted, open } = await quotesInPlay(tx, dealId);
    const other = [accepted, open].find((x) => x && x.id !== quoteId);
    if (other) throw new UserError(`Quote ${other.number} is already ${other.status === "accepted" ? "accepted" : "open"} for this deal. Edit that one instead.`);
  }
  await consumeDraft(tx, me.id, d.draftId);
  if (id) {
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, id)).for("update");
    if (!q) throw new UserError("That quote no longer exists.");
    await assertSameVersion(tx, "quote", id, d.version);
    before = { total: q.total, status: q.status, dealId: q.dealId, says: await quoteSnapshot(tx, id) };
    number = q.number;
    await tx
      .update(schema.quotes)
      .set({ dealId, companyId: d.companyId, contactId: d.contactId ?? null, ownerId: d.ownerId, validUntil: d.validUntil, termsDays: d.termsDays, vatPct: d.vatPct, terms: d.terms, notes: d.notes, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t) })
      .where(eq(schema.quotes.id, id));
    await tx.delete(schema.quoteItems).where(eq(schema.quoteItems.quoteId, id));
  } else {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(7011)`);
    const [last] = await tx.select({ n: sql<number>`coalesce(max(${schema.quotes.seq}), 0)` }).from(schema.quotes).where(eq(schema.quotes.year, year));
    const seq = last.n + 1;
    number = quoteNumber(year, seq);
    const [q] = await tx
      .insert(schema.quotes)
      .values({ year, seq, number, dealId, companyId: d.companyId, contactId: d.contactId ?? null, ownerId: d.ownerId, validUntil: d.validUntil, termsDays: d.termsDays, vatPct: d.vatPct, terms: d.terms, notes: d.notes, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t), createdBy: me.id })
      .returning({ id: schema.quotes.id });
    id = q.id;
  }
  await lineItems(tx, d.lines.map((l) => l.itemId));
  await tx.insert(schema.quoteItems).values(d.lines.map((l, position) => ({ quoteId: id!, position, description: l.description, qty: l.qty, unitPrice: l.unitPriceAed, costAed: l.costAed ?? null, supplierName: l.supplierName, itemId: l.itemId ?? null, lineKind: l.lineKind, section: l.section, ...discountFields({ ...l, unitPrice: l.unitPriceAed }) })));
  if (before) {
    const orgId = await currentOrgId();
    await setTxOrg(tx, orgId);
    await recordRevision(tx, { orgId, userId: me.id, docType: "quote", docId: id, docNumber: number, reason: d.reason || "No reason given", before: before.says, after: await quoteSnapshot(tx, id) });
  }
  // the deal is now worth what we quoted (before VAT)
  if (dealId && !closed) await tx.update(schema.deals).set({ valueAed: t.subtotal }).where(eq(schema.deals.id, dealId));
  await tx.insert(schema.activities).values({
    type: "system",
    body: before
      ? `Quote ${number} updated: ${money(round2(before.total))} to ${money(t.total)} with VAT (${d.lines.length} item${d.lines.length === 1 ? "" : "s"}).${d.reason ? ` Why: ${d.reason}${/[.!?]$/.test(d.reason) ? "" : "."}` : ""}${before.status === "sent" ? " Send it to the customer again." : ""}`
      : `Quote ${number} made: ${money(t.total)} with VAT (${d.lines.length} item${d.lines.length === 1 ? "" : "s"})${dealId ? "" : ", an instant quote"}.`,
    dealId,
    companyId: d.companyId,
    userId: me.id,
  });
  return { id: id!, number, oldDealId: before?.dealId ?? null };
}

export const saveOrderSchema = convertSchema.omit({ customerRefDate: true }).extend({
  contactId: z.number().int().positive().nullable().optional(),
  vatPct: z.number().min(0).max(100),
  lines: saveQuoteSchema.shape.lines,
  reason: z.string().trim().max(300).optional(),
  ...editorFields,
});

/** What an order says, for its History. */
async function orderSnapshot(tx: Tx, id: number): Promise<Snapshot> {
  const { salesOrders: o, salesOrderItems: i, contacts } = schema;
  const [r] = await tx
    .select({ contact: contacts.name, customerRef: o.customerRef, termsDays: o.termsDays, deliveryAddress: o.deliveryAddress, notes: o.notes, vatPct: o.vatPct, subtotal: o.subtotal, vatAmount: o.vatAmount, total: o.total })
    .from(o)
    .leftJoin(contacts, eq(contacts.id, o.contactId))
    .where(eq(o.id, id));
  const lines = await tx.select({ section: i.section, description: i.description, qty: i.qty, unitPrice: i.unitPrice }).from(i).where(eq(i.orderId, id)).orderBy(asc(i.position), asc(i.id));
  return { ...r, lines: lines.map((l) => `${l.section ? `${l.section}: ` : ""}${l.description} · ${l.qty} × ${money(l.unitPrice)}`) };
}

/**
 * An admin corrects a confirmed order. Its quote stays what the customer accepted, and an invoice already made from it
 * stays as issued. The deal is worth what the order says, until it is invoiced.
 */
export async function writeOrder(tx: Tx, me: Saver, orderId: number, d: z.output<typeof saveOrderSchema>): Promise<{ id: number; number: string; dealId: number | null }> {
  if (me.role !== "admin") throw new UserError("Only an admin can change a confirmed sales order.");
  const O = schema.salesOrders;
  const L = schema.salesOrderItems;
  await consumeDraft(tx, me.id, d.draftId);
  const [o] = await tx.select().from(O).where(eq(O.id, orderId)).for("update");
  if (!o) throw new UserError("That order no longer exists.");
  if (o.status === "cancelled") throw new UserError("This order was cancelled and cannot be changed.");
  await assertSameVersion(tx, "order", orderId, d.version);
  if (d.contactId) {
    const [c] = await tx.select({ companyId: schema.contacts.companyId }).from(schema.contacts).where(eq(schema.contacts.id, d.contactId));
    if (c?.companyId !== o.companyId) throw new UserError("That contact is not at this customer.");
  }
  const before = await orderSnapshot(tx, orderId);
  const t = totals(d.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed ?? null })), d.vatPct);
  await tx
    .update(O)
    .set({ contactId: d.contactId ?? null, customerRef: d.customerRef, termsDays: d.termsDays, deliveryAddress: d.deliveryAddress, notes: d.notes, vatPct: d.vatPct, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t) })
    .where(eq(O.id, orderId));
  await lineItems(tx, d.lines.map((l) => l.itemId));
  const old = await tx.delete(L).where(eq(L.orderId, orderId)).returning({ itemId: L.itemId, serials: L.serials });
  // serial numbers set aside for an item stay with it
  const serialsOf = (itemId: number | null | undefined, qty: number) => {
    const at = itemId ? old.findIndex((x) => x.itemId === itemId && x.serials.length > 0) : -1;
    return at < 0 ? [] : old.splice(at, 1)[0].serials.slice(0, Math.floor(qty));
  };
  await tx.insert(L).values(d.lines.map((l, position) => ({ orderId, position, description: l.description, qty: l.qty, unitPrice: l.unitPriceAed, itemId: l.itemId ?? null, estCost: l.costAed ?? null, lineKind: l.lineKind, section: l.section, serials: serialsOf(l.itemId, l.qty), ...discountFields({ ...l, unitPrice: l.unitPriceAed }) })));
  const orgId = await currentOrgId();
  await setTxOrg(tx, orgId);
  await recordRevision(tx, { orgId, userId: me.id, docType: "order", docId: orderId, docNumber: o.number, reason: d.reason || "No reason given", before, after: await orderSnapshot(tx, orderId) });
  if (o.dealId && o.status !== "invoiced") await tx.update(schema.deals).set({ valueAed: t.subtotal }).where(eq(schema.deals.id, o.dealId));
  await tx.insert(schema.activities).values({
    type: "system",
    body: `Order ${o.number} changed: ${money(round2(o.total))} to ${money(t.total)} with VAT.${d.reason ? ` Why: ${d.reason}${/[.!?]$/.test(d.reason) ? "" : "."}` : ""}`,
    dealId: o.dealId,
    companyId: o.companyId,
    userId: me.id,
  });
  return { id: orderId, number: o.number, dealId: o.dealId };
}

/** Lines and totals are copied, so the order never changes when the quote changes later. */
export async function orderFromQuote(tx: Tx, me: { id: number }, quoteId: number, d: z.output<typeof convertSchema>): Promise<{ id: number; number: string; dealId: number | null; accepted: boolean }> {
  const year = Number(dubaiToday().slice(0, 4));
  const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).for("update");
  if (!q) throw new UserError("That quote no longer exists.");
  if (q.status === "rejected") throw new UserError("This quote was rejected. Set it back to Sent first if the customer changed their mind.");
  const [existing] = await tx.select({ id: schema.salesOrders.id, number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, quoteId), ne(schema.salesOrders.status, "cancelled")));
  if (existing) throw new UserError(`This quote is already order ${existing.number}.`);
  const [invoiced] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "cancelled")));
  if (invoiced) throw new UserError(`This quote is already invoice ${invoiced.number}.`);
  // an instant quote has no deal: the customer and contact come from the quote
  const [deal] = q.dealId ? await tx.select().from(schema.deals).where(eq(schema.deals.id, q.dealId)) : [];
  const [company] = await tx.select({ name: schema.companies.name, trn: schema.companies.trn }).from(schema.companies).where(eq(schema.companies.id, q.companyId));
  if (!company) throw new UserError("This quote has no customer.");
  const badTrn = trnProblem(company.trn);
  if (badTrn) throw new UserError(`${badTrn} Fix ${company.name}'s billing details in Sales › Customers before making the order.`);
  const items = await tx.select().from(schema.quoteItems).where(eq(schema.quoteItems.quoteId, quoteId)).orderBy(asc(schema.quoteItems.position), asc(schema.quoteItems.id));
  if (!items.length) throw new UserError("This quote has no lines.");

  const seq = await nextSeq(tx, "order", schema.salesOrders, schema.salesOrders.year, schema.salesOrders.seq, year);
  const number = yearNumber("ZSO", year, seq);
  const [order] = await tx
    .insert(schema.salesOrders)
    .values({
      year,
      seq,
      number,
      quoteId,
      dealId: q.dealId,
      companyId: q.companyId,
      contactId: q.contactId ?? deal?.contactId ?? null,
      customerRef: d.customerRef,
      customerRefDate: d.customerRefDate ?? null,
      termsDays: d.termsDays,
      vatPct: q.vatPct,
      subtotal: q.subtotal,
      vatAmount: q.vatAmount,
      total: q.total,
      costTotal: q.costTotal,
      soldWithCost: q.soldWithCost,
      uncostedLines: q.uncostedLines,
      deliveryAddress: d.deliveryAddress,
      notes: d.notes,
      createdBy: me.id,
    })
    .returning({ id: schema.salesOrders.id });
  await tx.insert(schema.salesOrderItems).values(items.map((i, position) => ({ orderId: order.id, position, description: i.description, qty: i.qty, unitPrice: i.unitPrice, itemId: i.itemId, estCost: i.costAed, listPrice: i.listPrice, discountPct: i.discountPct, lineKind: i.lineKind, section: i.section })));

  // the same acceptance rule as the quote page (lib/quote-accept.ts): other open quotes rejected, deal Won
  const accepted = await acceptQuote(tx, { quoteId, userId: me.id, via: `order ${number}` });
  await tx.insert(schema.activities).values({
    type: "system",
    body: `Order ${number} made from quote ${q.number}: ${money(q.total)} with VAT, ${termsLabel(d.termsDays).toLowerCase()}${d.customerRef ? `, customer PO ${d.customerRef}` : ""}.`,
    dealId: q.dealId,
    companyId: q.companyId,
    userId: me.id,
  });
  await audit(tx, { userId: me.id, action: "order.create", entity: "sales_order", entityId: order.id, summary: `${number} made from ${q.number}: ${money(q.total)}`, after: { quoteId, total: q.total, termsDays: d.termsDays, customerRef: d.customerRef } });
  return { id: order.id, number, dealId: q.dealId, accepted: accepted.changed };
}
