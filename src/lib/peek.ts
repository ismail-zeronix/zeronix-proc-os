import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { can, type Access } from "@/lib/auth/session";
import { invoiceVisible, viewerOf } from "@/lib/auth/visibility";
import { contactPosition, getContact } from "@/lib/contacts/data";
import { contactSides } from "@/lib/contacts/guard";
import { dubaiToday } from "@/lib/dates";
import { invoiceState, type InvoiceStateKey } from "@/lib/invoicing";
import { companyMoney, companyWords } from "@/lib/org";
import { billState } from "@/lib/purchases";
import { longDay } from "@/lib/quotation";

/**
 * The short card shown when the pointer rests on a customer, supplier, invoice or bill link (components/peek-link.tsx).
 * It asks the same questions as the full page: a person who may not open the record gets nothing back.
 */

export interface PeekLine {
  label: string;
  value: string;
  /** "bad" for late or owed money, "good" for paid. */
  tone?: "bad" | "good";
}
export interface Peek {
  title: string;
  sub?: string;
  state?: { key: InvoiceStateKey; label: string };
  lines: PeekLine[];
}

export type PeekKind = "contact" | "invoice" | "bill";

interface Num extends Record<string, unknown> {
  number: string;
  day: string;
  total: number;
}

async function contactPeek(a: Access, id: number): Promise<Peek | null> {
  const sides = await contactSides(a, id);
  if (!sides.sales && !sides.purchases) return null;
  const [c, pos, m, w] = await Promise.all([getContact(id), contactPosition(id), companyMoney(), companyWords()]);
  if (!c) return null;
  const lines: PeekLine[] = [];
  // money owed either way only for people who may see invoices or bills, as the Customers and Suppliers lists
  if (sides.sales && c.customer && can(a, "invoices.see")) {
    lines.push({ label: "Owes us", value: m.money(pos.theyOwe), tone: pos.theyOweLate > 0 ? "bad" : undefined });
    if (pos.theyOweLate > 0) lines.push({ label: "Of which late", value: m.money(pos.theyOweLate), tone: "bad" });
    const v = viewerOf(a);
    const r = await db.execute<Num>(
      sql`SELECT i.number, i.issue_date::text AS day, i.total::float8 AS total FROM invoices i WHERE i.company_id = ${id} AND i.status <> 'cancelled' AND ${invoiceVisible(v, sql`i.id`)} ORDER BY i.issue_date DESC, i.id DESC LIMIT 1`
    );
    const last = r.rows[0];
    if (last) lines.push({ label: "Last invoice", value: `${last.number} · ${longDay(last.day)} · ${m.money(last.total)}` });
  }
  if (sides.purchases && c.supplier && can(a, "bills.see")) {
    lines.push({ label: "We owe them", value: m.money(pos.weOwe), tone: pos.weOweLate > 0 ? "bad" : undefined });
    const r = await db.execute<Num>(sql`SELECT b.number, b.bill_date::text AS day, b.total::float8 AS total FROM bills b WHERE b.supplier_id = ${id} AND b.status <> 'void' ORDER BY b.bill_date DESC, b.id DESC LIMIT 1`);
    const last = r.rows[0];
    if (last) lines.push({ label: "Last bill", value: `${last.number} · ${longDay(last.day)} · ${m.money(last.total)}` });
  }
  if (c.phone) lines.push({ label: "Phone", value: c.phone });
  if (c.email) lines.push({ label: "Email", value: c.email });
  const role = [c.customer ? "Customer" : null, c.supplier ? "Supplier" : null].filter(Boolean).join(" and ") || "Contact";
  return { title: c.name, sub: [role, c.taxNumber ? `${w.taxId} ${c.taxNumber}` : null].filter(Boolean).join(" · "), lines };
}

interface DocRow extends Record<string, unknown> {
  number: string;
  party: string;
  day: string;
  due: string;
  status: string;
  total: number;
  credited: number;
  paid: number;
}

async function invoicePeek(a: Access, id: number): Promise<Peek | null> {
  if (!can(a, "invoices.see")) return null;
  const r = await db.execute<DocRow>(sql`
    SELECT i.number, i.customer_name AS party, i.issue_date::text AS day, i.due_date::text AS due, i.status, i.total::float8 AS total, i.credited_total::float8 AS credited,
      coalesce((SELECT sum(p.amount) FROM payment_allocations p WHERE p.invoice_id = i.id AND p.voided_at IS NULL), 0)::float8 AS paid
    FROM invoices i WHERE i.id = ${id} AND ${invoiceVisible(viewerOf(a), sql`i.id`)}`);
  const d = r.rows[0];
  if (!d) return null;
  const m = await companyMoney();
  const s = invoiceState({ status: d.status, total: d.total, creditedTotal: d.credited, dueDate: d.due }, d.paid, dubaiToday());
  return {
    title: d.number,
    sub: d.party,
    state: { key: s.key, label: s.label },
    lines: [
      { label: "Date", value: longDay(d.day) },
      { label: "Due", value: longDay(d.due) },
      { label: "Total", value: m.money(d.total) },
      ...(d.credited > 0 ? [{ label: "Credited", value: m.money(d.credited) }] : []),
      { label: "Paid", value: m.money(s.paid), tone: s.key === "paid" ? ("good" as const) : undefined },
      ...(s.balance > 0 ? [{ label: "Still to pay", value: m.money(s.balance), tone: s.key === "overdue" ? ("bad" as const) : undefined }] : []),
    ],
  };
}

async function billPeek(a: Access, id: number): Promise<Peek | null> {
  if (!can(a, "bills.see")) return null;
  const r = await db.execute<DocRow>(sql`
    SELECT b.number, coalesce(c.name, b.paid_to, '') AS party, b.bill_date::text AS day, b.due_date::text AS due, b.status, b.total::float8 AS total, b.credited_total::float8 AS credited,
      coalesce((SELECT sum(p.amount) FROM supplier_payment_allocations p WHERE p.bill_id = b.id AND p.voided_at IS NULL), 0)::float8 AS paid
    FROM bills b LEFT JOIN contacts c ON c.id = b.supplier_id WHERE b.id = ${id}`);
  const d = r.rows[0];
  if (!d) return null;
  const m = await companyMoney();
  const s = billState({ status: d.status, total: d.total, creditedTotal: d.credited, dueDate: d.due }, d.paid, dubaiToday());
  return {
    title: d.number,
    sub: d.party,
    state: { key: s.key, label: s.label },
    lines: [
      { label: "Bill date", value: longDay(d.day) },
      { label: "Due", value: longDay(d.due) },
      { label: "Total", value: m.money(d.total) },
      { label: "Paid", value: m.money(s.paid), tone: s.key === "paid" ? ("good" as const) : undefined },
      ...(s.balance > 0 ? [{ label: "Still to pay", value: m.money(s.balance), tone: s.key === "overdue" ? ("bad" as const) : undefined }] : []),
    ],
  };
}

export async function peek(a: Access, kind: string, id: number): Promise<Peek | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  if (kind === "contact") return contactPeek(a, id);
  if (kind === "invoice") return invoicePeek(a, id);
  if (kind === "bill") return billPeek(a, id);
  return null;
}
