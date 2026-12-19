"use server";

import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { dayString, toAmount, toQty, unitFields } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertAccess, assertCan, assertSees } from "@/lib/access/guard";
import { assertDeal, assertDealOf, canSeeCompany, currentViewer, dealVisible } from "@/lib/auth/visibility";
import { personCan } from "@/lib/access/people";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { orderedBoq } from "@/lib/boq";
import { PROJECT_VALID_DAYS } from "@/lib/proposal";
import { addDays, costFields, isQuoteStatus, marginOf, quoteStatusLabel, totals, type QuoteStatus } from "@/lib/quotation";
import { quoteDecided } from "@/lib/notifications/events";
import { acceptQuote, unwinDeal } from "@/lib/quote-accept";
import { audit } from "@/lib/audit";
import { snapshotForQuote } from "@/lib/proposals-data";
import { quoteDefaults } from "@/lib/quotes-data";
import { stageLabel } from "@/lib/sales";
import { spendDraft } from "@/lib/drafts";
import { lineUnit, unitChoices, type LineUnit } from "@/lib/item-units";
import { assertUnits, lineItems } from "@/lib/items-check";
import { addressText } from "@/lib/contacts/address";
import { parseInput, UserError } from "@/lib/user-error";
import { isAdmin } from "@/modules/role-keys";
import { exact, money, roundMoney } from "@/lib/money";
import { companyBook, companyVat } from "@/lib/org";

const price = z.number().min(0).max(1e9).transform(toAmount);

function refresh(dealId?: number | null) {
  revalidatePath("/", "layout");
  if (dealId) revalidatePath(`/crm/deals/${dealId}`);
  revalidatePath("/");
}

const itemSchema = z.object({
  description: z.string().trim().min(1, "Describe the item").max(400),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty),
  /** Our cost per unit in AED, when known. */
  costAed: price.nullable().optional(),
  unitPriceAed: price,
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
});
export type ItemInput = z.input<typeof itemSchema>;

/** A line's values checked, with the first problem as one plain sentence for the toast (not a JSON dump). */
function parseItem(input: ItemInput) {
  const r = itemSchema.safeParse(input);
  if (!r.success) throw new UserError(r.error.issues[0]?.message ?? "Check the line.");
  return r.data;
}

