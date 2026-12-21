"use server";

import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertSees } from "@/lib/access/guard";
import { seesCosts } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { waitingLines, type WaitingLine } from "@/lib/inventory/waiting";
import { unitChoices, type UnitChoice } from "@/lib/item-units";

export interface WaitingToBill extends WaitingLine {
  /** The item's code, serial switch, VAT code, last cost and units, to fill the bill line with. */
  item: { sku: string; trackSerials: boolean; taxCode: string; purchasePrice: number | null; units: UnitChoice[] } | null;
}

/**
 * The sold lines still waiting for a supplier's bill, oldest sale first, for the bill form's side panel: items bought for
 * the sale, and stock items sold beyond what was on hand. Only the sales this person may see.
 */
export async function waitingToBill(): Promise<WaitingToBill[]> {
  const access = await assertSees("bills.make", "purchaseOrders.make");
  const lines = await waitingLines(viewerOf(access), { limit: 300 });
  const ids = [...new Set(lines.flatMap((l) => (l.itemId ? [l.itemId] : [])))];
  const I = schema.items;
  const rows = ids.length ? await db.select({ id: I.id, sku: I.sku, unit: I.unit, units: I.units, trackSerials: I.trackSerials, taxCode: I.taxCode, salePrice: I.salePrice, purchasePrice: I.purchasePrice }).from(I).where(inArray(I.id, ids)) : [];
  const costs = seesCosts(access);
  const by = new Map(
    rows.map((r) => [
      r.id,
      { sku: r.sku, trackSerials: r.trackSerials, taxCode: r.taxCode, purchasePrice: costs ? r.purchasePrice : null, units: unitChoices(r).map((u) => ({ ...u, salePrice: null, purchasePrice: costs ? u.purchasePrice : null })) },
    ]),
  );
  return lines.map((l) => ({ ...l, item: l.itemId ? (by.get(l.itemId) ?? null) : null }));
}
