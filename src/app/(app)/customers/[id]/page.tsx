import { FilePlus2, Pencil, Printer, ReceiptText, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RefundList } from "@/components/allocation-ui";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId, companyWords } from "@/lib/org";
import { listRefunds } from "@/lib/refunds-data";
import { AppLink } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { CustomerOwnersMenu } from "@/components/customer-owners";
import { InvoiceTable } from "@/components/invoice-table";
import { OpeningInvoiceDialog } from "@/components/opening-ui";
import { StatementDocument } from "@/components/money-documents";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { QuoteStatusBadge } from "@/components/quote-bits";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UrlTabs } from "@/components/url-tabs";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { companyBalance, customerAdvances, listInvoices, listPayments, openInvoices, statement } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { companyOwners } from "@/lib/company-owners";
import { dayLabel, dubaiToday } from "@/lib/dates";
import { methodLabel } from "@/lib/invoicing";
import { listOrders } from "@/lib/orders-data";
import { longDay } from "@/lib/quotation";
import { listQuotes } from "@/lib/quotes-data";
import { quoteBrand } from "@/lib/quote-view";
import { customerOwnerUsers } from "@/lib/sales-data";
import { CompanyDialog } from "@/app/(app)/crm/companies/company-ui";
import { param } from "@/lib/list-params";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Customer" };

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * One customer: billing details, what they owe, their quotes, orders and invoices, and the statement of
 * account for a period (print or save as PDF). Each tab and button is there for the people whose role covers it.
 */
