/**
 * Editing saved Accounts documents: the kinds, where each one lives, and how two versions differ. No database here, so
 * pages, dialogs and server actions share it (lib/doc-edit.ts holds the server side).
 *
 * Anyone with Accounts corrects, cancels or voids a saved document, with a reason: its History and the audit log keep
 * what it said before, the admins are told when one is cancelled or voided, and closed months stay closed. Only a journal
 * is left to admins: anyone else sends a change request (a note) that an admin carries out by editing, or rejects.
 */
import { termsLabel } from "@/lib/invoicing";


export const DOC_TYPES = ["invoice", "receipt", "supplier_payment", "bill", "expense", "credit_note", "debit_note", "journal"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_LABEL: Record<DocType, string> = {
  invoice: "Invoice",
  receipt: "Payment receipt",
  supplier_payment: "Payment made",
  bill: "Bill",
  expense: "Expense",
  credit_note: "Credit note",
  debit_note: "Debit note",
  journal: "Journal",
};

/** Where the document is looked at (and edited from). */
export function docHref(type: DocType, id: number, extra?: { invoiceId?: number | null; billId?: number | null }): string {
  switch (type) {
    case "invoice":
      return `/accounts/invoices/${id}`;
    case "receipt":
      return `/accounts/payments?edit=${id}`;
    case "supplier_payment":
      return `/accounts/payments-made?edit=${id}`;
    case "bill":
      return `/accounts/bills/${id}`;
    case "expense":
      return `/accounts/bills/${id}`;
    case "credit_note":
      return extra?.invoiceId ? `/accounts/invoices/${extra.invoiceId}?note=${id}` : `/accounts/credit-notes/${id}`;
    case "debit_note":
      return extra?.billId ? `/accounts/bills/${extra.billId}?note=${id}` : `/accounts/debit-notes/${id}`;
    case "journal":
      return `/accounts/journals/${id}`;
  }
}

/** Where the document is edited, carrying out change request `requestId`. */
export function editHref(type: DocType, id: number, requestId: number, extra?: { invoiceId?: number | null; billId?: number | null }): string {
  switch (type) {
    case "invoice":
      return `/accounts/invoices/${id}?edit=1&request=${requestId}`;
    case "bill":
      return `/accounts/bills/${id}?edit=1&request=${requestId}`;
    case "journal":
      return `/accounts/journals/${id}/edit?request=${requestId}`;
    case "receipt":
    case "supplier_payment":
      return `${docHref(type, id)}&request=${requestId}`;
    default: {
      const base = docHref(type, id, extra);
      return `${base}${base.includes("?") ? "&" : "?"}request=${requestId}`;
    }
  }
}

/** A change request that asks to cancel or void the document, not to edit it: its note starts with one of these. */
export const voidNote = (type: DocType, why: string) => `${type === "invoice" ? "Cancel" : "Void"} it: ${why.trim()}`;
export const isVoidRequest = (note: string) => /^(Cancel|Void) it: /.test(note);
/** The reason inside such a note. */
export const voidReasonOf = (note: string) => note.replace(/^(Cancel|Void) it: /, "").slice(0, 300);

export type Snapshot = Record<string, unknown>;

export interface FieldChange {
  field: string;
  before: string;
  after: string;
}

const show = (v: unknown): string => {
  if (v == null || v === "") return "-";
  if (Array.isArray(v)) return v.map(show).join("; ");
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${show(x)}`).join(", ");
  return String(v);
};

const showField = (key: string, v: unknown) => (key === "termsDays" && typeof v === "number" ? termsLabel(v) : show(v));

/** What changed between two snapshots of a document, field by field ("lines" compared as one list). */
export function diffSnapshots(before: Snapshot, after: Snapshot, labels: Record<string, string> = {}): FieldChange[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const out: FieldChange[] = [];
  for (const k of keys) {
    const a = showField(k, before[k]);
    const b = showField(k, after[k]);
    if (a !== b) out.push({ field: labels[k] ?? k, before: a, after: b });
  }
  return out;
}

/** Field names as people read them, for the History dialog. */
export const FIELD_LABELS: Record<string, string> = {
  customer: "Customer",
  supplier: "Supplier",
  issueDate: "Date",
  supplyDate: "Date of supply",
  paidOn: "Date",
  billDate: "Date",
  dueDate: "Due date",
  termsDays: "Payment terms",
  customerTrn: "TRN",
  customerAddress: "Address",
  customerRef: "Customer PO",
  supplierRef: "Supplier reference",
  amount: "Amount",
  method: "Paid by",
  bankAccount: "Account",
  reference: "Reference",
  notes: "Note",
  subtotal: "Subtotal",
  vatAmount: "VAT",
  roundOff: "Round-off",
  total: "Total",
  lines: "Lines",
  reason: "Reason",
  memo: "Memo",
  date: "Date",
  bookedTo: "Booked to (project / order)",
  contact: "Contact",
  salesperson: "Salesperson",
  deal: "Deal",
  validUntil: "Valid until",
  vatPct: "VAT %",
  deliveryAddress: "Delivery address",
  terms: "Terms",
};
