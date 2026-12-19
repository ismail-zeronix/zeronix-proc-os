import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getInvoice, getPayment, statement } from "@/lib/accounts-data";
import { can, seesCosts, type Access } from "@/lib/auth/session";
import { canSeeCompany, canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { countryPack } from "@/lib/countries";
import { companyBook, companyMoney } from "@/lib/org";
import { getOrder } from "@/lib/orders-data";
import { fillMessage, MESSAGE_LABELS, messagesFor, PAPER_NAMES, paperValues, waNumber, type MessageKey, type PaperRef, type SendKind } from "@/lib/paper-message";
import { platformMailReady } from "@/lib/platform-mail";
import { printPageToPdf } from "@/lib/pdf";
import { proposalPdf } from "@/lib/proposal-pdf";
import { snapshotOfQuote } from "@/lib/proposals-data";
import { getPurchaseOrder } from "@/lib/purchase-orders-data";
import { getBill } from "@/lib/purchases-data";
import { longDay } from "@/lib/quotation";
import { quoteBrand, toDoc } from "@/lib/quote-view";
import { quoteEmailValues, quotePdfName } from "@/lib/quote-email";
import { getQuote } from "@/lib/quotes-data";
import { getRefund } from "@/lib/refunds-data";
import { getSettings, type SettingKey } from "@/lib/settings";
import type { Right } from "@/modules";

/**
 * Everything the Send window needs about one paper: who gets it, the messages filled in, and the page its PDF is made
 * from. Who may see a paper is decided here by the same rules as its own page, and once more by the print page itself.
 */

/** Who may send a paper: the people who make it or work with its money. */
const SENDERS: Record<SendKind, readonly Right[]> = {
  quote: ["quotes.make", "quotes.edit"],
  proforma: ["orders.make", "orders.edit"],
  delivery: ["orders.make", "orders.edit", "deliveries.make"],
  invoice: ["invoices.make", "invoices.edit", "receipts.make"],
  credit: ["invoices.make", "invoices.edit", "receipts.make"],
  receipt: ["receipts.make", "receipts.edit"],
  refund: ["receipts.make", "payouts.make"],
  statement: ["invoices.make", "invoices.edit", "receipts.make"],
  "debit-note": ["bills.make", "bills.edit"],
  "purchase-order": ["purchaseOrders.make", "purchaseOrders.edit"],
};
export const sendersOf = (kind: SendKind): readonly Right[] => SENDERS[kind];
export const maySend = (access: Access, kind: SendKind): boolean => SENDERS[kind].some((r) => can(access, r));

/** What each paper is kept under in mail_sent_log, so "last sent" is found again. */
const LOG_TYPE: Record<SendKind, string> = { quote: "quote", proforma: "order", delivery: "delivery", invoice: "invoice", credit: "credit_note", receipt: "payment", refund: "refund", statement: "statement", "debit-note": "debit_note", "purchase-order": "purchase_order" };

interface Found {
  number: string;
  partyId: number;
  partyName: string;
  personId?: number | null;
  date: string;
  total?: number;
  balance?: number;
  dueDate?: string;
  late?: boolean;
  /** The print page, without the language. */
  path: string;
  query?: Record<string, string>;
  /** A quotation goes to the person who asked; everything about money to the address for invoices. */
  toPerson?: boolean;
  logId?: number;
}

async function find(access: Access, ref: PaperRef): Promise<Found | null> {
  const v = viewerOf(access);
  const { kind, id } = ref;
  if (kind === "invoice" || kind === "credit") {
    if (!can(access, "invoices.see") || !(await canSeeInvoice(v, id))) return null;
    const inv = await getInvoice(id);
    if (!inv || inv.kind === "opening") return null;
    const base = { partyId: inv.companyId, partyName: inv.customerName, path: `/print/invoice/${id}` };
    if (kind === "credit") {
      const c = ref.cn ? inv.credits.find((x) => x.id === ref.cn) : inv.credits.at(-1);
      return c ? { ...base, number: c.number, date: c.issueDate, total: c.total, query: { doc: "credit", cn: String(c.id) }, logId: c.id } : null;
    }
    return { ...base, number: inv.number, date: inv.issueDate, total: inv.total, balance: inv.state.balance, dueDate: inv.dueDate, late: inv.state.balance > 0 && inv.state.daysOverdue > 0 };
  }
  if (kind === "receipt") {
    const p = can(access, "receipts.see") ? await getPayment(id) : null;
    if (!p || p.voidedAt || !(await canSeeCompany(v, p.companyId))) return null;
    return { number: p.number, partyId: p.companyId, partyName: p.customerName, date: p.paidOn, total: p.amount, path: `/print/receipt/${id}` };
  }
  if (kind === "refund") {
    const r = await getRefund(id);
    const party = r?.companyId ?? r?.supplierId;
    if (!r || !party || r.voidedAt || !can(access, r.party === "customer" ? "receipts.see" : "payouts.see")) return null;
    if (r.companyId && !(await canSeeCompany(v, r.companyId))) return null;
    return { number: r.number, partyId: party, partyName: r.who.name, date: r.refundedOn, total: r.amount, path: `/print/refund/${id}` };
  }
  if (kind === "statement") {
    if (!can(access, "invoices.see") || !ref.from || !ref.to || ref.from > ref.to || !(await canSeeCompany(v, id))) return null;
    const s = await statement(id, ref.from, ref.to);
    if (!s) return null;
    return { number: `${longDay(ref.from)} to ${longDay(ref.to)}`, partyId: id, partyName: s.company.name, date: ref.to, total: s.closing, balance: s.closing, path: `/print/statement/${id}`, query: { from: ref.from, to: ref.to } };
  }
  if (kind === "debit-note") {
    if (!can(access, "bills.see")) return null;
    const [row] = await db.select({ billId: schema.debitNotes.billId }).from(schema.debitNotes).where(eq(schema.debitNotes.id, id));
    const bill = row ? await getBill(row.billId) : null;
    const d = bill?.debitNotes.find((x) => x.id === id);
    if (!bill?.supplier || !d) return null;
    return { number: d.number, partyId: bill.supplier.id, partyName: bill.supplier.name, date: d.issueDate, total: d.total, path: `/print/debit-note/${id}` };
  }
  if (kind === "purchase-order") {
    const p = can(access, "purchaseOrders.see") && seesCosts(access) ? await getPurchaseOrder(id) : null;
    if (!p || p.status === "cancelled") return null;
    return { number: p.number, partyId: p.supplierId, partyName: p.supplier.name, date: p.orderDate, total: p.total, path: `/print/purchase-order/${id}`, toPerson: true };
  }
  if (kind === "quote") {
    const q = can(access, "quotes.see") ? await getQuote(id, v) : null;
    return q ? { number: q.number, partyId: q.companyId, partyName: q.company.name, personId: q.personId, date: q.createdAt.toISOString().slice(0, 10), total: q.total, path: `/print/quote/${id}`, toPerson: true } : null;
  }
  const o = can(access, "orders.see") ? await getOrder(id, v) : null;
  if (!o || (kind === "delivery" && !o.dnNumber)) return null;
  const base = { partyId: o.companyId, partyName: o.company.name, personId: o.personId, date: o.createdAt.toISOString().slice(0, 10), path: `/print/order/${id}`, toPerson: true };
  return kind === "delivery" ? { ...base, number: o.dnNumber!, query: { doc: "delivery", ...(ref.plain ? { plain: "1" } : {}) } } : { ...base, number: o.number, total: o.total };
}

/** The address and phone a paper goes to: the person it is about, or the contact's own. */
async function whoGets(f: Found) {
  const [[c], people] = await Promise.all([
    db.select({ email: schema.contacts.email, phone: schema.contacts.phone }).from(schema.contacts).where(eq(schema.contacts.id, f.partyId)),
    db.select().from(schema.contactPeople).where(eq(schema.contactPeople.companyId, f.partyId)).orderBy(schema.contactPeople.id),
  ]);
  const person = people.find((p) => p.id === f.personId) ?? (people.length === 1 ? people[0] : null);
  const company = c?.email ?? "";
  const own = person?.email || people.find((p) => p.email)?.email || "";
  return {
    contact: person?.name ?? "",
    email: f.toPerson ? own || company : company || own,
    phone: person?.whatsapp || person?.phone || c?.phone || "",
  };
}

const cleanName = (s: string) => s.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);

