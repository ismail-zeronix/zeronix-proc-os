import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { schema } from "@/db";
import { addStock, coverShort, linkEntry, lockItems, moveSerials, movesOf, notUndone, removeStock, resell, sellable, serialsOfMove, stockMovesOn, stockSettings, undoPurchase, undoSale, voidMoves, writeMove, type Lot, type MoveRow, type Settled, type StockItem } from "@/lib/inventory/engine";
import { serialNorm, shareOf } from "@/lib/inventory/costing";
import { fromMinor, sumMinor, toMinor } from "@/lib/money";
import { lineCost } from "@/lib/purchases";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { firstOpenDay, inStockOf, isProject, liveEntry } from "./period";
import { postEntry, reverseEntry } from "./post";
import { billCostAccount, stockAdjustLines, stockBackLines, stockOutLines, stockReceiptLines } from "./rules";

/**
 * Item stock in the ledger: what bills, invoices, notes and adjustments do to tracked items, posted in the
 * transaction that saves them, next to their own entry (documents.ts). Nothing here changes a document's own entry: a
 * bill still posts all its goods to Inventory (1310) and its stock-item lines then move on to "Inventory, stock items"
 * (1330), so goods typed by hand keep moving to cost of goods sold by bill exactly as before.
 *
 * Only documents dated from the stock start (Accounts › Settings › Stock) move stock, and only lines that point at an item with
 * "Track stock" on. A project's bills and invoices move none (its goods wait in 1310 and go to cost with its first
 * invoice); those saved before that rule keep the moves they made. Each function can be called again: what was already posted is skipped.
 */

const sum = (xs: readonly number[]) => fromMinor(sumMinor(xs.map(toMinor)));

/** Stock lines of a document: its lines that point at an item that tracks stock. */
function tracked<L extends { itemId: number | null }>(lines: readonly L[], items: Map<number, StockItem>): (L & { itemId: number })[] {
  return lines.filter((l): l is L & { itemId: number } => l.itemId != null && !!items.get(l.itemId)?.trackStock);
}

/** Items an invoice of this project sold from stock, before project documents left stock alone, that still wait for a cost. */
async function projectWaits(tx: Tx, orgId: number, dealId: number): Promise<Set<number>> {
  const { rows } = await tx.execute<{ id: number }>(sql`SELECT DISTINCT m.item_id AS id FROM stock_moves m JOIN invoices i ON i.id = m.source_id WHERE m.organization_id = ${orgId} AND m.source_type = 'invoice' AND m.kind = 'sale' AND m.uncosted_qty > 0 AND i.deal_id = ${dealId}`);
  return new Set(rows.map((r) => Number(r.id)));
}

/** The cost of sales made without stock, posted under each sale's own document once units come in. */
async function postSettlements(tx: Tx, orgId: number, settled: readonly Settled[], userId: number | null): Promise<void> {
  for (const s of settled) {
    if (!(s.value > 0)) continue;
    const [inv] = s.sale.sourceType === "invoice" ? await tx.select({ number: schema.invoices.number, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId }).from(schema.invoices).where(eq(schema.invoices.id, s.sale.sourceId)) : [];
    const date = await firstOpenDay(tx, orgId, s.sale.date);
    const lines = stockOutLines({ amount: s.value, description: `Cost of ${inv?.number ?? "an earlier sale"} (sold before the stock came in)`, orderId: inv?.orderId, dealId: inv?.dealId });
    if (!lines) continue;
    const e = await postEntry(tx, { orgId, date: date > s.sale.date ? date : s.sale.date, sourceType: s.sale.sourceType, sourceId: s.sale.sourceId, purpose: `settle:${s.moveId}`, memo: `Cost of goods sold earlier without stock (${inv?.number ?? ""})`, createdBy: userId, lines });
    await linkEntry(tx, [s.moveId], e.id);
  }
}

/* ---------- edits: what a document's lines already moved ---------- */

/** Locks every item the document moved or now names, then reads its moves (nobody can change them after that). */
async function lockDocument(tx: Tx, orgId: number, sourceType: string, sourceId: number, kind: "sale" | "purchase", itemIds: readonly (number | null)[] = []) {
  const ids = (await movesOf(tx, orgId, sourceType, sourceId, [kind])).map((m) => m.itemId);
  const items = await lockItems(tx, orgId, [...ids, ...itemIds.filter((x): x is number => x != null)]);
  return { items, moves: await movesOf(tx, orgId, sourceType, sourceId, [kind]) };
}

