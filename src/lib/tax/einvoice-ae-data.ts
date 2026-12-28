import { eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getInvoice } from "@/lib/accounts-data";
import { countryPack, regionOf } from "@/lib/countries";
import { companyBook, currentOrgId, orgProfile } from "@/lib/org";
import { lineTotal } from "@/lib/quotation";
import { sellerSnapshot } from "@/lib/seller";
import { chargedRate, docTax, lineVats } from "@/lib/tax/doc-tax";
import { CREDIT_REASONS, checkBuyer, checkDoc, checkSeller, pintAeXml, stableUuid, type CreditReason, type EDoc, type EParty, type Problem } from "./einvoice-ae";

/**
 * The e-invoice of a UAE invoice or one of its credit notes, built from what was issued: the customer's name and TRN as
 * printed, our details as they were on the day (seller snapshot), the lines and the VAT shared over them as on the paper.
 * The caller has already checked that this person may see the invoice.
 */

export interface EInvoice {
  doc: EDoc;
  problems: Problem[];
  /** How the credit note reason was picked, when it was not chosen by a person. */
  reasonGuess: string | null;
  fileName: string;
  xml: string;
}

/** UAE companies registered for VAT only: other countries have their own systems (or none yet). */
export async function einvoicingOn(): Promise<boolean> {
  return (await orgProfile()).taxRegime === "AE_VAT";
}

type Org = Awaited<ReturnType<typeof orgProfile>>;

/** Our details as an e-invoice gives them: the legal name, the address printed on papers and the emirate of the company. */
function sellerOf(snap: Awaited<ReturnType<typeof sellerSnapshot>>, org: Org): EDoc["seller"] {
  return {
    name: org.legalName || snap.company,
    trn: snap.trn || org.taxRegNo,
    street: oneLine(snap.address),
    city: regionOf(countryPack(org.country), org.emirate)?.name ?? "",
    region: org.emirate,
    country: org.country,
    iban: snap.bank?.iban ?? "",
    bankName: snap.bank?.name ?? "",
  };
}

const firstLine = (s: string) => s.split(/\r?\n/)[0]?.trim() ?? "";

/** Our street from the free-text address printed on papers: its lines on one line. */
const oneLine = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .join(", ");