export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const access = await requirePage("customers.see");
  const { money } = await companyMoney();
  const id = Number((await params).id);
  const sp = await searchParams;
  const may = {
    quotes: can(access, "quotes.see"),
    orders: can(access, "orders.see"),
    invoices: can(access, "invoices.see"),
    receipts: can(access, "receipts.see"),
    takeMoney: can(access, "receipts.make"),
    refund: can(access, "receipts.cancel"),
  };
  const prices = can(access, "prices.see");
  const v = viewerOf(access);
  if (!Number.isInteger(id) || id < 1 || !(await canSeeCompany(v, id))) notFound();
  const today = dubaiToday();
  const to = isDay(sp.to) ? sp.to : today;
  const from = isDay(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 4)}-01-01`;
  const [s, invoices, bal, brand, [company], orders, allQuotes, owners, users, payments, advances, open] = await Promise.all([
    statement(id, from, to),
    may.invoices ? listInvoices({ companyId: id, v }) : Promise.resolve([]),
    companyBalance(id),
    quoteBrand(),
    db.select().from(schema.companies).where(eq(schema.companies.id, id)),
    may.orders ? listOrders(v, { companyId: id }) : Promise.resolve([]),
    may.quotes ? listQuotes(v) : Promise.resolve([]),
    companyOwners(id),
    customerOwnerUsers(),
    may.receipts ? listPayments({ companyId: id }) : Promise.resolve([]),
    may.receipts ? customerAdvances(id) : Promise.resolve([]),
    may.takeMoney ? openInvoices(id) : Promise.resolve([]),
  ]);
  const [accounts, refunds] = may.receipts ? await Promise.all([currentOrgId().then(bankAccountOptions), listRefunds({ companyId: id })]) : [[], []];
  if (!s || !company) notFound();
  const quotes = allQuotes.filter((q) => q.companyId === id);
  const paidIn = s.lines.filter((l) => l.kind === "payment").reduce((n, l) => n + l.credit, 0);
  const invoicedIn = s.lines.filter((l) => l.kind === "invoice").reduce((n, l) => n + l.debit, 0);
  // open on the first tab with something in it
  const tab = param(sp.tab) ?? (invoices.length ? "invoices" : orders.length ? "orders" : quotes.length ? "quotes" : may.invoices ? "invoices" : "orders");

  const advance = advances.reduce((n, a) => n + a.left, 0);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={`/customers`} />
        <div className="grid min-w-48 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">{company.name}</h1>
          <span className="truncate text-xs text-muted-foreground">
            {[company.trn ? `${(await companyWords()).taxId} ${company.trn}` : "No tax number saved", company.address || company.emirate].filter(Boolean).join(" · ")}
            {can(access, "leads.see") && (
              <>
                {" · "}
                <AppLink href={`/crm/companies/${id}`} className="hover:underline">
                  contacts and deals
                </AppLink>
              </>
            )}
          </span>
        </div>
        <CustomerOwnersMenu companyId={id} owners={owners} users={users} canEdit={access.seesAll && can(access, "customers.edit")} />
        {can(access, "books.edit") && <OpeningInvoiceDialog company={{ id: company.id, name: company.name }} />}
        {may.takeMoney && advances.length > 0 && open.length > 0 && <ApplyAdvanceDialog party="customer" advances={advances} documents={open} />}
        {may.refund && advances.length > 0 && <RefundAdvanceDialog party="customer" advances={advances} accounts={accounts} />}
        {can(access, "quotes.make") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/quotes/new?company=${company.id}`} />} title="A quick quote for this customer, no deal needed">
            <FilePlus2 /> New quote
          </Button>
        )}
        {can(access, "invoices.make") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/invoices/new?company=${company.id}`} />}>
            <ReceiptText /> New invoice
          </Button>
        )}
        {may.takeMoney && (
          <Button size="sm" nativeButton={false} render={<Link href={`/payments-in/new?company=${company.id}`} />}>
            <Wallet /> Payment received
          </Button>
        )}
        {can(access, "customers.edit") && <CompanyDialog
          company={{ id: company.id, name: company.name, industry: company.industry, emirate: company.emirate, website: company.website, phone: company.phone, tradeLicenseNo: company.tradeLicenseNo, trn: company.trn, address: company.address, source: company.source, notes: company.notes }}
          trigger={
            <Button variant="outline" size="sm" title="Tax number, billing address and other details">
              <Pencil /> Billing details
            </Button>
          }
        />}
      </div>

      {may.invoices && <StatStrip
        items={[
          { label: "Owes today", value: money(bal.owed) },
          { label: "Overdue", value: money(bal.overdue) },
          { label: "Invoiced in the period", value: money(invoicedIn) },
          { label: "Paid in the period", value: money(paidIn) },
          ...(advance > 0 ? [{ label: "Paid in advance", value: money(advance), hint: `${advances.length} receipt${advances.length === 1 ? "" : "s"} not used yet` }] : []),
        ]}
      />}

      <UrlTabs
        initial={tab}
        tabs={[
          ...(may.invoices
            ? [
                {
                  key: "invoices",
                  label: `Invoices (${invoices.length})`,
                  content: <InvoiceTable rows={invoices} showCustomer={false} empty="No invoices for this customer." />,
                },
              ]
            : []),
          ...(may.orders ? [{
            key: "orders",
            label: `Sales orders (${orders.length})`,
            content: (
              <ul className="divide-y rounded-lg border bg-card">
                {orders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/orders/${o.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted">
                      <span className="font-mono font-medium">{o.number}</span>
                      <OrderStatusBadge status={o.status} />
                      {o.invoice && <InvoiceStateBadge state={o.invoice.state} />}
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{o.dealTitle || "Instant quote"}</span>
                      {prices && <span className="tabular-nums">{money(o.total)}</span>}
                    </Link>
                  </li>
                ))}
                {!orders.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No sales orders yet.</li>}
              </ul>
            ),
          }] : []),
          ...(may.quotes ? [{
            key: "quotes",
            label: `Quotes (${quotes.length})`,
            content: (
              <ul className="divide-y rounded-lg border bg-card">
                {quotes.map((q) => (
                  <li key={q.id}>
                    <Link href={`/quotes/${q.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted">
                      <span className="font-mono font-medium">{q.number}</span>
                      <QuoteStatusBadge status={q.shownStatus} />
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{q.dealTitle || "Instant quote"}</span>
                      <span className="text-xs text-muted-foreground">valid until {dayLabel(q.validUntil)}</span>
                      <span className="tabular-nums">{money(q.total)}</span>
                    </Link>
                  </li>
                ))}
                {!quotes.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No quotes yet.</li>}
              </ul>
            ),
          }] : []),
          ...(may.receipts
            ? [
                ...(refunds.length ? [{ key: "refunds", label: `Refunds (${refunds.length})`, content: <RefundList rows={refunds} party="customer" /> }] : []),
                {
                  key: "payments",
                  label: `Payments (${payments.length})`,
                  content: (
                    <ul className="divide-y rounded-lg border bg-card">
                      {payments.map((p) => (
                        <li key={p.id}>
                          <Link href={`/print/receipt/${p.id}`} target="_blank" className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted ${p.voidedAt ? "text-muted-foreground line-through" : ""}`}>
                            <span className="font-mono font-medium">{p.number}</span>
                            <span className="text-xs text-muted-foreground">
                              {longDay(p.paidOn)} · {methodLabel(p.method)}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                              {p.documents.map((d) => d.number).join(", ")}
                              {p.advance > 0 ? `${p.documents.length ? " · " : ""}advance ${money(p.advance)}` : ""}
                            </span>
                            <span className="tabular-nums">{money(p.amount)}</span>
                          </Link>
                        </li>
                      ))}
                      {!payments.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No payments yet.</li>}
                    </ul>
                  ),
                },
              ]
            : []),
          ...(may.invoices ? [{
            key: "statement",
            label: "Statement",
            content: (
              <section className="grid gap-2 rounded-xl border bg-card p-3" aria-label="Statement of account">
                <form className="flex flex-wrap items-end gap-2" action={`/customers/${id}`}>
                  <input type="hidden" name="tab" value="statement" />
                  <h2 className="mr-auto text-sm font-semibold">Statement of account</h2>
                  <div className="grid gap-1">
                    <Label htmlFor="st-from" className="text-xs">
                      From
                    </Label>
                    <Input id="st-from" name="from" type="date" defaultValue={from} className="h-8 w-40" />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="st-to" className="text-xs">
                      To
                    </Label>
                    <Input id="st-to" name="to" type="date" defaultValue={to} max={today} className="h-8 w-40" />
                  </div>
                  <Button type="submit" variant="outline" size="sm">
                    Show
                  </Button>
                  <Button size="sm" nativeButton={false} render={<Link href={`/print/statement/${id}?from=${from}&to=${to}`} target="_blank" />}>
                    <Printer /> Print / PDF
                  </Button>
                </form>
                <div className="overflow-hidden rounded-lg border">
                  <StatementDocument brand={brand} s={{ customer: { name: s.company.name, emirate: s.company.emirate, trn: s.company.trn }, from, to, opening: s.opening, lines: s.lines, closing: s.closing }} />
                </div>
              </section>
            ),
          }] : []),
        ]}
      />
    </div>
  );
}