async function nextPosition(dealId: number): Promise<number> {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.dealItems.position}), -1) + 1` }).from(schema.dealItems).where(eq(schema.dealItems.dealId, dealId));
  return r.n;
}

async function dealExists(dealId: number) {
  const [d] = await db.select({ id: schema.deals.id }).from(schema.deals).where(eq(schema.deals.id, dealId));
  if (!d) throw new UserError("That deal no longer exists.");
}

/** Adds a line typed by hand (price in AED before VAT; cost is optional). */
export async function addItem(dealId: number, input: ItemInput) {
  await assertCan("quotes.make", "leads.edit");
  await assertDeal(dealId);
  const d = parseItem(input);
  await dealExists(dealId);
  await lineItems(db, [d.itemId]);
  await db.insert(schema.dealItems).values({
    dealId,
    position: await nextPosition(dealId),
    description: d.description,
    itemId: d.itemId ?? null,
    qty: d.qty,
    costAed: d.costAed ?? null,
    marginPct: marginOf(d.costAed, d.unitPriceAed),
    unitPriceAed: d.unitPriceAed,
  });
  refresh(dealId);
}

export async function updateItem(itemId: number, input: ItemInput) {
  await assertCan("quotes.make", "leads.edit");
  await assertDealOf("deal_items", itemId);
  const d = parseItem(input);
  await lineItems(db, [d.itemId]);
  const [row] = await db.update(schema.dealItems)
    .set({ description: d.description, qty: d.qty, costAed: d.costAed ?? null, marginPct: marginOf(d.costAed, d.unitPriceAed), unitPriceAed: d.unitPriceAed, ...(d.itemId !== undefined ? { itemId: d.itemId } : {}) })
    .where(eq(schema.dealItems.id, itemId))
    .returning({ dealId: schema.dealItems.dealId });
  if (row) refresh(row.dealId);
}

export async function deleteItem(itemId: number) {
  await assertCan("quotes.make", "leads.edit");
  await assertDealOf("deal_items", itemId);
  const [row] = await db.delete(schema.dealItems).where(eq(schema.dealItems.id, itemId)).returning({ dealId: schema.dealItems.dealId });
  if (row) refresh(row.dealId);
}

const PROJECT_QUOTE_TERMS = "Scope, payment schedule, timeline, warranty, exclusions and terms as set out in the attached proposal.";

const quoteInput = z.object({
  validDays: z.number().int().min(1).max(180).optional(),
  vatPct: z.number().min(0).max(30).optional(),
  terms: z.string().trim().max(2000).optional(),
});

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A quote that became a sales order or an invoice stays as it is: cancel that instead. */
async function assertNotConverted(tx: Tx | typeof db, quoteId: number, number?: string) {
  const name = number ? `Quote ${number}` : "This quote";
  const [order] = await tx.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(and(eq(schema.salesOrders.quoteId, quoteId), ne(schema.salesOrders.status, "cancelled")));
  if (order) throw new UserError(`${name} became sales order ${order.number} and cannot be changed. Cancel the order instead.`);
  const [inv] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "cancelled")));
  if (inv) throw new UserError(`${name} became invoice ${inv.number} and cannot be changed. Cancel the invoice instead.`);
}

/**
 * The deal's lines, checked: at least one, and every line has a selling price. For a project the lines come in BOQ
 * section order, and optional extras are left out (they are offered on the proposal, not part of the quoted total).
 */
async function pricedLines(tx: Tx, dealId: number) {
  const all = await tx.select().from(schema.dealItems).where(eq(schema.dealItems.dealId, dealId)).orderBy(schema.dealItems.position, schema.dealItems.id);
  const [project] = await tx
    .select({ sections: schema.projects.boqSections })
    .from(schema.projects)
    .innerJoin(schema.deals, eq(schema.deals.id, schema.projects.dealId))
    .where(and(eq(schema.projects.dealId, dealId), eq(schema.deals.kind, "project")));
  const items = project ? orderedBoq(all, project.sections).filter((i) => !i.optional) : all;
  if (!items.length) throw new UserError("Add at least one item before making a quote.");
  const unpriced = items.find((i) => !(i.unitPriceAed > 0));
  if (unpriced) throw new UserError(`"${unpriced.description.slice(0, 40)}" has no selling price yet.`);
  return items;
}

/** The deal's accepted quote and its newest open one (draft or sent, also when past its date). */
async function quotesInPlay(tx: Tx, dealId: number) {
  const rows = await tx
    .select({ id: schema.quotes.id, number: schema.quotes.number, status: schema.quotes.status })
    .from(schema.quotes)
    .where(eq(schema.quotes.dealId, dealId))
    .orderBy(desc(schema.quotes.createdAt));
  return { accepted: rows.find((q) => q.status === "accepted"), open: rows.find((q) => q.status === "draft" || q.status === "sent") };
}

/**
 * Turns the deal's lines into a numbered quote. The lines are copied, so later edits to the deal never change a quote that
 * was already made. Two people saving at once cannot get the same number.
 * A deal has one quote in play: while one is open it is revised (reviseQuote), and after one is accepted no new one is made.
 */
export async function createQuote(dealId: number, input: z.input<typeof quoteInput> = {}) {
  // project quotes are made from the BOQ in the Projects app
  const me = await assertCan("quotes.make");
  await assertDeal(dealId);
  const d = parseInput(quoteInput, input);
  const defaults = await quoteDefaults();
  const today = dubaiToday();
  const vatPct = (await companyVat()) ? (d.vatPct ?? defaults.vatPct) : 0;

  const result = await db.transaction(async (tx) => {
    const [deal] = await tx
      .select({ title: schema.deals.title, companyId: schema.deals.companyId, personId: schema.deals.personId, ownerId: schema.deals.ownerId, kind: schema.deals.kind })
      .from(schema.deals)
      .where(eq(schema.deals.id, dealId));
    if (!deal) throw new UserError("That deal no longer exists.");
    // one quote at a time per deal (the lock stops two clicks at once from both getting through)
    await tx.execute(sql`SELECT pg_advisory_xact_lock(7012, ${dealId})`);
    const { accepted, open } = await quotesInPlay(tx, dealId);
    if (accepted) throw new UserError(`Quote ${accepted.number} was already accepted for this deal, so no new quote is needed.`);
    if (open) throw new UserError(`Quote ${open.number} is still open. Update it instead, or mark it rejected to start a new one.`);
    const items = await pricedLines(tx, dealId);

    const number = await takeNumber(tx, "quote", today);
    const t = totals(items.map((i) => ({ qty: i.qty, unitPrice: i.unitPriceAed, cost: i.costAed })), vatPct, (await companyBook()).decimals);
    // project quotes stay open longer: the customer has a site and a scope to agree
    const validUntil = addDays(today, d.validDays ?? (deal.kind === "project" ? PROJECT_VALID_DAYS : defaults.validDays));

    const [quote] = await tx
      .insert(schema.quotes)
      .values({
        number,
        dealId,
        companyId: deal.companyId,
        personId: deal.personId,
        ownerId: deal.ownerId ?? me.id,
        validUntil,
        vatPct,
        // a project's warranty, exclusions and conditions are written in its proposal, not in the product terms
        terms: d.terms ?? (deal.kind === "project" ? PROJECT_QUOTE_TERMS : defaults.terms),
        subtotal: t.subtotal,
        vatAmount: t.vat,
        total: t.total,
        ...costFields(t),
        createdBy: me.id,
      })
      .returning({ id: schema.quotes.id });
    await tx.insert(schema.quoteItems).values(items.map((i, position) => ({ quoteId: quote.id, position, description: i.description, qty: i.qty, unitPrice: i.unitPriceAed, section: i.section, unit: i.unit, costAed: i.costAed, supplierName: i.supplierName, itemId: i.itemId })));
    // a project quote carries its proposal, frozen as it is now (the quote print, PDF and email show it)
    await snapshotForQuote(tx, dealId, { id: quote.id, number, vatPct, validUntil }, me.id);
    // the deal is now worth what we quoted (before VAT)
    await tx.update(schema.deals).set({ valueAed: t.subtotal }).where(eq(schema.deals.id, dealId));
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Quote ${number} made: ${money(t.total, await companyBook())}${vatPct > 0 ? " with VAT" : ""} (${items.length} item${items.length === 1 ? "" : "s"}).`,
      dealId,
      companyId: deal.companyId,
      userId: me.id,
    });
    return { id: quote.id, number };
  });
  refresh(dealId);
  return result;
}

