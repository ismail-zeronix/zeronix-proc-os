import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { db, schema } from "@/db";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { viewerOf } from "@/lib/auth/visibility";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { dubaiToday } from "@/lib/dates";
import { currentOrgId, companyBook, companyWords } from "@/lib/org";
import { rateOnDay } from "@/lib/tax/doc-tax";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { projectOfDeal } from "@/lib/projects-data";
import { getQuote, quoteDefaults, quoteLines } from "@/lib/quotes-data";
import { getSetting } from "@/lib/settings";
import { param } from "@/lib/list-params";
import { usualLineKind } from "@/lib/items-data";
import { regionAddress } from "@/lib/countries/words";

export const metadata = { title: "New invoice" };

/** A tax invoice with no sales order: typed directly, for a customer (`?company=`), or filled in from a quote (`?quote=`). */
export default async function NewInvoicePage({ searchParams }: PageProps<"/invoices/new">) {
  const access = await requirePage("invoices.make");
  const sp = await searchParams;
  const quoteId = Number(param(sp.quote)) || 0;
  const companyParam = Number(param(sp.company)) || 0;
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
  const [company] = companyId ? await db.select({ id: schema.companies.id, name: schema.companies.name, address: schema.companies.address, emirate: schema.companies.emirate, trn: schema.companies.trn }).from(schema.companies).where(eq(schema.companies.id, companyId)) : [];
  if (companyId && !company) notFound();
  const [lines, project] = q ? await Promise.all([quoteLines(q.id), q.dealId ? projectOfDeal(q.dealId) : Promise.resolve(null)]) : [[], null];
  const lineKind: "product" | "service" = project ? "service" : await usualLineKind(access.features);
  const orgId = await currentOrgId();
  const [stockStart, stock] = access.features.has("stock") ? await Promise.all([stockStartOf(orgId), lineStockOf(orgId, lines.map((l) => l.itemId))]) : [null, new Map()];

  return (
    <InvoiceForm
      nextNumber={nextNumber}
      ourTrn={ourTrn}
      stockStart={stockStart}
      initial={{
        company: company ? { id: company.id, name: company.name } : null,
        address: company ? company.address || regionAddress(company.emirate, await companyWords()) : "",
        trn: company?.trn ?? "",
        quote: q ? { id: q.id, number: q.number } : null,
        termsDays: q?.termsDays ?? Math.max(0, Math.floor(Number(termsSetting)) || 0),
        vatPct: q ? rateOnDay(await companyBook(), { vatPct: q.vatPct, day: dubaiToday(q.createdAt) }, dubaiToday()) : defaults.vatPct,
        lineKind,
        lines: lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice, lineKind, itemId: l.itemId, itemSku: l.itemSku, stock: l.itemId ? (stock.get(l.itemId) ?? null) : null })),
      }}
    />
  );
}