/** Pairs each move with a line that still says the same (item, units, serials, and value for a bill). The rest changed. */
async function sameLines<L extends { id: number; itemId: number; qty: number; serials: string[] }>(tx: Tx, moves: readonly MoveRow[], lines: readonly L[], sameValue: (m: MoveRow, l: L) => boolean) {
  const key = (s: readonly string[]) => s.map(serialNorm).filter(Boolean).sort().join("|");
  const fresh = [...lines];
  const kept: { move: MoveRow; line: L }[] = [];
  const changed: MoveRow[] = [];
  for (const move of moves) {
    const serials = key(await serialsOfMove(tx, move.id));
    const i = fresh.findIndex((l) => l.itemId === move.itemId && l.qty === Math.abs(move.qty) && key(l.serials) === serials && sameValue(move, l));
    if (i < 0) changed.push(move);
    else kept.push({ move, line: fresh.splice(i, 1)[0] });
  }
  return { kept, changed, fresh };
}

const reverseAll = async (tx: Tx, orgId: number, entryIds: readonly number[], reason: string, userId: number | null, edit: boolean) => {
  for (const entryId of entryIds) await reverseEntry(tx, { orgId, entryId, reason, createdBy: userId, edit });
};

async function reverseStockEntry(tx: Tx, orgId: number, sourceType: string, sourceId: number, reason: string, userId: number | null, edit: boolean): Promise<void> {
  const live = await liveEntry(tx, orgId, sourceType, sourceId, "stock");
  if (live && !live.reversedBy) await reverseEntry(tx, { orgId, entryId: live.id, reason, createdBy: userId, edit });
}

/* ---------- bills and expenses: stock in ---------- */

/**
 * A bill's (or expense's) stock-item lines come into stock at their cost. Its entry moves that cost from where the bill
 * put it (Inventory for goods, otherwise the category's account) into item stock. Sales made earlier without stock get
 * their cost from these units. Returns why it posted nothing, if it did not. `edited`: after editBillStock, only the
 * changed lines come in, and the entry is posted again for the whole bill.
 */
export async function postBillStock(tx: Tx, orgId: number, billId: number, userId: number | null, edited = false): Promise<string | null> {
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId));
  if (!b || b.status === "void" || (b.kind !== "bill" && b.kind !== "expense")) return "not a live bill";
  if (!stockMovesOn(await stockSettings(tx, orgId), b.billDate)) return "before the stock start";
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  const had = await movesOf(tx, orgId, sourceType, b.id, ["purchase"]);
  if (had.length && !edited) return "already in stock";
  const lines = await tx.select().from(schema.billItems).where(and(eq(schema.billItems.billId, b.id), isNotNull(schema.billItems.itemId))).orderBy(asc(schema.billItems.position), asc(schema.billItems.id));
  if (!lines.length) return "no item lines";
  const items = await lockItems(tx, orgId, lines.map((l) => l.itemId as number));
  const waits = !had.length && (await isProject(tx, b.dealId)) ? await projectWaits(tx, orgId, b.dealId as number) : null;
  const stock = tracked(lines, items).filter((l) => !waits || waits.has(l.itemId));
  if (!stock.length) return waits ? "bought for a project" : "no stock items";
  const inBefore = new Set(had.map((m) => m.sourceLineId));
  if (had.length && stock.every((l) => !(l.qty > 0) || inBefore.has(l.id))) {
    const entry = await liveEntry(tx, orgId, sourceType, b.id, "stock");
    if (entry && !entry.reversedBy) return "already in stock";
  }
  const value = sum(stock.map((l) => lineCost(l)));
  // a goods bill: its value must still be in Inventory (a line linked after the bill's cost moved on cannot come in twice)
  if (b.category === "cogs" && toMinor(await inStockOf(tx, orgId, sourceType, b.id)) < toMinor(value)) {
    if (edited) throw new UserError(`${b.number}: part of its goods already left Inventory, so its items cannot change. Use a debit note instead.`);
    return "its cost already left Inventory";
  }

  const moveIds: number[] = had.map((m) => m.id);
  const settled: Settled[] = [];
  for (const l of stock) {
    const item = items.get(l.itemId)!;
    if (!(l.qty > 0) || inBefore.has(l.id)) continue;
    const r = await addStock(tx, { orgId, item, date: b.billDate, kind: "purchase", qty: l.qty, value: lineCost(l), sourceType, sourceId: b.id, sourceLineId: l.id, userId, edited });
    await moveSerials(tx, orgId, item, r.moveId, l.serials, l.qty, "receive");
    moveIds.push(r.moveId);
    settled.push(...r.settled);
  }
  const lines2 = stockReceiptLines({ parts: [{ amount: value, fromAccount: billCostAccount(b) }], description: `${b.number} into item stock`, orderId: b.orderId, dealId: b.dealId });
  if (lines2) {
    const e = await postEntry(tx, { orgId, date: b.billDate, sourceType, sourceId: b.id, purpose: "stock", memo: `Stock items of ${b.number}`, createdBy: userId, lines: lines2 });
    await linkEntry(tx, moveIds, e.id);
  }
  await postSettlements(tx, orgId, settled, userId);
  return null;
}

