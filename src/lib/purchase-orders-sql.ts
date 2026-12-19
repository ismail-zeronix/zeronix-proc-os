import { sql } from "drizzle-orm";
import { ownQty } from "@/lib/item-units-sql";

/** What is on the supplier's bills of line `i` of a purchase order, in the item's own unit. A voided bill does not count. */
export const BILLED_OWN = sql`coalesce((SELECT sum(${ownQty("x")}) FROM bill_items x JOIN bills xb ON xb.id = x.bill_id WHERE x.po_item_id = i.id AND xb.status <> 'void'), 0)`;
/** The same in the unit it was ordered in: a bill may say pieces where the order says cartons. */
export const BILLED = sql`(${BILLED_OWN} / i.unit_per)`;
/** What is still to come of line `i`, in the item's own unit and in the unit it was ordered in. */
export const LEFT_OWN = sql`greatest(0, ${ownQty("i")} - ${BILLED_OWN})`;
export const LEFT = sql`(${LEFT_OWN} / i.unit_per)`;

/** The open orders with something still to come. */
export const comingOrders = sql`SELECT p.id FROM purchase_orders p JOIN purchase_order_items i ON i.purchase_order_id = p.id WHERE p.status = 'open' GROUP BY p.id HAVING sum(${LEFT}) > 0`;
/** Those whose day has passed. */
export const lateOrders = (today: string) => sql`SELECT o.id, o.supplier_id, o.expected_on FROM purchase_orders o WHERE o.expected_on < ${today}::date AND o.id IN (${comingOrders})`;
