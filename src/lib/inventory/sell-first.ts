import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { currentOrgId } from "@/lib/org";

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
