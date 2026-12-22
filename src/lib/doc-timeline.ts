import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { companyMoney } from "@/lib/org";

/**
 * What happened to a quote, invoice or bill, oldest first: made, sent, corrected, paid, credited, cancelled. Read from
 * the documents themselves (payments, notes, corrections, the send log), so it needs no log of its own. The page that
 * shows it has already checked that the person may see the document.
 */

export type StepTone = "good" | "bad" | "info";
export interface Step {
  at: Date;
  label: string;
  who?: string;
  note?: string;
  href?: string;
  tone?: StepTone;
}
export type TimelineKind = "invoice" | "quote" | "bill";

type Row = {
  at: Date | string;
  what: string;
  who: string | null;
  ref: string | null;
  ref_id: number | null;
  note: string | null;
  amount: number | null;
};

const by = (who: string) => sql`(SELECT u.name FROM users u WHERE u.id = ${sql.raw(who)})`;

function invoiceSql(id: number): SQL {
  return sql`
    SELECT i.created_at AS at, 'made' AS what, ${by("i.created_by")} AS who, q.number AS ref, q.id AS ref_id, NULL::text AS note, NULL::float8 AS amount
      FROM invoices i LEFT JOIN quotes q ON q.id = i.quote_id WHERE i.id = ${id}
    UNION ALL SELECT m.sent_at, 'sent', ${by("m.user_id")}, NULL, NULL, m.to_addresses, NULL FROM mail_sent_log m WHERE m.doc_type = 'invoice' AND m.doc_id = ${id}
    UNION ALL SELECT v.changed_at, 'corrected', ${by("v.changed_by")}, NULL, NULL, v.reason, NULL FROM document_versions v WHERE v.doc_type = 'invoice' AND v.doc_id = ${id}
    UNION ALL SELECT a.created_at, 'paid', ${by("a.created_by")}, p.number, p.id, NULL, a.amount::float8 FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = ${id}
    UNION ALL SELECT a.voided_at, 'unpaid', NULL, p.number, p.id, NULL, a.amount::float8 FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = ${id} AND a.voided_at IS NOT NULL
    UNION ALL SELECT c.created_at, 'credited', ${by("c.created_by")}, c.number, c.id, c.reason, c.total::float8 FROM credit_notes c WHERE c.invoice_id = ${id}
    UNION ALL SELECT l.at, 'cancelled', ${by("l.user_id")}, NULL, NULL, l.summary, NULL FROM audit_log l WHERE l.entity = 'invoice' AND l.entity_id = ${id} AND l.action = 'invoice.cancel'`;
}

function quoteSql(id: number): SQL {
  return sql`
    SELECT q.created_at AS at, 'made' AS what, ${by("q.created_by")} AS who, NULL::text AS ref, NULL::int AS ref_id, NULL::text AS note, NULL::float8 AS amount FROM quotes q WHERE q.id = ${id}
    UNION ALL SELECT m.sent_at, 'sent', ${by("m.user_id")}, NULL, NULL, m.to_addresses, NULL FROM mail_sent_log m WHERE m.doc_type = 'quote' AND m.doc_id = ${id}
    UNION ALL SELECT q.sent_at, 'marked-sent', NULL, NULL, NULL, NULL, NULL FROM quotes q
      WHERE q.id = ${id} AND q.sent_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM mail_sent_log m WHERE m.doc_type = 'quote' AND m.doc_id = ${id})
    UNION ALL SELECT l.at, 'decided', ${by("l.user_id")}, NULL, NULL, l.summary, NULL FROM audit_log l WHERE l.entity = 'quote' AND l.entity_id = ${id} AND l.action IN ('quote.status', 'quote.accept')
    UNION ALL SELECT o.created_at, 'ordered', ${by("o.created_by")}, o.number, o.id, NULL, NULL FROM sales_orders o WHERE o.quote_id = ${id}
    UNION ALL SELECT i.created_at, 'invoiced', ${by("i.created_by")}, i.number, i.id, NULL, i.total::float8 FROM invoices i WHERE i.quote_id = ${id}`;
}