export async function paperToSend(access: Access, ref: PaperRef) {
  const f = await find(access, ref);
  if (!f) return null;
  const [who, settings, brand, { money }, book, snapshot] = await Promise.all([whoGets(f), getSettings(), quoteBrand(), companyMoney(), companyBook(), ref.kind === "quote" ? snapshotOfQuote(ref.id) : Promise.resolve(null)]);
  const name = snapshot ? "proposal" : PAPER_NAMES[ref.kind];
  const amount = (n: number | undefined) => (n === undefined ? "" : money(n));
  const values = paperValues({ paper: name, number: f.number, customer: f.partyName, contact: who.contact, date: longDay(f.date), total: amount(f.total), balance: amount(f.balance), dueDate: f.dueDate ? longDay(f.dueDate) : "", myName: access.user.name, ourCompany: brand.company });
  let draft = false;
  let dealId: number | null = null;
  if (ref.kind === "quote") {
    const q = (await getQuote(ref.id, viewerOf(access)))!;
    const doc = toDoc(q, book);
    Object.assign(values, quoteEmailValues({ currency: book, quote: { number: q.number, company: q.company.name, contact: who.contact, validUntil: q.validUntil, total: q.total, noVat: doc.noVat, items: doc.items }, deal: q.dealTitle, myName: access.user.name, ourCompany: brand.company }));
    draft = q.status === "draft";
    dealId = q.dealId;
  }
  const query = new URLSearchParams({ ...f.query, ...(ref.lang ? { lang: ref.lang } : {}) }).toString();
  const api = { quote: `/api/quotes/${ref.id}/pdf`, invoice: "invoice", credit: "invoice", proforma: "order", delivery: "order", receipt: "receipt", refund: "refund", statement: "statement", "debit-note": "debit-note", "purchase-order": "purchase-order" }[ref.kind];
  return {
    ref,
    name,
    number: f.number,
    partyName: f.partyName,
    email: who.email,
    phone: waNumber(who.phone, countryPack(book.country).phonePrefix),
    prefix: countryPack(book.country).phonePrefix,
    messages: messagesFor(ref.kind, f.late).map((key: MessageKey) => ({
      key,
      label: MESSAGE_LABELS[key],
      subject: fillMessage(settings[`${key === "quote" ? "quote_email" : `email_${key}`}_subject` as SettingKey], values),
      body: fillMessage(settings[`${key === "quote" ? "quote_email" : `email_${key}`}_body` as SettingKey], values),
    })),
    whatsapp: fillMessage(settings.whatsapp_text, values),
    pdfName: ref.kind === "quote" ? quotePdfName(f.number, f.partyName, snapshot ? "Proposal" : "Quotation") : `${cleanName(`${ref.kind === "statement" ? `Statement ${f.partyName}` : f.number}`)}.pdf`,
    pdfHref: `${api.startsWith("/") ? api : `/api/documents/${api}/${ref.id}/pdf`}${query ? `?${query}` : ""}`,
    path: `${f.path}${query ? `?${query}` : ""}`,
    proposal: !!snapshot,
    mailReady: platformMailReady(),
    draft,
    dealId,
    log: { docType: LOG_TYPE[ref.kind], docId: f.logId ?? ref.id },
  };
}
export type PaperToSend = NonNullable<Awaited<ReturnType<typeof paperToSend>>>;

/** The file that goes with the email, made from the print page as the person who sends it. */
export const paperPdf = (p: PaperToSend, session: string): Promise<Buffer> =>
  p.proposal ? proposalPdf(p.path, session, `Quotation No. ${p.number}`) : printPageToPdf(p.path, session, p.ref.kind === "quote" ? { footer: `Quotation ${p.number}` } : {});

export interface LastSent {
  to: string;
  at: string;
  by: string;
}

/** The last time a paper was emailed, and to whom. */
export async function lastSent(docType: string, docId: number): Promise<LastSent | null> {
  const L = schema.mailSentLog;
  const [r] = await db
    .select({ to: L.toAddresses, at: L.sentAt, by: sql<string>`coalesce(${schema.users.name}, '')` })
    .from(L)
    .leftJoin(schema.users, eq(schema.users.id, L.userId))
    .where(and(eq(L.docType, docType), eq(L.docId, docId)))
    .orderBy(desc(L.id))
    .limit(1);
  return r ? { to: r.to, at: r.at.toISOString(), by: r.by } : null;
}
