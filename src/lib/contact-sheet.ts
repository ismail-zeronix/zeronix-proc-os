import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { invoiceVisible, quoteVisible, viewerOf } from "@/lib/auth/visibility";
import { contactPosition, getContact, type Position } from "@/lib/contacts/data";
import { contactSides } from "@/lib/contacts/guard";
import { dubaiToday } from "@/lib/dates";
import { invoiceState, type InvoiceStateKey } from "@/lib/invoicing";

/**
 * A customer or supplier beside the list (`?contact=` on Customers and Suppliers): how to reach them, what is owed
 * either way, and their last papers. It asks what the full page asks: nothing comes back for someone who may not
 * open the contact, and each side only for whoever may see it.
 */

export interface SheetDoc {
  id: number;
  number: string;
  day: string;
  total: number;
  state?: { key: InvoiceStateKey; label: string };
  status?: string;
}
export interface ContactSheet {
  id: number;
  name: string;
  taxNumber: string;
  phone: string;
  email: string;
  region: string;
  customer: boolean;
  supplier: boolean;
  sales: boolean;
  purchases: boolean;
  /** May this person see what they owe us (invoices) and what we owe them (bills). */
  seesOwed: boolean;
  seesOwing: boolean;
  /** Zero for a side this person may not see. */
  position: Position;
  invoices: SheetDoc[];
  quotes: SheetDoc[];
  bills: SheetDoc[];
}

type InvRow = { id: number; number: string; day: string; due: string; status: string; total: number; credited: number; paid: number };
type DocRow = { id: number; number: string; day: string; total: number; status: string };

export async function contactSheet(a: Access, id: number): Promise<ContactSheet | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const sides = await contactSides(a, id);
  if (!sides.sales && !sides.purchases) return null;
  const [c, position] = await Promise.all([getContact(id), contactPosition(id)]);
  if (!c) return null;
  const today = dubaiToday();
  const v = viewerOf(a);
  const salesSide = sides.sales && !!c.customer;
  const buySide = sides.purchases && !!c.supplier;

  const [inv, quotes, bills] = await Promise.all([
    salesSide && can(a, "invoices.see")
      ? db.execute<InvRow>(sql`
          SELECT i.id, i.number, i.issue_date::text AS day, i.due_date::text AS due, i.status, i.total::float8 AS total, i.credited_total::float8 AS credited,
            coalesce((SELECT sum(p.amount) FROM payment_allocations p WHERE p.invoice_id = i.id AND p.voided_at IS NULL), 0)::float8 AS paid
          FROM invoices i WHERE i.company_id = ${id} AND i.kind <> 'opening' AND ${invoiceVisible(v, sql`i.id`)}
          ORDER BY i.issue_date DESC, i.id DESC LIMIT 5`)
      : null,
    salesSide && can(a, "quotes.see")
      ? db.execute<DocRow>(sql`
          SELECT q.id, q.number, q.created_at::date::text AS day, q.total::float8 AS total, q.status FROM quotes q
          WHERE q.company_id = ${id} AND q.status IN ('draft', 'sent') AND ${quoteVisible(v, { dealId: sql`q.deal_id`, ownerId: sql`q.owner_id`, createdBy: sql`q.created_by` })}
          ORDER BY q.created_at DESC LIMIT 3`)
      : null,
    buySide && can(a, "bills.see")
      ? db.execute<DocRow>(sql`
          SELECT b.id, b.number, b.bill_date::text AS day, b.total::float8 AS total, b.status FROM bills b
          WHERE b.supplier_id = ${id} AND b.status <> 'void' ORDER BY b.bill_date DESC, b.id DESC LIMIT 5`)
      : null,
  ]);

  return {
    id,
    name: c.name,
    taxNumber: c.taxNumber ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    region: c.region ?? "",
    customer: !!c.customer,
    supplier: !!c.supplier,
    sales: salesSide,
    purchases: buySide,
    seesOwed: salesSide && can(a, "invoices.see"),
    seesOwing: buySide && can(a, "bills.see"),
    position: {
      theyOwe: salesSide && can(a, "invoices.see") ? position.theyOwe : 0,
      theyOweLate: salesSide && can(a, "invoices.see") ? position.theyOweLate : 0,
      weOwe: buySide && can(a, "bills.see") ? position.weOwe : 0,
      weOweLate: buySide && can(a, "bills.see") ? position.weOweLate : 0,
    },
    invoices: (inv?.rows ?? []).map((r) => {
      const s = invoiceState({ status: r.status, total: r.total, creditedTotal: r.credited, dueDate: r.due }, r.paid, today);
      return { id: r.id, number: r.number, day: r.day, total: r.total, state: { key: s.key, label: s.label } };
    }),
    quotes: (quotes?.rows ?? []).map((r) => ({ id: r.id, number: r.number, day: r.day, total: r.total, status: r.status })),
    bills: (bills?.rows ?? []).map((r) => ({ id: r.id, number: r.number, day: r.day, total: r.total, status: r.status })),
  };
}
