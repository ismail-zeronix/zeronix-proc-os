import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, blankLine, linesFrom } from "@/components/doc-editor/state";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { docDefaults, editorProps, idParam } from "@/lib/editor-props";
import { invoiceDealOf } from "@/lib/invoice-deal";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { getQuote, quoteLines } from "@/lib/quotes-data";

export const metadata = { title: "New invoice · Zeronix Accounts" };

/** A tax invoice with no sales order: typed directly, for a customer (`?company=`) or a project (`?project=`, its deal id), filled in from a quote (`?quote=`), or a draft (`?draft=`). */
export default async function NewInvoicePage({ searchParams }: PageProps<"/accounts/invoices/new">) {
  const access = await requireFinance();
  const sp = await searchParams;
  const quoteId = idParam(sp.quote);
  const q = quoteId ? await getQuote(quoteId, financeViewerOf(access)) : null;
  if (quoteId && !q) notFound();
  if (q) {
    // already something else: go and look at it
    const [order, invoice] = await Promise.all([orderOfQuote(q.id), invoiceOfQuote(q.id)]);
    if (order) redirect(`/accounts/orders/${order.id}`);
    // a project's quote is invoiced in parts: the next one
    if (invoice && !invoice.stage) redirect(`/accounts/invoices/${invoice.id}`);
  }
  const [defaults, deal] = await Promise.all([docDefaults(access), invoiceDealOf(q ? q.dealId : idParam(sp.project))]);
  const companyId = q?.companyId ?? deal?.companyId ?? idParam(sp.company);
  const [company] = companyId ? await db.select().from(schema.companies).where(eq(schema.companies.id, companyId)) : [];
  if (companyId && !company) notFound();
  const vatPct = q?.vatPct ?? defaults.vatPct ?? 5;
  const taxCode = vatPct > 0 ? "SR" : "ZR";
  const service = deal?.kind === "project" || !access.trader;
  const lines = q ? linesFrom((await quoteLines(q.id)).map((l) => ({ ...l, cost: l.costAed, taxCode, lineKind: service ? "service" : l.lineKind }))) : [];

  const initial = blankDoc("invoice", {
    ...defaults,
    company: company ? { id: company.id, name: company.name, phone: company.phone } : null,
    address: company ? company.address || (company.emirate ? `${company.emirate}, United Arab Emirates` : "") : "",
    trn: company?.trn ?? "",
    quote: q ? { id: q.id, number: q.number } : null,
    termsDays: q?.termsDays ?? defaults.termsDays,
    vatPct,
    kind: deal ? deal.kind : q ? "product" : defaults.kind,
    deal,
    lines: lines.length ? lines : [blankLine(1, { taxCode, lineKind: access.trader ? "product" : "service" })],
  });
  return <DocEditor {...await editorProps(access, { base: "/accounts", initial, searchParams: sp })} />;
}
