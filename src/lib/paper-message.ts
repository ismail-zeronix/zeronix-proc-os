/**
 * The messages that carry a paper to a customer or supplier: an email (with the PDF attached) or a WhatsApp text. The
 * words are the company's own (Settings › Texts and email); {placeholders} are filled in here. Pure, so it is easy to test.
 */
import { fillTemplate } from "@/lib/quote-email";
import type { PaperLang } from "@/lib/paper-words";

/** Every paper that can be sent. A reminder is not a paper: it is another message around the invoice. */
export const SEND_KINDS = ["quote", "proforma", "delivery", "invoice", "credit", "receipt", "refund", "statement", "debit-note", "purchase-order"] as const;
export type SendKind = (typeof SEND_KINDS)[number];

/** Which paper, the way the print pages name it. */
export interface PaperRef {
  kind: SendKind;
  /** The quote, order, invoice, payment, refund, debit note or purchase order; the contact for a statement. */
  id: number;
  /** One credit note of the invoice (the last one when left out). */
  cn?: number;
  /** Left out: the customer's own language, then the company's usual one. */
  lang?: PaperLang;
  /** A statement's first and last day. */
  from?: string;
  to?: string;
  /** A delivery note without our name. */
  plain?: boolean;
}

/** How the messages name a paper in the middle of a sentence. */
export const PAPER_NAMES: Record<SendKind, string> = {
  quote: "quotation",
  proforma: "proforma invoice",
  delivery: "delivery note",
  invoice: "invoice",
  credit: "credit note",
  receipt: "receipt",
  refund: "refund voucher",
  statement: "statement of account",
  "debit-note": "debit note",
  "purchase-order": "purchase order",
};

const END = "\n\nBest regards,";

export const DEFAULT_MESSAGES = {
  email_invoice_subject: "Invoice {number} | {our_company}",
  email_invoice_body: `Dear {contact},\n\nPlease find attached our invoice {number} for {total}.\n\nDue date: {due_date}\nStill to pay: {balance}\n\nPlease write the invoice number on your payment. Thank you for your business.${END}`,
  email_reminder_subject: "Reminder: invoice {number} was due on {due_date}",
  email_reminder_body: `Dear {contact},\n\nOur records show that invoice {number} for {total} was due on {due_date}, and {balance} is still open.\n\nPlease arrange the payment, or tell us if something on the invoice is not right. The invoice is attached again. If you have already paid, please ignore this message and accept our thanks.${END}`,
  email_receipt_subject: "Receipt {number} | {our_company}",
  email_receipt_body: `Dear {contact},\n\nThank you for your payment of {total}. Our receipt {number} is attached.${END}`,
  email_statement_subject: "Statement of account, {number} | {our_company}",
  email_statement_body: `Dear {contact},\n\nPlease find attached your statement of account, {number}.\n\nBalance: {balance}\n\nPlease tell us if anything does not match your records.${END}`,
  email_other_subject: "{paper} {number} | {our_company}",
  email_other_body: `Dear {contact},\n\nPlease find attached our {paper} {number}.\n\nPlease contact us if you have any questions.${END}`,
  whatsapp_text: "Hello {first_name},\n\nHere is your {paper} {number} from {our_company}: {total}.\n\nBest regards,\n{my_name}",
} as const;

export type MessageKey = "quote" | "invoice" | "reminder" | "receipt" | "statement" | "other";
export const MESSAGE_LABELS: Record<MessageKey, string> = { quote: "Quote", invoice: "Invoice", reminder: "Reminder to pay", receipt: "Receipt", statement: "Statement", other: "Other papers" };

/** The messages that fit a paper, the likeliest first: a late invoice starts with the reminder. */
export function messagesFor(kind: SendKind, late = false): MessageKey[] {
  if (kind === "invoice") return late ? ["reminder", "invoice"] : ["invoice"];
  if (kind === "quote" || kind === "receipt" || kind === "statement") return [kind];
  return ["other"];
}

export interface PaperValues {
  paper: string;
  number: string;
  customer: string;
  /** The person, when we know one. */
  contact: string;
  date: string;
  /** Money as text; empty when the paper has no amount (a delivery note). */
  total: string;
  balance: string;
  dueDate: string;
  myName: string;
  ourCompany: string;
}

/** What each {placeholder} becomes. */
export function paperValues(v: PaperValues): Record<string, string> {
  const contact = v.contact.trim();
  return {
    paper: v.paper,
    number: v.number,
    customer: v.customer,
    contact: contact || "Sir/Madam",
    first_name: contact.split(/\s+/)[0] || "Sir/Madam",
    date: v.date,
    total: v.total,
    balance: v.balance,
    due_date: v.dueDate,
    my_name: v.myName,
    our_company: v.ourCompany,
  };
}

/**
 * Fills a text in. Where a paper has no amount, "from us: ." becomes "from us." rather than a hole; a line that starts
 * with {paper} starts with a capital letter.
 */
export function fillMessage(template: string, values: Record<string, string>): string {
  const text = fillTemplate(template, values)
    .replace(/[:,]?[ \t]+\.(?=\s|$)/g, ".")
    .replace(/[ \t]{2,}/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A phone number the way wa.me needs it: only digits, with the country's code. "050 123 4567" is read as a number in the
 * company's own country. Of several numbers the first counts. Empty when it cannot be one.
 */
export function waNumber(phone: string, prefix: string): string {
  const first = phone.split(/[,;/|]/)[0].trim();
  const digits = first.replace(/\D/g, "");
  const code = prefix.replace(/\D/g, "");
  const full = first.startsWith("+") ? digits : digits.startsWith("00") ? digits.slice(2) : digits.startsWith(code) && digits.length > 9 ? digits : code + digits.replace(/^0/, "");
  return digits.length >= 7 && full.length >= 10 && full.length <= 15 ? full : "";
}

export const waLink = (number: string, text: string): string => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
