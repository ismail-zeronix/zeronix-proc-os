import { sql } from "drizzle-orm";

/** What is on the supplier's bills of line `i` of a purchase order. A voided bill does not count. */
export const BILLED = sql`coalesce((SELECT sum(x.qty) FROM bill_items x JOIN bills xb ON xb.id = x.bill_id WHERE x.po_item_id = i.id AND xb.status <> 'void'), 0)`;
/** What is still to come of line `i`. */
export const LEFT = sql`greatest(0, i.qty - ${BILLED})`;

/** The open orders with something still to come. */
export const comingOrders = sql`SELECT p.id FROM purchase_orders p JOIN purchase_order_items i ON i.purchase_order_id = p.id WHERE p.status = 'open' GROUP BY p.id HAVING sum(${LEFT}) > 0`;
/** Those whose day has passed. */
export const lateOrders = (today: string) => sql`SELECT o.id, o.supplier_id, o.expected_on FROM purchase_orders o WHERE o.expected_on < ${today}::date AND o.id IN (${comingOrders})`;
