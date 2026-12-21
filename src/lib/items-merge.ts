import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { rebuildItem } from "@/lib/inventory/engine";
import { avgCost } from "@/lib/inventory/costing";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * Two items that are one product made one (the same thing typed two ways): every line, stock move and serial number of
 * `gone` moves to `keep`, its stock is added up again from the moves, `gone`'s name and maker's code stay on `keep` as
 * aliases (the old spelling finds it next time), and `gone` is removed. The books do not change: the stock value is the
 * same, under one item. tests/sell-before-buy.test.ts fails when a new table points at items and is not named here.
 */
export const ITEM_COLUMNS = [
  "deal_items",
  "quote_items",
  "sales_order_items",
  "invoice_items",
  "credit_note_items",
  "purchase_order_items",
  "bill_items",
  "debit_note_items",
  "stock_moves",
  "stock_serials",
  "stock_adjustment_lines",
] as const;

const I = schema.items;

export async function mergeItems(tx: Tx, orgId: number, keepId: number, goneId: number, userId: number): Promise<{ sku: string; name: string; moved: number }> {
  if (keepId === goneId) throw new UserError("Pick two different items.");
  const both = await tx.select().from(I).where(and(eq(I.organizationId, orgId), sql`${I.id} IN (${keepId}, ${goneId})`)).orderBy(I.id).for("update");
  const keep = both.find((x) => x.id === keepId);
  const gone = both.find((x) => x.id === goneId);
  if (!keep || !gone) throw new UserError("One of the two items no longer exists.");
  if (keep.kind !== gone.kind) throw new UserError(`"${gone.name}" is ${gone.kind === "service" ? "a service" : "goods"} and "${keep.name}" is not: they cannot be one item.`);
  const [moves] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.stockMoves).where(eq(schema.stockMoves.itemId, gone.id));
  if (moves.n > 0) {
    if (!keep.trackStock) throw new UserError(`"${gone.name}" has stock moves and "${keep.name}" does not keep stock. Keep "${gone.name}" instead, or switch on stock for the other.`);
    if (keep.unit !== gone.unit) throw new UserError(`Their stock is counted in different units (${gone.unit} and ${keep.unit}), so adding it up would be wrong. Correct the unit first.`);
  }
  const clash = await tx.execute<{ serial: string }>(sql`SELECT a.serial FROM stock_serials a JOIN stock_serials b ON b.serial_norm = a.serial_norm AND b.item_id = ${keep.id} WHERE a.item_id = ${gone.id} LIMIT 1`);
  if (clash.rows.length) throw new UserError(`Serial number ${clash.rows[0].serial} is on both items. Correct it on one of them first.`);

  let moved = 0;
  for (const t of ITEM_COLUMNS) {
    const r = await tx.execute(sql`UPDATE ${sql.identifier(t)} SET item_id = ${keep.id} WHERE item_id = ${gone.id}`);
    moved += r.rowCount ?? 0;
  }
  const aliases = [...new Set([...keep.aliases, ...gone.aliases, gone.name, gone.partNumber].map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== keep.name.toLowerCase()))].slice(0, 50);
  // the codes of the one that goes: the barcode and maker's code are taken over when the one that stays has none
  await tx.update(I).set({ barcode: "" }).where(eq(I.id, gone.id));
  await tx.delete(I).where(eq(I.id, gone.id));
  const total = keep.trackStock ? await rebuildItem(tx, orgId, keep.id) : null;
  await tx
    .update(I)
    .set({
      aliases,
      barcode: keep.barcode || gone.barcode,
      partNumber: keep.partNumber || gone.partNumber,
      partNorm: keep.partNorm || gone.partNorm,
      ...(total ? { onHand: total.qty, stockValue: total.value, avgCost: avgCost({ qty: total.qty, value: total.value }, keep.avgCost) } : {}),
      checkedAt: new Date(),
      checkedBy: userId,
      updatedAt: new Date(),
    })
    .where(eq(I.id, keep.id));
  await audit(tx, {
    userId,
    orgId,
    action: "item.merge",
    entity: "item",
    entityId: keep.id,
    summary: `Item ${gone.sku} "${gone.name}" merged into ${keep.sku} "${keep.name}": ${moved} lines and moves moved`,
    before: { gone: { id: gone.id, sku: gone.sku, name: gone.name, partNumber: gone.partNumber, onHand: gone.onHand, stockValue: gone.stockValue } },
    after: { keep: { id: keep.id, sku: keep.sku, aliases } },
  });
  return { sku: keep.sku, name: keep.name, moved };
}
