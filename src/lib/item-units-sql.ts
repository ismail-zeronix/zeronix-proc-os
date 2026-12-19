import { sql, type SQL } from "drizzle-orm";

/**
 * The quantity of a document line in its item's own unit, in SQL: the same as `baseQty` (lib/item-units.ts). `alias` is
 * the table in the query, always written in the code.
 */
export function ownQty(alias: string): SQL {
  const q = sql.raw(`${alias}.qty`);
  const p = sql.raw(`${alias}.unit_per`);
  return sql`(CASE WHEN ${p} <> 1 AND abs(${q} * ${p} - round(${q} * ${p})) <= ${p} * 0.0005 THEN round(${q} * ${p}) ELSE round(${q} * ${p}, 3) END)`;
}