function billSql(id: number): SQL {
  return sql`
    SELECT b.created_at AS at, 'made' AS what, ${by("b.created_by")} AS who, po.number AS ref, po.id AS ref_id, NULL::text AS note, NULL::float8 AS amount
      FROM bills b LEFT JOIN purchase_orders po ON po.id = b.purchase_order_id WHERE b.id = ${id}
    UNION ALL SELECT v.changed_at, 'corrected', ${by("v.changed_by")}, NULL, NULL, v.reason, NULL FROM document_versions v WHERE v.doc_type = 'bill' AND v.doc_id = ${id}
    UNION ALL SELECT a.created_at, 'paid', ${by("a.created_by")}, p.number, p.id, NULL, a.amount::float8 FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.bill_id = ${id}
    UNION ALL SELECT a.voided_at, 'unpaid', NULL, p.number, p.id, NULL, a.amount::float8 FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.bill_id = ${id} AND a.voided_at IS NOT NULL
    UNION ALL SELECT d.created_at, 'credited', ${by("d.created_by")}, d.number, d.id, d.reason, d.total::float8 FROM debit_notes d WHERE d.bill_id = ${id}
    UNION ALL SELECT b.voided_at, 'cancelled', NULL, NULL, NULL, b.void_reason, NULL FROM bills b WHERE b.id = ${id} AND b.voided_at IS NOT NULL`;
}

const QUERIES: Record<TimelineKind, (id: number) => SQL> = { invoice: invoiceSql, quote: quoteSql, bill: billSql };

/** Where the record a step points at opens. */
function hrefOf(kind: TimelineKind, what: string, refId: number, id: number): string | undefined {
  if (what === "made") return kind === "invoice" ? `/quotes/${refId}` : kind === "bill" ? `/purchase-orders/${refId}` : undefined;
  if (what === "paid" || what === "unpaid") return kind === "invoice" ? `/print/receipt/${refId}` : `/print/payment-voucher/${refId}`;
  if (what === "credited") return kind === "invoice" ? `/print/invoice/${id}?doc=credit&cn=${refId}` : `/print/debit-note/${refId}`;
  if (what === "ordered") return `/orders/${refId}`;
  if (what === "invoiced") return `/invoices/${refId}`;
  return undefined;
}

export async function docTimeline(kind: TimelineKind, id: number): Promise<Step[]> {
  const r = await db.execute<Row>(sql`SELECT * FROM (${QUERIES[kind](id)}) s WHERE s.at IS NOT NULL ORDER BY s.at, s.what`);
  const { money } = await companyMoney();
  const paper = kind === "invoice" ? "Invoice" : kind === "quote" ? "Quote" : "Bill";
  return r.rows.map((x): Step => {
    const href = x.ref_id ? hrefOf(kind, x.what, x.ref_id, id) : undefined;
    const amount = x.amount != null ? money(x.amount) : "";
    const base = { at: new Date(x.at), who: x.who ?? undefined, href };
    switch (x.what) {
      case "made":
        return { ...base, label: x.ref ? `${paper} made from ${x.ref}` : `${paper} made` };
      case "sent":
        return { ...base, label: "Sent by email", note: x.note || undefined, tone: "info" };
      case "marked-sent":
        return { ...base, label: "Marked as sent", tone: "info" };
      case "corrected":
        return { ...base, label: "Corrected", note: x.note || undefined };
      case "paid":
        return { ...base, label: kind === "bill" ? `${amount} paid · ${x.ref}` : `${amount} received · ${x.ref}`, tone: "good" };
      case "unpaid":
        return { ...base, label: `${amount} taken off · ${x.ref}`, tone: "bad" };
      case "credited":
        return { ...base, label: `${kind === "bill" ? "Debit" : "Credit"} note ${x.ref} · ${amount}`, note: x.note || undefined };
      case "cancelled":
        return { ...base, label: kind === "bill" ? "Voided" : "Cancelled", note: x.note || undefined, tone: "bad" };
      case "decided":
        return { ...base, label: x.note || "Answer recorded", tone: "info" };
      case "ordered":
        return { ...base, label: `Order ${x.ref} made`, tone: "good" };
      case "invoiced":
        return { ...base, label: `Invoice ${x.ref} made · ${amount}`, tone: "good" };
      default:
        return { ...base, label: x.what };
    }
  });
}
