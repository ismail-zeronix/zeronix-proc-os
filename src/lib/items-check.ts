import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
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

/** Whether Accounts › Settings › Transactions asks for invoice lines picked from Items (typed project service lines still pass). */
export async function invoiceItemsOnly(tx: Tx | typeof db, orgId: number): Promise<boolean> {
  const [s] = await tx.select({ on: schema.accountingSettings.invoiceItemsOnly }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return !!s?.on;
}

/**
 * An invoice's lines under that rule. Everything on a project invoice is sold as a service (4200, Sales, services and
 * projects), items too. A typed line on a product sale is refused while the rule is on, so stock and sales by item stay
 * complete.
 */
export function invoiceLinesRule<L extends { itemId?: number | null; lineKind: "product" | "service"; description: string }>(lines: readonly L[], o: { itemsOnly: boolean; project: boolean }): L[] {
  return lines.map((l, i) => {
    if (o.project) return { ...l, lineKind: "service" as const };
    if (l.itemId) return l;
    if (o.itemsOnly) throw new UserError(`Line ${i + 1} (${l.description.slice(0, 60)}) is typed by hand: pick it from Items. Accounts › Settings › Transactions asks for invoice lines from Items only.`);
    return l;
  });
}
