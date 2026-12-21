import "server-only";
import { sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { invoiceVisible, orderVisible, viewerOf } from "@/lib/auth/visibility";
import { dueCheques } from "@/lib/bank-data";
import { unreadTotal } from "@/lib/chat/channels";
import { dubaiToday } from "@/lib/dates";
import { projectsBadges } from "@/lib/projects-data";
import { lateOrders } from "@/lib/purchase-orders-sql";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { waitingCount } from "@/lib/inventory/waiting";
import type { Badges } from "@/modules/menu";

/** What is still owed on invoice `i`, and on bill `b`. */
const OWED_IN = sql`round(i.total - i.credited_total - round(coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.invoice_id = i.id AND a.voided_at IS NULL), 0), 3), 3)`;
const OWED_OUT = sql`round(b.total - b.credited_total - round(coalesce((SELECT sum(a.amount) FROM supplier_payment_allocations a WHERE a.bill_id = b.id AND a.voided_at IS NULL), 0), 3), 3)`;

/** The numbers beside the menu: only for pages this person has, and only over the records they may see. Once per request (the menu and the home both ask). */
export const menuBadges = cache(async (access: Access): Promise<Badges> => {
  const v = viewerOf(access);
  const today = dubaiToday();
  const none = sql`0`;
  const invoices = can(access, "invoices.see");
  const orders = can(access, "orders.see") && can(access, "invoices.make");
  const bills = can(access, "bills.see");
  const pos = can(access, "purchaseOrders.see");
  const bank = can(access, "bank.see");
  // selling before buying: the sold lines still without their supplier's bill
  const toBill = bills ? sellsFirst().then((on) => (on ? waitingCount(v).then((w) => w.lines) : 0)) : 0;
  const [r, chatUnread, projects, waiting] = await Promise.all([
    invoices || orders || bills || pos || bank
      ? db
          .execute<{ overdue: number; toInvoice: number; billsDue: number; poLate: number; chequesDue: number }>(
            sql`SELECT
              ${invoices ? sql`(SELECT count(*)::int FROM invoices i WHERE i.status <> 'cancelled' AND i.due_date < ${today}::date AND ${OWED_IN} > 0 AND ${invoiceVisible(v, sql`i.id`)})` : none} AS overdue,
              ${orders ? sql`(SELECT count(*)::int FROM sales_orders o WHERE o.status IN ('open', 'delivered') AND ${orderVisible(v, { dealId: sql`o.deal_id`, quoteId: sql`o.quote_id` })})` : none} AS "toInvoice",
              ${bills ? sql`(SELECT count(*)::int FROM bills b WHERE b.kind IN ('bill', 'opening') AND b.status <> 'void' AND b.due_date <= ${today}::date + 7 AND ${OWED_OUT} > 0)` : none} AS "billsDue",
              ${pos ? sql`(SELECT count(*)::int FROM (${lateOrders(today)}) x)` : none} AS "poLate",
              ${bank ? sql`(SELECT count(*)::int FROM (${dueCheques(today)}) x)` : none} AS "chequesDue"`,
          )
          .then((x) => x.rows[0])
      : undefined,
    can(access, "chat.see") ? unreadTotal(access.user.id) : 0,
    can(access, "projects.see") ? projectsBadges(v) : undefined,
    toBill,
  ]);
  return { overdue: r?.overdue ?? 0, toInvoice: r?.toInvoice ?? 0, billsDue: r?.billsDue ?? 0, poLate: r?.poLate ?? 0, chequesDue: r?.chequesDue ?? 0, chatUnread, projOverdue: projects?.projOverdue ?? 0, toBill: waiting };
});