/**
 * Rewrites an open quote (draft or sent) with the deal's current lines, keeping its number and status, so a changed price or
 * quantity does not need a second quote. Validity starts again from today. If it was already sent, send it again.
 */
export async function reviseQuote(quoteId: number) {
  const me = await assertCan("quotes.edit");
  await assertDealOf("quotes", quoteId);
  const defaults = await quoteDefaults();
  const result = await db.transaction(async (tx) => {
    const [q] = await tx
      .select({ number: schema.quotes.number, status: schema.quotes.status, dealId: schema.quotes.dealId, vatPct: schema.quotes.vatPct, total: schema.quotes.total })
      .from(schema.quotes)
      .where(eq(schema.quotes.id, quoteId))
      .for("update");
    if (!q) throw new UserError("That quote no longer exists.");
    if (q.dealId == null) throw new UserError(`Quote ${q.number} has no deal: change it on the quote page (Edit).`);
    const dealId = q.dealId;
    if (q.status !== "draft" && q.status !== "sent") throw new UserError(`Quote ${q.number} was ${quoteStatusLabel(q.status).toLowerCase()} and cannot be changed.`);
    await assertNotConverted(tx, quoteId, q.number);
    const [deal] = await tx.select({ companyId: schema.deals.companyId, kind: schema.deals.kind }).from(schema.deals).where(eq(schema.deals.id, dealId));
    const items = await pricedLines(tx, dealId);
    const t = totals(items.map((i) => ({ qty: i.qty, unitPrice: i.unitPriceAed, cost: i.costAed })), q.vatPct, (await companyBook()).decimals);
    const validUntil = addDays(dubaiToday(), deal.kind === "project" ? PROJECT_VALID_DAYS : defaults.validDays);

    await tx.delete(schema.quoteItems).where(eq(schema.quoteItems.quoteId, quoteId));
    await tx.insert(schema.quoteItems).values(items.map((i, position) => ({ quoteId, position, description: i.description, qty: i.qty, unitPrice: i.unitPriceAed, section: i.section, unit: i.unit, costAed: i.costAed, supplierName: i.supplierName, itemId: i.itemId })));
    await snapshotForQuote(tx, dealId, { id: quoteId, number: q.number, vatPct: q.vatPct, validUntil }, me.id);
    await tx
      .update(schema.quotes)
      .set({ subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t), validUntil })
      .where(eq(schema.quotes.id, quoteId));
    await tx.update(schema.deals).set({ valueAed: t.subtotal }).where(eq(schema.deals.id, dealId));
    await tx.insert(schema.activities).values({
      type: "note",
      body: `Quote ${q.number} updated: ${money(exact(q.total), await companyBook())} to ${money(t.total, await companyBook())}${q.vatPct > 0 ? " with VAT" : ""} (${items.length} item${items.length === 1 ? "" : "s"}).${q.status === "sent" ? " Send it to the customer again." : ""}`,
      dealId,
      companyId: deal.companyId,
      userId: me.id,
    });
    return { id: quoteId, number: q.number, dealId, wasSent: q.status === "sent" };
  });
  refresh(result.dealId);
  revalidatePath(`/quotes/${quoteId}`);
  return result;
}

