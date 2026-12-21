import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { currentOrgId } from "@/lib/org";
import { UserError } from "@/lib/user-error";

/**
 * How the company sells (Settings › Items and stock): from stock only, or before it buys (back-to-back, order to buy).
 * Selling first lets an invoice go out for goods not in stock yet; each such line then waits for a supplier bill
 * (lib/inventory/waiting.ts). Kept in accounting_settings.negative_stock: "allow" = sells first.
 */
export const sellsFirst = cache(async (): Promise<boolean> => {
  const orgId = await currentOrgId();
  const [s] = await db.select({ v: schema.accountingSettings.negativeStock }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
  return s?.v === "allow";
});

/**
 * Selling before buying, every product on an invoice is an item: a typed line could not be matched with its supplier's
 * bill, nor found again next time. Services (work, fees, delivery) may stay typed.
 */
export async function assertNoTypedGoods(lines: readonly { description: string; itemId?: number | null; lineKind: string }[], fix = "Pick its item, or save it as a new item from the line's list.") {
  const typed = lines.flatMap((l, i) => (!l.itemId && l.lineKind === "product" ? [`line ${i + 1}, "${l.description.slice(0, 60)}"`] : []));
  if (!typed.length || !(await sellsFirst())) return;
  throw new UserError(`${typed.length === 1 ? "A product is" : `${typed.length} products are`} typed by hand (${typed.join("; ")}). ${fix}`);
}