/**
 * An edited bill, after its new lines are saved and before its own entry is posted again. Lines that did not change keep
 * their stock; the others are undone (refused when later movements depend on them) and come in again with postBillStock.
 */
export async function editBillStock(tx: Tx, orgId: number, old: typeof schema.bills.$inferSelect, reason: string, userId: number | null): Promise<void> {
  const sourceType = old.kind === "expense" ? "expense" : "bill";
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, old.id));
  const lines = await tx.select().from(schema.billItems).where(eq(schema.billItems.billId, b.id)).orderBy(asc(schema.billItems.position), asc(schema.billItems.id));
  const { items, moves } = await lockDocument(tx, orgId, sourceType, b.id, "purchase", lines.map((l) => l.itemId));
  if (!moves.length) return;
  // now bought for a project: its goods leave general stock
  const on = stockMovesOn(await stockSettings(tx, orgId), b.billDate) && !(b.dealId !== old.dealId && (await isProject(tx, b.dealId)));
  const stock = on ? tracked(lines, items).filter((l) => l.qty > 0) : [];
  const { kept, changed, fresh } = await sameLines(tx, moves, stock, (m, l) => toMinor(m.value) === toMinor(lineCost(l)));
  const M = schema.stockMoves;
  for (const { move, line } of kept) {
    await tx.update(M).set({ sourceLineId: line.id, date: b.billDate }).where(eq(M.id, move.id));
    // the sales it costed: dated like the sale, or like the bill when that is later
    if (b.billDate !== old.billDate) await tx.update(M).set({ date: sql`greatest(${b.billDate}::date, (SELECT s.date FROM stock_moves s WHERE s.id = stock_moves.settles_move_id))` }).where(and(eq(M.organizationId, orgId), eq(M.settledByMoveId, move.id), eq(M.kind, "settle")));
  }
  if (!changed.length && !fresh.length && b.billDate === old.billDate && b.category === old.category && b.orderId === old.orderId && b.dealId === old.dealId) return;
  await reverseStockEntry(tx, orgId, sourceType, b.id, reason, userId, true);
  for (const move of [...changed].reverse()) await reverseAll(tx, orgId, await undoPurchase(tx, { orgId, item: items.get(move.itemId)!, move, what: b.number, userId }), reason, userId, true);
}

/** After an edited bill is posted again: sales it no longer covers take their cost from other units in stock, if any. */
export async function settleAfterEdit(tx: Tx, orgId: number, itemIds: readonly number[], userId: number | null): Promise<void> {
  const settled: Settled[] = [];
  for (const item of (await lockItems(tx, orgId, itemIds)).values()) settled.push(...(await coverShort(tx, orgId, item, [], userId)));
  await postSettlements(tx, orgId, settled, userId);
}

/**
 * Voiding a bill takes its stock back out, and the sales it gave a cost to wait for one again. Refused when later
 * movements depend on it (otherwise use a debit note). Called before the bill's own entry is reversed.
 */