export async function einvoiceFor(invoiceId: number, creditNoteId?: number | null): Promise<EInvoice | null> {
  const inv = await getInvoice(invoiceId);
  if (!inv || inv.kind !== "sale") return null;
  const credit = creditNoteId ? inv.credits.find((c) => c.id === creditNoteId) : null;
  if (creditNoteId && !credit) return null;
  const [book, org, orgId] = await Promise.all([companyBook(), orgProfile(), currentOrgId()]);
  const pack = countryPack(org.country);
  const snap = inv.sellerSnapshot ?? (await sellerSnapshot());
  const [contact] = await db
    .select({ street: schema.contacts.street, area: schema.contacts.area, city: schema.contacts.city, region: schema.contacts.region, country: schema.contacts.country, taxNumber: schema.contacts.taxNumber, name: schema.contacts.name })
    .from(schema.contacts)
    .where(eq(schema.contacts.id, inv.companyId));
  const rows = credit ? credit.items : inv.items;
  const itemIds = [...new Set(rows.map((r) => r.itemId).filter((x): x is number => !!x))];
  const skus = new Map(
    itemIds.length ? (await db.select({ id: schema.items.id, sku: schema.items.sku }).from(schema.items).where(inArray(schema.items.id, itemIds))).map((r) => [r.id, r.sku]) : [],
  );

  const dp = book.decimals;
  const nets = rows.map((r) => lineTotal(r, dp));
  const vatAmount = credit ? credit.vatAmount : inv.vatAmount;
  const vats = lineVats(
    rows.map((r, i) => ({ net: nets[i], ratePct: chargedRate(r.taxCode, book) })),
    vatAmount,
    dp,
  );
  const tax = docTax(
    rows.map((r, i) => ({ net: nets[i], code: r.taxCode })),
    book,
    vatAmount,
  );

  const seller = sellerOf(snap, org);
  const buyer: EParty = {
    name: inv.customerName || contact?.name || "",
    trn: inv.customerTrn || contact?.taxNumber || "",
    street: [contact?.street, contact?.area].filter(Boolean).join(", "),
    // in the UAE most addresses name the emirate as the city: it stands in when no city was typed
    city: contact?.city || regionOf(pack, contact?.region ?? "")?.name || "",
    region: contact?.region ?? "",
    country: contact?.country || org.country,
  };

  let reason: CreditReason | undefined;
  let reasonGuess: string | null = null;
  const chosen = credit ? CREDIT_REASONS.find((r) => r.code === credit.reasonCode) : undefined;
  if (chosen) reason = chosen.code;
  else if (credit) {
    // a note written before the grounds were asked: taken from what it did, and shown so a person can check it
    const whole = credit.total >= inv.total - 0.005;
    // units given back at the price they were sold at: they came back; a lower price on the same units: the price changed
    const price = new Map(inv.items.map((i) => [i.id, i.unitPrice]));
    const unitsBack = credit.goodsBack || credit.items.every((l) => l.invoiceItemId != null && price.get(l.invoiceItemId) === l.unitPrice);
    reason = whole && inv.status === "cancelled" ? "DL8.61.1.A" : unitsBack ? "DL8.61.1.D" : "DL8.61.1.C";
    reasonGuess = CREDIT_REASONS.find((r) => r.code === reason)!.label;
  }

  const doc: EDoc = {
    type: credit ? "credit" : "invoice",
    number: credit ? credit.number : inv.number,
    uuid: await stableUuid(`${orgId}:${credit ? `cn${credit.id}` : `inv${inv.id}`}`),
    issueDate: credit ? credit.issueDate : inv.issueDate,
    dueDate: credit ? null : inv.dueDate,
    currency: inv.currency || org.baseCurrency,
    buyerRef: credit ? "" : inv.customerRef,
    seller,
    buyer,
    lines: rows.map((r, i) => {
      const name = firstLine(r.description) || r.description;
      return {
        name,
        description: r.description.trim(),
        sku: (r.itemId && skus.get(r.itemId)) || "",
        qty: r.qty,
        unit: r.unit,
        kind: r.lineKind,
        unitPrice: r.unitPrice,
        net: nets[i],
        vat: vats[i],
        code: r.taxCode,
      };
    }),
    parts: tax.parts.map((p) => ({ code: p.code, net: p.net, tax: p.tax })),
    subtotal: credit ? credit.subtotal : inv.subtotal,
    vat: vatAmount,
    total: credit ? credit.total : inv.total,
    ...(credit ? { invoice: { number: inv.number, issueDate: inv.issueDate }, reason, reasonNote: credit.reason } : {}),
  };
  const problems = checkDoc(doc);
  if (reasonGuess) problems.push({ level: "check", text: `Reason sent: "${reasonGuess}" (from what the note did). Check it before it is sent.` });
  const regions = (p: EParty) => (p.country && p.country !== org.country ? p.region : (regionOf(pack, p.region)?.name ?? p.region));
  return { doc, problems, reasonGuess, fileName: `${doc.number}.xml`, xml: pintAeXml(doc, regions) };
}

export interface ReadyCustomer {
  id: number;
  name: string;
  invoices: number;
  lastDay: string;
  missing: string[];
  abroad: boolean;
}

/**
 * How ready the company is: what our own details lack, and the customers invoiced in the last year whose details would
 * stop their e-invoices (the documents copy the customer's name and TRN when issued; the address comes from the contact).
 */
export async function einvoiceReadiness(since: string): Promise<{ seller: Problem[]; customers: ReadyCustomer[]; invoices: number; blocked: number }> {
  const [org, snap] = await Promise.all([orgProfile(), sellerSnapshot()]);
  const rows = (
    await db.execute<{ id: number; name: string; tax_number: string; street: string; area: string; city: string; region: string; country: string; invoices: number; last_day: string }>(sql`
      SELECT c.id, c.name, c.tax_number, c.street, c.area, c.city, c.region, c.country, count(*)::int AS invoices, max(i.issue_date)::text AS last_day
      FROM invoices i JOIN contacts c ON c.id = i.company_id
      WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date >= ${since}
      GROUP BY c.id ORDER BY count(*) DESC, c.name`)
  ).rows;
  const customers = rows.map((r) => {
    const p = checkBuyer({ name: r.name, trn: r.tax_number, street: [r.street, r.area].filter(Boolean).join(", "), city: r.city || regionOf(countryPack(org.country), r.region)?.name || "", region: r.region, country: r.country || org.country }, true);
    return { id: r.id, name: r.name, invoices: r.invoices, lastDay: r.last_day, missing: p.filter((x) => x.level === "block").map((x) => x.text), abroad: p.some((x) => x.level === "check") };
  });
  const invoices = customers.reduce((n, c) => n + c.invoices, 0);
  const blocked = customers.filter((c) => c.missing.length).reduce((n, c) => n + c.invoices, 0);
  return { seller: checkSeller(sellerOf(snap, org)), customers: customers.filter((c) => c.missing.length || c.abroad), invoices, blocked };
}
