import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { LineUnit } from "@/lib/item-units";
import { lineKindOf } from "@/lib/items";
import { currentOrgId } from "@/lib/org";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

/**
 * The items document lines point at, checked: each must be an item of this organisation (a foreign key alone does not
 * see the organisation). Returns their kinds, so an invoice line can follow its item (goods → product sales, service →
 * services). Lines without an item are fine.
 */
export async function lineItems(tx: Tx | typeof db, ids: readonly (number | null | undefined)[], orgId?: number): Promise<Map<number, { kind: "goods" | "service"; lineKind: "product" | "service" }>> {
  const want = [...new Set(ids.filter((i): i is number => typeof i === "number" && i > 0))];
  if (!want.length) return new Map();
  const org = orgId ?? (await currentOrgId());
  const rows = await tx.select({ id: schema.items.id, kind: schema.items.kind }).from(schema.items).where(and(eq(schema.items.organizationId, org), inArray(schema.items.id, want)));
  if (rows.length !== want.length) throw new UserError("A line points at an item that no longer exists. Pick the item again.");
  return new Map(rows.map((r) => [r.id, { kind: r.kind, lineKind: lineKindOf(r.kind) }]));
}

type UnitLine = { itemId?: number | null } & LineUnit;

/**
 * A line in a bigger unit (a carton of 24) must be in one its item has, with that many in it: stock moves by it. `saved`:
 * the lines of the document being changed, or the one it is made from; what they had stays, whatever the item says now.
 */
export async function assertUnits(tx: Tx | typeof db, lines: readonly UnitLine[], saved: readonly UnitLine[] = []): Promise<void> {
  const big = lines.filter((l) => l.itemId && (l.unitPer ?? 1) !== 1 && !saved.some((s) => s.itemId === l.itemId && s.unit === l.unit && s.unitPer === l.unitPer));
  if (!big.length) return;
  const rows = await tx.select({ id: schema.items.id, name: schema.items.name, unit: schema.items.unit, units: schema.items.units }).from(schema.items).where(inArray(schema.items.id, [...new Set(big.map((l) => l.itemId as number))]));
  for (const l of big) {
    const it = rows.find((r) => r.id === l.itemId);
    const u = it?.units.find((x) => x.name === l.unit);
    if (!it || !u) throw new UserError(`${it?.name ?? "That item"} is not sold by the ${l.unit || "unit you picked"} any more. Pick its unit again.`);
    if (u.per !== l.unitPer) throw new UserError(`One ${u.name} of ${it.name} is ${u.per} ${it.unit} now, not ${l.unitPer}. Pick its unit again.`);
  }
}