const quotePatch = z.object({
  validUntil: dayString("Pick a valid date").optional(),
  terms: z.string().trim().max(2000).optional(),
});

/** Change the valid-until date or the terms of a quote that is still a draft or waiting for an answer. */
export async function updateQuote(quoteId: number, patch: z.input<typeof quotePatch>) {
  await assertCan("quotes.edit");
  await assertDealOf("quotes", quoteId);
  const d = parseInput(quotePatch, patch);
  const [q] = await db.select({ status: schema.quotes.status, dealId: schema.quotes.dealId }).from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new UserError("That quote no longer exists.");
  if (q.status === "accepted" || q.status === "rejected") throw new UserError("A quote the customer has answered cannot be changed.");
  const set: Partial<typeof schema.quotes.$inferInsert> = {};
  if (d.validUntil) set.validUntil = d.validUntil;
  if (d.terms !== undefined) set.terms = d.terms;
  if (Object.keys(set).length) await db.update(schema.quotes).set(set).where(eq(schema.quotes.id, quoteId));
  refresh(q.dealId);
  revalidatePath(`/quotes/${quoteId}`);
}

const BEFORE_QUOTED = new Set(["new", "contacted", "requirement", "sourcing"]);

/**
 * Sent: the deal moves to "Quote sent" if it was earlier than that. Accepted: the deal is Won at the quoted amount.
 * Rejected: the deal stays where it is, so the salesperson decides between negotiating and marking it Lost.
 * Every change is written to the deal's timeline. ("Expired" is never stored: a sent quote past its date just shows as expired.)
 */