export async function voidBillStock(tx: Tx, orgId: number, b: { id: number; kind: string; number: string }, reason: string, userId: number | null): Promise<void> {
  const sourceType = b.kind === "expense" ? "expense" : "bill";
  const { items, moves } = await lockDocument(tx, orgId, sourceType, b.id, "purchase");
  if (!moves.length) return;
  for (const move of [...moves].reverse()) await reverseAll(tx, orgId, await undoPurchase(tx, { orgId, item: items.get(move.itemId)!, move, what: b.number, userId }), reason, userId, false);
  await reverseStockEntry(tx, orgId, sourceType, b.id, reason, userId, false);
  await settleAfterEdit(tx, orgId, [...items.keys()], userId);
}

/* ---------- invoices: stock out ---------- */

/**
 * An invoice's stock-item lines leave stock at average cost, and their cost goes to cost of goods sold. Selling more than
 * is in stock is allowed or blocked by the company's setting; allowed, the units beyond stock are costed when stock comes in.
 */
export async function postInvoiceStock(tx: Tx, orgId: number, invoiceId: number, userId: number | null): Promise<void> {
  const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv || inv.kind !== "sale") return;
  const settings = await stockSettings(tx, orgId);
  if (!stockMovesOn(settings, inv.issueDate)) return;
  if (await isProject(tx, inv.dealId)) return;
  if ((await movesOf(tx, orgId, "invoice", inv.id, ["sale"])).length) return;
  const lines = await tx.select().from(schema.invoiceItems).where(and(eq(schema.invoiceItems.invoiceId, inv.id), isNotNull(schema.invoiceItems.itemId))).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id));
  if (!lines.length) return;
  const items = await lockItems(tx, orgId, lines.map((l) => l.itemId as number));
  const stock = tracked(lines, items).filter((l) => l.qty > 0);
  if (!stock.length) return;
  if (settings.negativeStock === "block") {
    const need = new Map<number, number>();
    for (const l of stock) need.set(l.itemId, (need.get(l.itemId) ?? 0) + l.qty);
    for (const [id, qty] of need) {
      const it = items.get(id)!;
      if (qty > it.onHand && !it.oneOff) throw new UserError(`Only ${Math.max(it.onHand, 0)} ${it.unit} of ${it.name} (${it.sku}) in stock; this invoice needs ${qty}. Enter the supplier bill first (Accounts › Settings › Stock decides whether an invoice may sell more than is in stock).`);
    }
  }
  const moveIds: number[] = [];
  let cost = 0;
  for (const l of stock) {
    const item = items.get(l.itemId)!;
    const r = await removeStock(tx, { orgId, item, date: inv.issueDate, kind: "sale", qty: l.qty, sourceType: "invoice", sourceId: inv.id, sourceLineId: l.id, userId, allowShort: true });
    await moveSerials(tx, orgId, item, r.moveId, l.serials, l.qty, "sell");
    moveIds.push(r.moveId);
    cost = sum([cost, r.value]);
  }
  const posting = stockOutLines({ amount: cost, description: `${inv.number} stock sold`, orderId: inv.orderId, dealId: inv.dealId });
  if (posting) {
    const e = await postEntry(tx, { orgId, date: inv.issueDate, sourceType: "invoice", sourceId: inv.id, purpose: "stock", memo: `Cost of stock items sold on ${inv.number}`, createdBy: userId, lines: posting });
    await linkEntry(tx, moveIds, e.id);
  }
}

/**
 * An edited invoice, after its new lines are saved. Lines whose item, quantity and serials did not change keep their
 * stock and cost, so a PO number, note or price never touches stock. The others are undone and sold again: units already
 * sold keep the cost they had, extra ones leave stock at average cost (or wait for a bill).
 */
