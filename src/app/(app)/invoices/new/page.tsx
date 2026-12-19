import { contactPosition, getContact } from "@/lib/contacts/data";
import { notFound, redirect } from "next/navigation";
import { InvoiceForm, type InvoiceDraft } from "@/components/documents/invoice-form";
import { documentDetails } from "@/lib/accounts-data";
import { can } from "@/lib/auth/session";
import { DRAFT_SHAPE } from "@/lib/draft-kinds";
import { openDraft } from "@/lib/drafts";
import { bankAccountOptions } from "@/lib/ledger/data";
import { quoteBrand } from "@/lib/quote-view";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { dubaiToday } from "@/lib/dates";
import { currentOrgId, companyBook } from "@/lib/org";
import { rateOnDay } from "@/lib/tax/doc-tax";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { projectOfDeal } from "@/lib/projects-data";
import { getQuote, quoteDefaults, quoteLines } from "@/lib/quotes-data";
import { getSetting } from "@/lib/settings";
import { param } from "@/lib/list-params";
import { unitsOfItems, usualLineKind } from "@/lib/items-data";
import { addressText } from "@/lib/contacts/address";

export const metadata = { title: "New invoice" };

/** A tax invoice with no sales order: typed directly, for a customer (`?company=`), or filled in from a quote (`?quote=`); `?draft=` carries on with a draft. */
export default async function NewInvoicePage({ searchParams }: PageProps<"/invoices/new">) {
  const access = await requirePage("invoices.make");
  const sp = await searchParams;
  const draft = await openDraft<InvoiceDraft>(access.user.id, "invoice", Number(param(sp.draft)) || 0, DRAFT_SHAPE.invoice);
  // a draft knows its own quote and customer
  const quoteId = draft ? (draft.data.quote?.id ?? 0) : Number(param(sp.quote)) || 0;
  const companyParam = draft ? (draft.data.company?.id ?? 0) : Number(param(sp.company)) || 0;
  const [nextNumber, ourTrn, termsSetting, defaults] = await Promise.all([nextInvoiceNumber(), getSetting("quote_trn"), getSetting("default_terms_days"), quoteDefaults()]);
  const q = quoteId ? await getQuote(quoteId, viewerOf(access)) : null;
  if (quoteId && !q) notFound();
  if (q) {
    // already something else: go and look at it
    const [order, invoice] = await Promise.all([orderOfQuote(q.id), invoiceOfQuote(q.id)]);
    if (order) redirect(`/orders/${order.id}`);
    if (invoice) redirect(`/invoices/${invoice.id}`);
  }
  const companyId = q?.companyId ?? companyParam;
  const company = companyId ? await getContact(companyId) : null;
  if (companyId && (!company || (!q && !(await canSeeCompany(viewerOf(access), companyId))))) notFound();
  const position = company ? await contactPosition(company.id) : null;
  const [lines, project] = q ? await Promise.all([quoteLines(q.id), q.dealId ? projectOfDeal(q.dealId) : Promise.resolve(null)]) : [[], null];
  const lineKind: "product" | "service" = project ? "service" : await usualLineKind(access.features);
  const orgId = await currentOrgId();
  const [brand, details, accounts] = await Promise.all([quoteBrand(), documentDetails(), can(access, "receipts.make") ? bankAccountOptions(orgId) : []]);
  const [stockStart, stock] = access.features.has("stock") ? await Promise.all([stockStartOf(orgId), lineStockOf(orgId, lines.map((l) => l.itemId))]) : [null, new Map()];
  const units = await unitsOfItems(lines.map((l) => l.itemId), access);

  return (
    <InvoiceForm
      nextNumber={nextNumber}
      ourTrn={ourTrn}
      stockStart={stockStart}
      draft={draft}
      accounts={accounts}
      paper={{ brand, bank: details.bank, by: access.user.name }}
      initial={{
        company: company ? { id: company.id, name: company.name } : null,
        address: company ? addressText(company) : "",
        trn: company?.taxNumber ?? "",
        phone: company?.phone ?? "",
        nameAr: company?.nameAr,
        paperLang: company?.paperLang,
        credit: position ? { limit: company?.customer?.creditLimit ?? null, owes: position.theyOwe } : null,
        quote: q ? { id: q.id, number: q.number } : null,
        termsDays: q?.termsDays ?? company?.customer?.termsDays ?? Math.max(0, Math.floor(Number(termsSetting)) || 0),
        vatPct: q ? rateOnDay(await companyBook(), { vatPct: q.vatPct, day: dubaiToday(q.createdAt) }, dubaiToday()) : defaults.vatPct,
        lineKind,
        lines: lines.map((l) => ({ description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, units: units.get(l.itemId ?? 0), unitPrice: l.unitPrice, lineKind, itemId: l.itemId, itemSku: l.itemSku, stock: l.itemId ? (stock.get(l.itemId) ?? null) : null })),
      }}
    />
  );
}