export async function setQuoteStatus(quoteId: number, status: string) {
  const me = await assertCan("quotes.edit");
  await assertDealOf("quotes", quoteId);
  if (!isQuoteStatus(status) || status === "expired") throw new UserError("Pick Draft, Sent, Accepted or Rejected.");
  const next: QuoteStatus = status;
  const result = await db.transaction(async (tx) => {
    const [q] = await tx
      .select({ number: schema.quotes.number, status: schema.quotes.status, dealId: schema.quotes.dealId, companyId: schema.quotes.companyId, subtotal: schema.quotes.subtotal, total: schema.quotes.total })
      .from(schema.quotes)
      .where(eq(schema.quotes.id, quoteId))
      .for("update");
    if (!q) throw new UserError("That quote no longer exists.");
    if (q.status === next) return { dealId: q.dealId, stage: null as string | null, changed: false };
    await assertNotConverted(tx, quoteId);
    const book = await companyBook();
    const note = () =>
      tx.insert(schema.activities).values({ type: "note", body: `Quote ${q.number} marked ${quoteStatusLabel(next).toLowerCase()} (${money(exact(q.total), book)}).`, dealId: q.dealId, companyId: q.companyId, userId: me.id });
    // accepted: the one rule every entry point uses (lib/quote-accept.ts)
    if (next === "accepted") {
      const r = await acceptQuote(tx, { quoteId, userId: me.id, allowRejected: true });
      await note();
      return { dealId: q.dealId, stage: r.dealId ? "won" : null, changed: r.changed };
    }
    // an instant quote has no deal: no stage to move, no other quotes to keep in line
    const [deal] = q.dealId ? await tx.select({ stage: schema.deals.stage }).from(schema.deals).where(eq(schema.deals.id, q.dealId)) : [];
    const now = new Date();
    // keep one quote in play per deal
    const others = q.dealId
      ? await tx
          .select({ id: schema.quotes.id, number: schema.quotes.number, status: schema.quotes.status })
          .from(schema.quotes)
          .where(and(eq(schema.quotes.dealId, q.dealId), ne(schema.quotes.id, quoteId)))
      : [];
    const otherAccepted = others.find((o) => o.status === "accepted");
    if (otherAccepted && next !== "rejected") throw new UserError(`Quote ${otherAccepted.number} is already accepted for this deal.`);
    const otherOpen = others.filter((o) => o.status === "draft" || o.status === "sent");
    if (otherOpen.length && (next === "draft" || next === "sent"))
      throw new UserError(`Quote ${otherOpen[0].number} is already open for this deal. Update that one, or mark it rejected first.`);
    await tx
      .update(schema.quotes)
      .set({
        status: next,
        sentAt: next === "sent" ? now : next === "draft" ? null : undefined,
        decidedAt: next === "rejected" ? now : null,
      })
      .where(eq(schema.quotes.id, quoteId));
    let movedTo: string | null = null;
    // it was the accepted quote: the deal it won is open again
    if (q.status === "accepted") movedTo = await unwinDeal(tx, { dealId: q.dealId, companyId: q.companyId, userId: me.id, why: `quote ${q.number} ${quoteStatusLabel(next).toLowerCase()}` });
    if (deal && q.dealId && next === "sent" && BEFORE_QUOTED.has(deal.stage)) {
      movedTo = "quoted";
      await tx.update(schema.deals).set({ stage: movedTo, stageChangedAt: now, closedAt: null, lostReason: "" }).where(eq(schema.deals.id, q.dealId));
      await tx.insert(schema.activities).values({
        type: "stage",
        body: `Moved from ${stageLabel(deal.stage)} to ${stageLabel(movedTo)} (quote ${q.number} ${quoteStatusLabel(next).toLowerCase()}).`,
        dealId: q.dealId,
        companyId: q.companyId,
        userId: me.id,
      });
    }
    await note();
    await audit(tx, { userId: me.id, action: "quote.status", entity: "quote", entityId: quoteId, summary: `${q.number}: ${quoteStatusLabel(q.status)} to ${quoteStatusLabel(next)}`, before: { status: q.status }, after: { status: next } });
    return { dealId: q.dealId, stage: movedTo, changed: true };
  });
  if (result.changed && (next === "accepted" || next === "rejected")) await quoteDecided(quoteId, next, me.id);
  refresh(result.dealId);
  revalidatePath(`/quotes/${quoteId}`);
  return { dealId: result.dealId, stage: result.stage };
}

/** A draft can be removed by anyone in Sales or Accounts; a quote that was sent can only be removed by an admin. */
export async function deleteQuote(quoteId: number) {
  const me = await assertCan("quotes.cancel");
  await assertDealOf("quotes", quoteId);
  const [q] = await db.select({ status: schema.quotes.status, dealId: schema.quotes.dealId, number: schema.quotes.number, total: schema.quotes.total, companyId: schema.quotes.companyId }).from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) return;
  await assertNotConverted(db, quoteId);
  const [past] = await db.select({ number: schema.salesOrders.number }).from(schema.salesOrders).where(eq(schema.salesOrders.quoteId, quoteId)).limit(1);
  if (past) throw new UserError(`This quote keeps the history of cancelled order ${past.number}. Mark it rejected instead.`);
  if (q.status !== "draft" && !isAdmin(me.role)) throw new UserError("Only an admin can delete a quote that was sent. Mark it rejected instead.");
  await db.transaction(async (tx) => {
    await audit(tx, { userId: me.id, action: "quote.delete", entity: "quote", entityId: quoteId, summary: `${q.number} (${quoteStatusLabel(q.status)}, ${money(q.total, await companyBook())}) deleted`, before: q });
    await tx.delete(schema.quotes).where(eq(schema.quotes.id, quoteId));
  });
  refresh(q.dealId);
}

