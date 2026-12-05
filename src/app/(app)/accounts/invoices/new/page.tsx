import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { db, schema } from "@/db";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import { requireFinance } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { invoiceDealOf, invoiceLineRules } from "@/lib/invoice-deal";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { projectOfDeal } from "@/lib/projects-data";
import { getQuote, quoteDefaults, quoteLines } from "@/lib/quotes-data";
import { param } from "@/lib/sales-base";
import { getSetting } from "@/lib/settings";

export const metadata = { title: "New invoice · Zeronix Accounts" };

/** A tax invoice with no sales order: typed directly, for a customer (`?company=`) or a project (`?project=`, its deal id), or filled in from a quote (`?quote=`). */
export default async function NewInvoicePage({ searchParams }: PageProps<"/accounts/invoices/new">) {
  const access = await requireFinance();
  const sp = await searchParams;
  const quoteId = Number(param(sp.quote)) || 0;
  const projectDeal = await invoiceDealOf(Number(param(sp.project)) || 0);
  const companyParam = projectDeal?.companyId ?? (Number(param(sp.company)) || 0);
  const [nextNumber, ourTrn, termsSetting, defaults, notes, terms] = await Promise.all([nextInvoiceNumber(), getSetting("quote_trn"), getSetting("default_terms_days"), quoteDefaults(), getSetting("invoice_notes"), getSetting("invoice_terms")]);
  const q = quoteId ? await getQuote(quoteId, financeViewerOf(access)) : null;
  if (quoteId && !q) notFound();
  if (q) {
    // already something else: go and look at it
    const [order, invoice] = await Promise.all([orderOfQuote(q.id), invoiceOfQuote(q.id)]);
    if (order) redirect(`/accounts/orders/${order.id}`);
    if (invoice) redirect(`/accounts/invoices/${invoice.id}`);
  }
  const companyId = q?.companyId ?? companyParam;
  const [company] = companyId ? await db.select({ id: schema.companies.id, name: schema.companies.name, address: schema.companies.address, emirate: schema.companies.emirate, trn: schema.companies.trn }).from(schema.companies).where(eq(schema.companies.id, companyId)) : [];
  if (companyId && !company) notFound();
  const [lines, project] = q ? await Promise.all([quoteLines(q.id), q.dealId ? projectOfDeal(q.dealId) : Promise.resolve(null)]) : [[], null];
  const lineKind: "product" | "service" = project || !access.trader ? "service" : "product";
  const orgId = await currentOrgId();
  const [stockStart, stock] = access.trader ? await Promise.all([stockStartOf(orgId), lineStockOf(orgId, lines.map((l) => l.itemId))]) : [null, new Map()];
  const [rules, quoteDeal] = await Promise.all([invoiceLineRules(orgId), invoiceDealOf(q?.dealId)]);
  const deal = q ? quoteDeal : projectDeal;

  return (
    <InvoiceForm
      nextNumber={nextNumber}
      ourTrn={ourTrn}
      stockStart={stockStart}
      rules={rules}
      defaults={{ notes, terms }}
      initial={{
        notes,
        terms,
        company: company ? { id: company.id, name: company.name } : null,
        address: company ? company.address || (company.emirate ? `${company.emirate}, United Arab Emirates` : "") : "",
        trn: company?.trn ?? "",
        quote: q ? { id: q.id, number: q.number } : null,
        termsDays: q?.termsDays ?? Math.max(0, Math.floor(Number(termsSetting)) || 0),
        vatPct: q?.vatPct ?? defaults.vatPct,
        lineKind,
        kind: deal?.kind === "project" ? "project" : "product",
        deal,
        lines: lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice, lineKind, itemId: l.itemId, itemSku: l.itemSku, stock: l.itemId ? (stock.get(l.itemId) ?? null) : null })),
      }}
    />
  );
}