export async function editInvoiceStock(tx: Tx, orgId: number, invoiceId: number, reason: string, userId: number | null): Promise<void> {
  const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  const lines = await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, inv.id)).orderBy(asc(schema.invoiceItems.position), asc(schema.invoiceItems.id));
  const { items, moves } = await lockDocument(tx, orgId, "invoice", inv.id, "sale", lines.map((l) => l.itemId));
  if (!moves.length) return;
  const settings = await stockSettings(tx, orgId);
  const stock = stockMovesOn(settings, inv.issueDate) ? tracked(lines, items).filter((l) => l.qty > 0) : [];
  const { kept, changed, fresh } = await sameLines(tx, moves, stock, () => true);
  const M = schema.stockMoves;
  const what = inv.number;
  const settled: Settled[] = [];
  for (const { move, line } of kept) {
    await tx.update(M).set({ sourceLineId: line.id, date: inv.issueDate }).where(eq(M.id, move.id));
    for (const s of await tx.select().from(M).where(and(eq(M.organizationId, orgId), eq(M.settlesMoveId, move.id), eq(M.kind, "settle"), notUndone))) {
      const [by] = s.settledByMoveId == null ? [] : await tx.select({ date: M.date }).from(M).where(eq(M.id, s.settledByMoveId));
      const date = by && by.date > inv.issueDate ? by.date : inv.issueDate;
      await tx.update(M).set({ sourceLineId: line.id, ...(move.date !== inv.issueDate ? { date } : {}) }).where(eq(M.id, s.id));
      // the invoice date moved: the cost it got later follows it
      if (move.date !== inv.issueDate && s.entryId != null) {
        await reverseEntry(tx, { orgId, entryId: s.entryId, reason, createdBy: userId, edit: true });
        settled.push({ moveId: s.id, value: Math.abs(s.value), sale: { id: move.id, date: inv.issueDate, sourceType: "invoice", sourceId: inv.id } });
      }
    }
  }
  if (changed.length || fresh.length || moves.some((m) => m.date !== inv.issueDate)) {
    await reverseStockEntry(tx, orgId, "invoice", inv.id, reason, userId, true);
    const lots = new Map<number, Lot[]>([...items.keys()].map((id) => [id, []]));
    for (const move of changed) {
      const r = await undoSale(tx, { orgId, item: items.get(move.itemId)!, move, what, userId });
      lots.get(move.itemId)!.push(...r.lots);
      await reverseAll(tx, orgId, r.entryIds, reason, userId, true);
    }
    if (settings.negativeStock === "block") {
      for (const id of new Set(fresh.map((l) => l.itemId))) {
        const it = items.get(id)!;
        const need = fresh.filter((l) => l.itemId === id).reduce((n, l) => n + l.qty, 0);
        const had = changed.filter((m) => m.itemId === id).reduce((n, m) => n - m.qty, 0);
        const have = sellable(it, lots.get(id)!);
        if (need > had && need > have && !it.oneOff) throw new UserError(`Only ${have} ${it.unit} of ${it.name} (${it.sku}) in stock; this invoice needs ${need}. Enter the supplier bill first.`);
      }
    }
    for (const l of fresh) {
      const item = items.get(l.itemId)!;
      const r = await resell(tx, { orgId, item, lots: lots.get(l.itemId)!, date: inv.issueDate, qty: l.qty, sourceId: inv.id, sourceLineId: l.id, userId });
      await moveSerials(tx, orgId, item, r.moveId, l.serials, l.qty, "sell");
      settled.push(...r.settled);
    }
    // units this invoice gave up cover other sales still waiting
    for (const [id, left] of lots) settled.push(...(await coverShort(tx, orgId, items.get(id)!, left, userId)));
    const now = await movesOf(tx, orgId, "invoice", inv.id, ["sale"]);
    const posting = stockOutLines({ amount: sum(now.map((m) => -m.value)), description: `${inv.number} stock sold`, orderId: inv.orderId, dealId: inv.dealId });
    if (posting) {
      const e = await postEntry(tx, { orgId, date: inv.issueDate, sourceType: "invoice", sourceId: inv.id, purpose: "stock", memo: `Cost of stock items sold on ${inv.number}`, createdBy: userId, lines: posting });
      await linkEntry(tx, now.map((m) => m.id), e.id);
    }
  }
  await postSettlements(tx, orgId, settled, userId);
}

/* ---------- credit notes: stock back from the customer ---------- */

/**
 * Units coming back on a credit note (qty_back) are stock again, at what they cost when sold. Units that were sold
 * without stock and never costed come back without a cost (and no longer wait for one). Only for invoices that moved
 * stock; the most that can come back is what the invoice line sold less earlier returns.
 */