// ---------- the quote page (Sales › Quotes › New / Edit) ----------

const lineSchema = z.object({
  description: z.string().trim().min(1, "Describe each line").max(400),
  qty: z.number().positive("Quantity must be above zero").max(1e7).transform(toQty),
  ...unitFields,
  costAed: price.nullable().optional(),
  unitPriceAed: z.number().positive("Every line needs a selling price").max(1e9).transform(toAmount),
  supplierName: z.string().trim().max(160).default(""),
  /** The item it was picked from (Items), if any. */
  itemId: z.number().int().positive().nullable().optional(),
});

const saveSchema = z.object({
  companyId: z.number().int().positive("Pick the customer"),
  /** A CRM deal to link it to (a lead being quoted); leave empty for an instant quote to a customer. */
  dealId: z.number().int().positive().nullable().optional(),
  personId: z.number().int().positive().nullable().optional(),
  /** The salesperson it is in the name of. */
  ownerId: z.number().int().positive("Pick the salesperson"),
  validUntil: dayString("Pick the valid-until date"),
  termsDays: z.number().int().min(0).max(365),
  vatPct: z.number().min(0).max(100),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(300),
  terms: z.string().trim().max(4000).default(""),
  notes: z.string().trim().max(2000).default(""),
});
export type SaveQuoteInput = z.input<typeof saveSchema>;

/**
 * For someone who may not see cost: each line keeps the cost it had (the same text and item), or takes its item's
 * purchase price, so their save never wipes what the company knows about its margin.
 */
async function keptCosts<L extends { description: string; itemId?: number | null; costAed?: number | null } & LineUnit>(quoteId: number | null, lines: L[]): Promise<L[]> {
  const QI = schema.quoteItems;
  const old = quoteId ? await db.select({ description: QI.description, itemId: QI.itemId, unitPer: QI.unitPer, costAed: QI.costAed }).from(QI).where(eq(QI.quoteId, quoteId)) : [];
  const ids = [...new Set(lines.flatMap((l) => (l.itemId ? [l.itemId] : [])))];
  const items = ids.length ? await db.select({ id: schema.items.id, unit: schema.items.unit, units: schema.items.units, salePrice: schema.items.salePrice, purchasePrice: schema.items.purchasePrice }).from(schema.items).where(inArray(schema.items.id, ids)) : [];
  return lines.map((l) => {
    const per = l.unitPer ?? 1;
    const same = old.find((o) => o.description === l.description && (o.itemId ?? null) === (l.itemId ?? null) && o.unitPer === per);
    const it = items.find((i) => i.id === l.itemId);
    return { ...l, costAed: same ? same.costAed : it ? (unitChoices(it).find((u) => u.per === per)?.purchasePrice ?? null) : null };
  });
}

/**
 * Saves the quote page: a new quote (`quoteId` null) or changes to an open one. The customer is required; the deal is
 * optional, so a customer can be quoted at once without a lead. With a deal, the deal follows (value, timeline) and keeps
 * one quote in play. The salesperson may be someone other than who types it. Lines are kept with their cost, never printed.
 */
export async function saveQuote(quoteId: number | null, input: SaveQuoteInput, draftId?: number | null) {
  const access = await assertAccess("quotes.make");
  const me = access.user;
  if (quoteId) await assertDealOf("quotes", quoteId);
  const r = saveSchema.safeParse(input);
  if (!r.success) throw new UserError(r.error.issues[0]?.message ?? "Check the quote.");
  const d = r.data;
  const dp = (await companyBook()).decimals;
  // prices and costs in the company's decimals, so the quote prints what it adds up to
  d.lines = d.lines.map((l) => ({ ...l, unitPriceAed: roundMoney(l.unitPriceAed, dp), costAed: l.costAed == null ? l.costAed : roundMoney(l.costAed, dp) }));
  const v = await currentViewer();
  // editing a quote you may see keeps its customer, even one you could not pick yourself (a quote in your name)
  const [current] = quoteId ? await db.select({ companyId: schema.quotes.companyId, dealId: schema.quotes.dealId }).from(schema.quotes).where(eq(schema.quotes.id, quoteId)) : [];
  if (current?.companyId !== d.companyId && !(await canSeeCompany(v, d.companyId))) throw new UserError("That customer does not exist or is not yours.");
  if (d.validUntil < dubaiToday()) throw new UserError("The valid-until date is in the past.");
  if (!(await personCan(d.ownerId, "quotes.make"))) throw new UserError("Pick a salesperson who may make quotes.");
  if (d.personId) {
    const [c] = await db.select({ companyId: schema.contactPeople.companyId }).from(schema.contactPeople).where(eq(schema.contactPeople.id, d.personId));
    if (c?.companyId !== d.companyId) throw new UserError("That contact is not at this customer.");
  }
  const dealId = d.dealId ?? null;
  // a quote keeps the deal it had; a new link needs CRM switched on
  if (dealId && dealId !== current?.dealId && !access.features.has("crm")) throw new UserError("CRM is off, so a quote cannot be linked to a deal.");
  if (dealId) {
    await assertDeal(dealId);
    const [deal] = await db.select({ companyId: schema.deals.companyId, kind: schema.deals.kind }).from(schema.deals).where(eq(schema.deals.id, dealId));
    if (!deal) throw new UserError("That deal no longer exists.");
    if (deal.companyId !== d.companyId) throw new UserError("That deal belongs to another customer.");
    if (deal.kind === "project") throw new UserError("A project is quoted from its BOQ in Projects.");
  }
  if (!access.rights.has("margin.see")) d.lines = await keptCosts(quoteId, d.lines);
  // not registered for VAT: no rate, whatever the form sent
  const vatPct = (await companyVat()) ? d.vatPct : 0;
  const t = totals(d.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed ?? null })), vatPct, (await companyBook()).decimals);
  const today = dubaiToday();

  const result = await db.transaction(async (tx) => {
    let id = quoteId;
    let number = "";
    let before: { total: number; status: string; dealId: number | null } | null = null;
    let kept: { itemId: number | null; unit: string; unitPer: number }[] = [];
    if (!quoteId) await spendDraft(tx, me.id, "quote", draftId);
    if (dealId) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7012, ${dealId})`);
      const { accepted, open } = await quotesInPlay(tx, dealId);
      const other = [accepted, open].find((x) => x && x.id !== quoteId);
      if (other) throw new UserError(`Quote ${other.number} is already ${other.status === "accepted" ? "accepted" : "open"} for this deal. Edit that one instead.`);
    }
    if (id) {
      const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, id)).for("update");
      if (!q) throw new UserError("That quote no longer exists.");
      if (q.status !== "draft" && q.status !== "sent") throw new UserError(`Quote ${q.number} was ${quoteStatusLabel(q.status).toLowerCase()} and cannot be changed.`);
      await assertNotConverted(tx, id, q.number);
      before = { total: q.total, status: q.status, dealId: q.dealId };
      number = q.number;
      await tx
        .update(schema.quotes)
        .set({ dealId, companyId: d.companyId, personId: d.personId ?? null, ownerId: d.ownerId, validUntil: d.validUntil, termsDays: d.termsDays, vatPct, terms: d.terms, notes: d.notes, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t) })
        .where(eq(schema.quotes.id, id));
      kept = await tx.select({ itemId: schema.quoteItems.itemId, unit: schema.quoteItems.unit, unitPer: schema.quoteItems.unitPer }).from(schema.quoteItems).where(eq(schema.quoteItems.quoteId, id));
      await tx.delete(schema.quoteItems).where(eq(schema.quoteItems.quoteId, id));
    } else {
      number = await takeNumber(tx, "quote", today);
      const [q] = await tx
        .insert(schema.quotes)
        .values({ number, dealId, companyId: d.companyId, personId: d.personId ?? null, ownerId: d.ownerId, validUntil: d.validUntil, termsDays: d.termsDays, vatPct, terms: d.terms, notes: d.notes, subtotal: t.subtotal, vatAmount: t.vat, total: t.total, ...costFields(t), createdBy: me.id })
        .returning({ id: schema.quotes.id });
      id = q.id;
    }
    await lineItems(tx, d.lines.map((l) => l.itemId));
    await assertUnits(tx, d.lines, kept);
    await tx.insert(schema.quoteItems).values(d.lines.map((l, position) => ({ quoteId: id!, position, description: l.description, qty: l.qty, ...lineUnit(l), unitPrice: l.unitPriceAed, costAed: l.costAed ?? null, supplierName: l.supplierName, itemId: l.itemId ?? null })));
    // the deal is now worth what we quoted (before VAT)
    if (dealId) await tx.update(schema.deals).set({ valueAed: t.subtotal }).where(eq(schema.deals.id, dealId));
    await tx.insert(schema.activities).values({
      type: "note",
      body: before
        ? `Quote ${number} updated: ${money(exact(before.total), await companyBook())} to ${money(t.total, await companyBook())}${vatPct > 0 ? " with VAT" : ""} (${d.lines.length} item${d.lines.length === 1 ? "" : "s"}).${before.status === "sent" ? " Send it to the customer again." : ""}`
        : `Quote ${number} made: ${money(t.total, await companyBook())}${vatPct > 0 ? " with VAT" : ""} (${d.lines.length} item${d.lines.length === 1 ? "" : "s"})${dealId ? "" : ", an instant quote"}.`,
      dealId,
      companyId: d.companyId,
      userId: me.id,
    });
    return { id: id!, number, oldDealId: before?.dealId ?? null };
  });
  refresh(dealId);
  if (result.oldDealId && result.oldDealId !== dealId) refresh(result.oldDealId);
  revalidatePath("/", "layout");
  return { id: result.id, number: result.number };
}

/**
 * For the quote page once a customer is picked: their contacts, and the deals a quote may be linked to (not lost, not
 * projects). `quoteId`: opening a quote you may see, whose customer you might not be able to pick yourself.
 */
export async function customerChoices(companyId: number, quoteId?: number) {
  const access = await assertSees("quotes.make", "quotes.edit");
  const v = await currentViewer();
  let viaQuote = false;
  if (quoteId) {
    await assertDealOf("quotes", quoteId);
    const [q] = await db.select({ companyId: schema.quotes.companyId }).from(schema.quotes).where(eq(schema.quotes.id, quoteId));
    viaQuote = q?.companyId === companyId;
  }
  if (!viaQuote && !(await canSeeCompany(v, companyId))) throw new UserError("That customer does not exist or is not yours.");
  const crm = access.features.has("crm");
  const [[customer], contacts, deals] = await Promise.all([
    db
      .select({ termsDays: schema.contactCustomers.termsDays, contact: schema.contacts })
      .from(schema.contacts)
      .leftJoin(schema.contactCustomers, eq(schema.contactCustomers.contactId, schema.contacts.id))
      .where(eq(schema.contacts.id, companyId)),
    db
      .select({ id: schema.contactPeople.id, name: schema.contactPeople.name, jobTitle: schema.contactPeople.jobTitle, email: schema.contactPeople.email, phone: schema.contactPeople.phone })
      .from(schema.contactPeople)
      .where(eq(schema.contactPeople.companyId, companyId))
      .orderBy(desc(schema.contactPeople.isDecisionMaker), schema.contactPeople.name),
    db
      .select({ id: schema.deals.id, title: schema.deals.title, stage: schema.deals.stage, personId: schema.deals.personId, ownerId: schema.deals.ownerId })
      .from(schema.deals)
      .where(and(eq(schema.deals.companyId, companyId), ne(schema.deals.stage, "lost"), eq(schema.deals.kind, "product"), dealVisible(v, schema.deals.id), crm ? sql`true` : sql`false`))
      .orderBy(desc(schema.deals.createdAt)),
  ]);
  if (!customer) throw new UserError("That customer no longer exists.");
  const c = customer.contact;
  return { company: { address: addressText(c), trn: c.taxNumber, phone: c.phone, country: c.country, nameAr: c.nameAr, paperLang: c.paperLang }, contacts, termsDays: customer.termsDays, deals: deals.map((d) => ({ ...d, stageLabel: stageLabel(d.stage) })) };
}