export async function postCreditNoteStock(tx: Tx, orgId: number, creditNoteId: number, userId: number | null): Promise<void> {
  const [cn] = await tx.select().from(schema.creditNotes).where(eq(schema.creditNotes.id, creditNoteId));
  if (!cn || !cn.goodsBack) return;
  if ((await movesOf(tx, orgId, "credit_note", cn.id, ["sale_return"])).length) return;
  const sales = await movesOf(tx, orgId, "invoice", cn.invoiceId, ["sale"]);
  if (!sales.length) return;
  const [inv] = await tx.select({ number: schema.invoices.number, orderId: schema.invoices.orderId, dealId: schema.invoices.dealId }).from(schema.invoices).where(eq(schema.invoices.id, cn.invoiceId));
  const lines = (await tx.select().from(schema.creditNoteItems).where(eq(schema.creditNoteItems.creditNoteId, cn.id)).orderBy(asc(schema.creditNoteItems.position))).filter((l) => (l.qtyBack ?? 0) > 0 && l.invoiceItemId != null);
  if (!lines.length) return;
  const items = await lockItems(tx, orgId, sales.map((s) => s.itemId));
  const M = schema.stockMoves;
  const moveIds: number[] = [];
  const settled: Settled[] = [];
  let back = 0;
  for (const l of lines) {
    const sale = sales.find((s) => s.sourceLineId === l.invoiceItemId);
    if (!sale) continue;
    const item = items.get(sale.itemId)!;
    const [now] = await tx.select({ uncosted: M.uncostedQty }).from(M).where(eq(M.id, sale.id)).for("update");
    const returns = await tx.select({ qty: M.qty, value: M.value }).from(M).where(and(eq(M.organizationId, orgId), eq(M.returnOfMoveId, sale.id), eq(M.kind, "sale_return")));
    const settles = await tx.select({ value: M.value }).from(M).where(and(eq(M.organizationId, orgId), eq(M.settlesMoveId, sale.id), eq(M.kind, "settle"), notUndone));
    const sold = -sale.qty;
    const returnable = Math.round((sold - returns.reduce((s, r) => s + r.qty, 0)) * 100) / 100;
    const qty = Math.min(l.qtyBack ?? 0, returnable);
    if (!(qty > 0)) continue;
    // uncosted units first: they had no cost, so they bring none back
    const uncostedBack = Math.min(qty, now.uncosted);
    const costedBack = Math.round((qty - uncostedBack) * 100) / 100;
    // what the costed units cost: the sale's value plus what settled it later, less what earlier returns took back
    const costedUnits = Math.round((sold - now.uncosted - returns.reduce((s, r) => s + r.qty, 0)) * 100) / 100;
    const costLeft = sum([-sale.value, ...settles.map((s) => -s.value), ...returns.map((r) => -r.value)]);
    const value = costedBack > 0 ? shareOf(costLeft, costedBack, costedUnits) : 0;
    const serials = l.serials.filter((s) => s.trim());
    // uncosted units coming back only fill the shortfall they made: no value, and the sale no longer waits for their cost
    if (uncostedBack > 0) {
      await tx.update(M).set({ uncostedQty: Math.round((now.uncosted - uncostedBack) * 100) / 100 }).where(eq(M.id, sale.id));
      const id = await writeMove(tx, { orgId, item, date: cn.issueDate, kind: "sale_return", qty: uncostedBack, value: 0, unitCost: 0, sourceType: "credit_note", sourceId: cn.id, sourceLineId: costedBack > 0 ? null : l.id, returnOfMoveId: sale.id, userId });
      await moveSerials(tx, orgId, item, id, serials.slice(0, serials.length ? uncostedBack : 0), uncostedBack, "customer_return");
      moveIds.push(id);
    }
    // costed units are stock again at what they cost (and may give other sales made without stock their cost)
    if (costedBack > 0) {
      const r = await addStock(tx, { orgId, item, date: cn.issueDate, kind: "sale_return", qty: costedBack, value, sourceType: "credit_note", sourceId: cn.id, sourceLineId: l.id, returnOfMoveId: sale.id, userId });
      await moveSerials(tx, orgId, item, r.moveId, serials.slice(serials.length ? uncostedBack : 0), costedBack, "customer_return");
      moveIds.push(r.moveId);
      settled.push(...r.settled);
    }
    back = sum([back, value]);
  }
  const posting = stockBackLines({ amount: back, description: `${cn.number} stock back`, orderId: inv?.orderId, dealId: inv?.dealId });
  if (posting) {
    const e = await postEntry(tx, { orgId, date: cn.issueDate, sourceType: "credit_note", sourceId: cn.id, purpose: "stock", memo: `Stock items back on ${cn.number} (${inv?.number ?? ""})`, createdBy: userId, lines: posting });
    await linkEntry(tx, moveIds, e.id);
  }
  await postSettlements(tx, orgId, settled, userId);
}

/* ---------- debit notes: stock back to the supplier ---------- */

/** The bill lines whose units came into item stock (their debit note lines are stock, not Inventory 1310). */
export async function stockBillLineIds(tx: Tx, orgId: number, sourceType: string, billId: number): Promise<Set<number>> {
  return new Set((await movesOf(tx, orgId, sourceType, billId, ["purchase"])).map((m) => m.sourceLineId as number));
}

/**
 * Goods sent back to the supplier on a debit note (goods_back) leave stock at average cost; the cost goes against the
 * account the debit note itself credited (cost of goods sold for goods), so only the price difference stays a cost.
 * A price reduction alone (goods kept) moves no stock.
 */
export async function postDebitNoteStock(tx: Tx, orgId: number, debitNoteId: number, userId: number | null): Promise<void> {
  const [d] = await tx.select().from(schema.debitNotes).where(eq(schema.debitNotes.id, debitNoteId));
  if (!d || !d.goodsBack) return;
  const [b] = await tx.select().from(schema.bills).where(eq(schema.bills.id, d.billId));
  if (!b) return;
  const billSource = b.kind === "expense" ? "expense" : "bill";
  if ((await movesOf(tx, orgId, "debit_note", d.id, ["purchase_return"])).length) return;
  const inStock = await stockBillLineIds(tx, orgId, billSource, b.id);
  if (!inStock.size) return;
  const lines = (await tx.select().from(schema.debitNoteItems).where(eq(schema.debitNoteItems.debitNoteId, d.id)).orderBy(asc(schema.debitNoteItems.position))).filter((l) => l.billItemId != null && inStock.has(l.billItemId) && l.itemId != null && l.qty > 0);
  if (!lines.length) return;
  const items = await lockItems(tx, orgId, lines.map((l) => l.itemId as number));
  const moveIds: number[] = [];
  let value = 0;
  for (const l of lines) {
    const item = items.get(l.itemId as number)!;
    const r = await removeStock(tx, { orgId, item, date: d.issueDate, kind: "purchase_return", qty: l.qty, sourceType: "debit_note", sourceId: d.id, sourceLineId: l.id, userId, allowShort: false });
    await moveSerials(tx, orgId, item, r.moveId, l.serials, l.qty, "supplier_return");
    moveIds.push(r.moveId);
    value = sum([value, r.value]);
  }
  const posting = stockOutLines({ amount: value, to: b.category === "cogs" ? "cogs" : billCostAccount(b), description: `${d.number} stock back to the supplier`, orderId: b.orderId, dealId: b.dealId });
  if (posting) {
    const e = await postEntry(tx, { orgId, date: d.issueDate, sourceType: "debit_note", sourceId: d.id, purpose: "stock", memo: `Stock items sent back on ${d.number} (${b.number})`, createdBy: userId, lines: posting });
    await linkEntry(tx, moveIds, e.id);
  }
}

/* ---------- stock adjustments: opening, counts, write-offs ---------- */

const OFFSET_ACCOUNT = { stock_adjustments: "stock_adjustments", opening_equity: "opening_equity", inventory: "inventory", project_costs: "project_costs" } as const;

/**
 * A stock adjustment: units in at the cost given (or the average), units out at average cost (never below zero). A count
 * line with a counted quantity moves the difference from what is on hand now. Its value goes against the adjustment's
 * offset account.
 */
export async function postAdjustmentDoc(tx: Tx, orgId: number, adjustmentId: number, userId: number | null): Promise<void> {
  const A = schema.stockAdjustments;
  const L = schema.stockAdjustmentLines;
  const [adj] = await tx.select().from(A).where(and(eq(A.id, adjustmentId), eq(A.organizationId, orgId))).for("update");
  if (!adj || adj.status !== "posted") return;
  if (!stockMovesOn(await stockSettings(tx, orgId), adj.date)) throw new UserError("Stock has not started on that date. An accountant starts it in Accounts › Settings › Stock.");
  if ((await movesOf(tx, orgId, "stock_adjustment", adj.id)).length) return;
  const lines = await tx.select().from(L).where(eq(L.adjustmentId, adj.id)).orderBy(asc(L.position), asc(L.id));
  const items = await lockItems(tx, orgId, lines.map((l) => l.itemId));
  const moveIds: number[] = [];
  const settled: Settled[] = [];
  let valueIn = 0;
  let valueOut = 0;
  for (const l of lines) {
    const item = items.get(l.itemId);
    if (!item?.trackStock) throw new UserError(`Line ${l.position + 1}: that item does not track stock.`);
    const qty = l.countedQty != null ? Math.round((l.countedQty - item.onHand) * 100) / 100 : l.qty;
    if (l.countedQty != null && qty !== l.qty) await tx.update(L).set({ qty }).where(eq(L.id, l.id));
    if (qty > 0) {
      const unit = l.unitCost ?? item.avgCost;
      // never bought and no cost typed: at 0 these units would also cost earlier sales nothing. A typed 0 is meant.
      if (adj.kind !== "opening" && l.unitCost == null && !(unit > 0)) throw new UserError(`${item.name} has no cost yet. Type its cost per unit (0 only if it was free).`);
      const value = fromMinor(Math.round(toMinor(unit) * qty));
      const r = await addStock(tx, { orgId, item, date: adj.date, kind: adj.kind === "opening" ? "opening" : "adjust_in", qty, value, sourceType: "stock_adjustment", sourceId: adj.id, sourceLineId: l.id, userId });
      await moveSerials(tx, orgId, item, r.moveId, l.serials, qty, "receive");
      moveIds.push(r.moveId);
      settled.push(...r.settled);
      valueIn = sum([valueIn, value]);
    } else if (qty < 0) {
      const r = await removeStock(tx, { orgId, item, date: adj.date, kind: "adjust_out", qty: -qty, sourceType: "stock_adjustment", sourceId: adj.id, sourceLineId: l.id, userId, allowShort: false });
      await moveSerials(tx, orgId, item, r.moveId, l.serials, -qty, "write_off");
      moveIds.push(r.moveId);
      valueOut = sum([valueOut, r.value]);
    }
  }
  await tx.update(A).set({ totalValue: sum([valueIn, -valueOut]) }).where(eq(A.id, adj.id));
  const posting = stockAdjustLines({ valueIn, valueOut, offset: OFFSET_ACCOUNT[adj.offset], description: `${adj.number}${adj.reason ? ` ${adj.reason}` : ""}`, dealId: adj.dealId });
  if (posting) {
    const e = await postEntry(tx, { orgId, date: adj.date, sourceType: "stock_adjustment", sourceId: adj.id, memo: `Stock adjustment ${adj.number}`, createdBy: userId, lines: posting });
    await linkEntry(tx, moveIds, e.id);
  }
  // sales made without stock and costed by these units: their cost leaves the stock the adjustment just added
  await postSettlements(tx, orgId, settled, userId);
}

/** Voids an adjustment: only while nothing has moved its items since. */
export async function voidAdjustmentDoc(tx: Tx, orgId: number, adjustmentId: number, reason: string, userId: number | null): Promise<void> {
  const A = schema.stockAdjustments;
  const [adj] = await tx.select().from(A).where(and(eq(A.id, adjustmentId), eq(A.organizationId, orgId))).for("update");
  if (!adj) throw new UserError("That adjustment no longer exists.");
  if (adj.status === "void") throw new UserError("This adjustment is already voided.");
  const moves = await movesOf(tx, orgId, "stock_adjustment", adj.id, ["opening", "adjust_in", "adjust_out"]);
  await voidMoves(tx, orgId, moves, `adjustment ${adj.number}`, userId);
  const live = await liveEntry(tx, orgId, "stock_adjustment", adj.id);
  if (live && !live.reversedBy) await reverseEntry(tx, { orgId, entryId: live.id, reason, createdBy: userId });
  await tx.update(A).set({ status: "void", voidReason: reason, voidedAt: new Date() }).where(eq(A.id, adj.id));
}

/** Items in stock moves of these documents (used to refresh pages). */
export async function itemsOfMoves(tx: Tx, orgId: number, sourceType: string, ids: readonly number[]): Promise<number[]> {
  if (!ids.length) return [];
  const rows = await tx.selectDistinct({ itemId: schema.stockMoves.itemId }).from(schema.stockMoves).where(and(eq(schema.stockMoves.organizationId, orgId), eq(schema.stockMoves.sourceType, sourceType), inArray(schema.stockMoves.sourceId, [...ids])));
  return rows.map((r) => r.itemId);
}
