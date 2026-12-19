import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { Globe, Landmark, Mail, MapPin, MessageCircle, Pencil, Phone, Printer, UserPlus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RefundList } from "@/components/allocation-ui";
import { BackButton } from "@/components/back-button";
import { ContactNoteForm, DeleteContactButton, DeletePersonButton, PersonDialog } from "@/components/contacts/contact-notes";
import { ContactButton } from "@/components/contacts/contact-window";
import { MergeContactButton } from "@/components/contacts/merge-contact";
import { ContactNewMenu } from "@/components/contacts/new-menu";
import { CustomerOwnersMenu } from "@/components/customer-owners";
import { InvoiceTable } from "@/components/invoice-table";
import { MentionText } from "@/components/mention-text";
import { StatementDocument } from "@/components/money-documents";
import { OpeningInvoiceDialog } from "@/components/opening-ui";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { QuoteStatusBadge } from "@/components/quote-bits";
import { TempBadge } from "@/components/sales-bits";
import { StatStrip } from "@/components/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UrlTabs, type UrlTab } from "@/components/url-tabs";
import { AvatarStack } from "@/components/user-avatar";
import { customerAdvances, listInvoices, listPayments, openInvoices, statement } from "@/lib/accounts-data";
import { can, canAny, seesCosts, type Access } from "@/lib/auth/session";
import { PurchaseOrderLines } from "@/components/purchase-order-bits";
import { purchaseOrdersOf } from "@/lib/purchase-orders-data";
import { viewerOf } from "@/lib/auth/visibility";
import { companyOwners } from "@/lib/company-owners";
import { addressLine } from "@/lib/contacts/address";
import { termsOf } from "@/lib/contacts/country";
import { contactPosition, getContact } from "@/lib/contacts/data";
import { contactSides, EDIT_CONTACT } from "@/lib/contacts/guard";
import { mergedInto } from "@/lib/contacts/merge";
import { partyOf } from "@/lib/contacts/party";
import { dayLabel, dubaiToday } from "@/lib/dates";
import { ago } from "@/lib/format";
import { methodLabel, termsLabel } from "@/lib/invoicing";
import { bankAccountOptions } from "@/lib/ledger/data";
import { param } from "@/lib/list-params";
import { exact } from "@/lib/money";
import { listOrders } from "@/lib/orders-data";
import { companyMoney, currentOrgId } from "@/lib/org";
import { categoryLabel } from "@/lib/purchases";
import { listBills, listSupplierPayments, openBills, supplierAdvances } from "@/lib/purchases-data";
import { longDay } from "@/lib/quotation";
import { inLang, quoteBrand } from "@/lib/quote-view";
import { listQuotes } from "@/lib/quotes-data";
import { listRefunds } from "@/lib/refunds-data";
import { stageLabel } from "@/lib/sales";
import { contactHistory, customerOwnerUsers, dealsOfContact, peopleOfCompany } from "@/lib/sales-data";

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const sum = <T,>(rows: readonly T[], of: (r: T) => number) => exact(rows.reduce((n, r) => n + of(r), 0));
const LIST = "divide-y rounded-lg border bg-card";
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted";
const ICON = "inline-flex size-7 items-center justify-center rounded-md border text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-3.5";
const Nothing = ({ children }: { children: React.ReactNode }) => <li className="px-3 py-6 text-center text-sm text-muted-foreground">{children}</li>;

/**
 * The one page of a contact, whatever it is to us. /customers/…, /suppliers/… and /contacts/… all draw it; the address
 * only decides which tab opens first and where Back goes. Every tab and button follows the person's role: whoever does
 * purchases sees the supplier side, whoever sells sees the customer side of the customers they look after.
 */
export async function ContactView({ access, id, from, sp }: { access: Access; id: number; from: "contacts" | "customers" | "suppliers"; sp: Record<string, string | string[] | undefined> }) {
  const sides = await contactSides(access, id);
  if (!sides.sales && !sides.purchases) {
    // an old link to a record that was merged into another one
    const now = Number.isInteger(id) && id > 0 ? await mergedInto(id) : null;
    if (now) redirect(`/${from}/${now}`);
  }
  if (from === "suppliers" ? !sides.purchases : from === "customers" ? !sides.sales : !sides.sales && !sides.purchases) notFound();
  const c = await getContact(id);
  if (!c) notFound();
  const { money, short } = await companyMoney();
  const v = viewerOf(access);
  const words = termsOf(c.country);
  // the customer side opens for a prospect too: a quote comes before the first order
  const may = {
    quotes: sides.sales && can(access, "quotes.see"),
    orders: sides.sales && can(access, "orders.see"),
    invoices: sides.sales && can(access, "invoices.see"),
    receipts: sides.sales && can(access, "receipts.see"),
    takeMoney: sides.sales && can(access, "receipts.make"),
    refundIn: sides.sales && can(access, "receipts.cancel"),
    deals: sides.sales && can(access, "leads.see"),
    purchaseOrders: sides.purchases && can(access, "purchaseOrders.see"),
    bills: sides.purchases && can(access, "bills.see"),
    payouts: sides.purchases && can(access, "payouts.see"),
    pay: sides.purchases && can(access, "payouts.make"),
    refundOut: sides.purchases && can(access, "payouts.cancel"),
    edit: sides.sales ? canAny(access, ...EDIT_CONTACT) : can(access, "suppliers.edit"),
  };
  const prices = can(access, "prices.see");
  const today = dubaiToday();
  const year = today.slice(0, 4);
  const to = isDay(sp.to) ? sp.to : today;
  const start = isDay(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 4)}-01-01`;

  const [position, people, history, deals, owners, users] = await Promise.all([
    contactPosition(id),
    peopleOfCompany(id),
    contactHistory(v, id, !sides.sales),
    may.deals ? dealsOfContact(v, id) : [],
    companyOwners(id),
    customerOwnerUsers(),
  ]);
  const [invoices, orders, allQuotes, receipts, advancesIn, openIn, refundsIn, st, brand] = await Promise.all([
    may.invoices ? listInvoices({ companyId: id, v }) : [],
    may.orders ? listOrders(v, { companyId: id }) : [],
    may.quotes ? listQuotes(v) : [],
    may.receipts ? listPayments({ companyId: id }) : [],
    may.receipts ? customerAdvances(id) : [],
    may.takeMoney ? openInvoices(id) : [],
    may.receipts ? listRefunds({ companyId: id }) : [],
    may.invoices ? statement(id, start, to) : null,
    quoteBrand(),
  ]);
  const [bills, payouts, advancesOut, openOut, refundsOut, accounts] = await Promise.all([
    may.bills ? listBills({ supplierId: id }) : [],
    may.payouts ? listSupplierPayments({ supplierId: id }) : [],
    may.payouts ? supplierAdvances(id) : [],
    may.pay ? openBills(id) : [],
    may.payouts ? listRefunds({ supplierId: id }) : [],
    may.refundIn || may.refundOut ? currentOrgId().then(bankAccountOptions) : [],
  ]);
  const quotes = allQuotes.filter((q) => q.companyId === id);
  const aheadIn = sum(advancesIn, (a) => a.left);
  const aheadOut = sum(advancesOut, (a) => a.left);
  const invoicedYear = sum(
    invoices.filter((i) => i.status !== "cancelled" && i.kind === "sale" && i.issueDate.startsWith(year)),
    (i) => i.total - i.creditedTotal,
  );
  const billedYear = sum(
    bills.filter((b) => b.status !== "void" && b.kind !== "opening" && b.billDate.startsWith(year)),
    (b) => b.total - b.creditedTotal,
  );
  const sells = may.invoices && (!!c.customer || invoices.length > 0);

  const stats = [
    ...(sells
      ? [
          { label: "They owe us", value: money(position.theyOwe), hint: position.theyOweLate > 0 ? `${money(position.theyOweLate)} late` : c.customer?.creditLimit != null ? `limit ${money(c.customer.creditLimit)}` : undefined },
          { label: `Invoiced in ${year}`, value: money(invoicedYear) },
          ...(aheadIn > 0 ? [{ label: "They paid ahead", value: money(aheadIn), hint: "not used on an invoice yet" }] : []),
        ]
      : []),
    ...(may.bills
      ? [
          { label: "We owe them", value: money(position.weOwe), hint: position.weOweLate > 0 ? `${money(position.weOweLate)} late` : undefined },
          { label: `Billed to us in ${year}`, value: money(billedYear) },
          ...(aheadOut > 0 ? [{ label: "We paid ahead", value: money(aheadOut), hint: "not used on a bill yet" }] : []),
        ]
      : []),
    // shown only: the books keep what they owe and what we owe apart until somebody sets one off against the other
    ...(sells && may.bills && position.theyOwe > 0 && position.weOwe > 0
      ? [{ label: position.theyOwe >= position.weOwe ? "Net, they owe us" : "Net, we owe them", value: money(exact(Math.abs(position.theyOwe - position.weOwe))), hint: "not set off in the books" }]
      : []),
  ];

  const both = refundsIn.length > 0 && refundsOut.length > 0;
  const salesTabs: UrlTab[] = [];
  if (may.invoices) salesTabs.push({ key: "invoices", label: `Invoices (${invoices.length})`, content: <InvoiceTable rows={invoices} showCustomer={false} empty="No invoices yet." /> });
  if (may.orders)
    salesTabs.push({
      key: "orders",
      label: `Orders (${orders.length})`,
      content: (
        <ul className={LIST}>
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/orders/${o.id}`} className={ROW}>
                <span className="font-mono font-medium">{o.number}</span>
                <OrderStatusBadge status={o.status} />
                {o.invoice && <InvoiceStateBadge state={o.invoice.state} />}
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{o.dealTitle || ""}</span>
                {prices && <span className="tabular-nums">{money(o.total)}</span>}
              </Link>
            </li>
          ))}
          {!orders.length && <Nothing>No orders yet.</Nothing>}
        </ul>
      ),
    });
  if (may.quotes)
    salesTabs.push({
      key: "quotes",
      label: `Quotes (${quotes.length})`,
      content: (
        <ul className={LIST}>
          {quotes.map((q) => (
            <li key={q.id}>
              <Link href={`/quotes/${q.id}`} className={ROW}>
                <span className="font-mono font-medium">{q.number}</span>
                <QuoteStatusBadge status={q.shownStatus} />
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{q.dealTitle || ""}</span>
                <span className="text-xs text-muted-foreground">valid until {dayLabel(q.validUntil)}</span>
                <span className="tabular-nums">{money(q.total)}</span>
              </Link>
            </li>
          ))}
          {!quotes.length && <Nothing>No quotes yet.</Nothing>}
        </ul>
      ),
    });
  if (may.receipts) {
    salesTabs.push({
      key: "payments",
      label: `Payments received (${receipts.length})`,
      content: (
        <ul className={LIST}>
          {receipts.map((p) => (
            <li key={p.id}>
              <Link href={`/print/receipt/${p.id}`} target="_blank" className={`${ROW} ${p.voidedAt ? "text-muted-foreground line-through" : ""}`}>
                <span className="font-mono font-medium">{p.number}</span>
                <span className="text-xs text-muted-foreground">
                  {longDay(p.paidOn)} · {methodLabel(p.method)}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {p.documents.map((d) => d.number).join(", ")}
                  {p.advance > 0 ? `${p.documents.length ? " · " : ""}paid ahead ${money(p.advance)}` : ""}
                </span>
                <span className="tabular-nums">{money(p.amount)}</span>
              </Link>
            </li>
          ))}
          {!receipts.length && <Nothing>No payments yet.</Nothing>}
        </ul>
      ),
    });
    if (refundsIn.length) salesTabs.push({ key: "refunds", label: `${both ? "Refunds to them" : "Refunds"} (${refundsIn.length})`, content: <RefundList rows={refundsIn} party="customer" /> });
  }
  if (st && sells)
    salesTabs.push({
      key: "statement",
      label: "Statement",
      content: (
        <section className="grid gap-2 rounded-xl border bg-card p-3" aria-label="Statement of account">
          <form className="flex flex-wrap items-end gap-2" action={`/${from}/${id}`}>
            <input type="hidden" name="tab" value="statement" />
            <h2 className="mr-auto text-sm font-semibold">Statement of account</h2>
            <div className="grid gap-1">
              <Label htmlFor="st-from" className="text-xs">
                From
              </Label>
              <Input id="st-from" name="from" type="date" defaultValue={start} className="h-8 w-40" />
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
            {maySend(access, "statement") && <SendPaper paper={{ kind: "statement", id, from: start, to }} />}
            <Button size="sm" nativeButton={false} render={<Link href={`/print/statement/${id}?from=${start}&to=${to}`} target="_blank" />}>
              <Printer /> Print / PDF
            </Button>
          </form>
          <div className="overflow-hidden rounded-lg border">
            <StatementDocument brand={inLang(brand, st.company.paperLang)} s={{ customer: partyOf(st.company), from: start, to, opening: st.opening, lines: st.lines, closing: st.closing }} />
          </div>
        </section>
      ),
    });

  const purchaseTabs: UrlTab[] = [];
  if (may.purchaseOrders) {
    const list = await purchaseOrdersOf({ supplierId: id });
    purchaseTabs.push({ key: "purchase-orders", label: `Purchase orders (${list.length})`, content: <PurchaseOrderLines rows={list} costs={seesCosts(access)} /> });
  }
  if (may.bills)
    purchaseTabs.push({
      key: "bills",
      label: `Bills (${bills.length})`,
      content: (
        <ul className={LIST}>
          {bills.map((b) => (
            <li key={b.id} className={b.status === "void" ? "opacity-60" : ""}>
              <Link href={`/bills/${b.id}`} className={ROW}>
                <span className="font-mono font-medium">{b.number}</span>
                <InvoiceStateBadge state={b.state} />
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {longDay(b.billDate)}
                  {b.supplierRef ? ` · their no. ${b.supplierRef}` : ""}
                  {b.orderNumber ? ` · for ${b.orderNumber}` : ` · ${categoryLabel(b.category)}`}
                </span>
                <span className="tabular-nums">{money(b.total)}</span>
              </Link>
            </li>
          ))}
          {!bills.length && <Nothing>No bills yet.</Nothing>}
        </ul>
      ),
    });
  if (may.payouts) {
    purchaseTabs.push({
      key: "payouts",
      label: `Payments made (${payouts.length})`,
      content: (
        <ul className={LIST}>
          {payouts.map((p) => (
            <li key={p.id}>
              <Link href={`/print/payment-voucher/${p.id}`} target="_blank" className={`${ROW} ${p.voidedAt ? "text-muted-foreground line-through" : ""}`}>
                <span className="font-mono font-medium">{p.number}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {longDay(p.paidOn)} · {methodLabel(p.method)}
                  {p.reference ? ` · ${p.reference}` : ""} · {p.documents.length ? `for ${p.documents.map((d) => d.number).join(", ")}` : "paid ahead"}
                </span>
                <span className="tabular-nums">{money(p.amount)}</span>
              </Link>
            </li>
          ))}
          {!payouts.length && <Nothing>Nothing paid yet.</Nothing>}
        </ul>
      ),
    });
    if (refundsOut.length) purchaseTabs.push({ key: "refunds-from", label: `${both ? "Refunds from them" : "Refunds"} (${refundsOut.length})`, content: <RefundList rows={refundsOut} party="supplier" /> });
  }

  const dealTabs: UrlTab[] = may.deals
    ? [
        {
          key: "deals",
          label: `Deals (${deals.length})`,
          content: (
            <ul className={LIST}>
              {deals.map((d) => (
                <li key={d.id}>
                  <Link href={`/crm/deals/${d.id}`} className={ROW}>
                    <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                    <span className="text-xs text-muted-foreground">{stageLabel(d.stage)}</span>
                    <TempBadge checks={d.checks} />
                    <span className="tabular-nums">{short(d.valueAed)}</span>
                    <AvatarStack users={d.assignees} size={20} />
                  </Link>
                </li>
              ))}
              {!deals.length && <Nothing>No deals yet.</Nothing>}
            </ul>
          ),
        },
      ]
    : [];

  const aboutTabs: UrlTab[] = [
    {
      key: "people",
      label: `People (${people.length})`,
      content: (
        <div className="grid gap-2">
          <ul className={LIST}>
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-sm">
                <span className="min-w-40 flex-1">
                  <span className="font-medium">{p.name}</span>
                  {p.isDecisionMaker && <span className="ml-2 text-xs text-muted-foreground">decision maker</span>}
                  <span className="block truncate text-xs text-muted-foreground">{[p.jobTitle, p.email, p.phone].filter(Boolean).join(" · ")}</span>
                </span>
                {p.phone && (
                  <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={ICON} title={p.phone} aria-label={`Call ${p.name}`}>
                    <Phone />
                  </a>
                )}
                {(p.whatsapp || p.phone) && (
                  <a href={`https://wa.me/${(p.whatsapp || p.phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className={ICON} title="Open WhatsApp" aria-label={`WhatsApp ${p.name}`}>
                    <MessageCircle />
                  </a>
                )}
                {p.email && (
                  <a href={`mailto:${p.email}`} className={ICON} title={`Write to ${p.email}`} aria-label={`Email ${p.name}`}>
                    <Mail />
                  </a>
                )}
                {may.edit && (
                  <>
                    <PersonDialog
                      contactId={id}
                      person={p}
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`} title="Edit">
                          <Pencil />
                        </Button>
                      }
                    />
                    <DeletePersonButton id={p.id} name={p.name} />
                  </>
                )}
              </li>
            ))}
            {!people.length && <Nothing>Nobody saved here yet.</Nothing>}
          </ul>
          {may.edit && (
            <PersonDialog
              contactId={id}
              trigger={
                <Button variant="outline" size="sm" className="w-fit">
                  <UserPlus /> Add person
                </Button>
              }
            />
          )}
        </div>
      ),
    },
    {
      key: "notes",
      label: "Notes and history",
      content: (
        <section className="grid gap-3 rounded-lg border bg-card p-3">
          {c.notes && <p className="text-sm whitespace-pre-line">{c.notes}</p>}
          {may.edit && <ContactNoteForm contactId={id} />}
          <ol className="grid gap-2.5 border-t pt-3">
            {history.map((a) => (
              <li key={a.id} className="text-sm">
                <div className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground capitalize">{a.type}</span>
                  {a.userName && ` · ${a.userName}`} · {ago(a.at)}
                  {a.dealId && a.dealTitle && (
                    <>
                      {" · "}
                      <Link href={`/crm/deals/${a.dealId}`} className="hover:underline">
                        {a.dealTitle}
                      </Link>
                    </>
                  )}
                </div>
                <div className="whitespace-pre-line">
                  <MentionText body={a.body} me={access.user.id} />
                </div>
              </li>
            ))}
            {!history.length && <li className="text-sm text-muted-foreground">Nothing yet.</li>}
          </ol>
        </section>
      ),
    },
  ];

  // what this address is about comes first, and it opens on the first tab with something in it
  const prospect = !c.customer && !c.supplier;
  // a pure supplier has no empty Invoices, Orders and Deals tabs to look through, until something is made for them
  const customerSide = !!c.customer || prospect || from === "customers" || invoices.length + orders.length + quotes.length + receipts.length + deals.length > 0;
  if (!customerSide) salesTabs.length = dealTabs.length = 0;
  const tabs = from === "suppliers" ? [...purchaseTabs, ...salesTabs, ...dealTabs, ...aboutTabs] : prospect ? [...dealTabs, ...aboutTabs, ...salesTabs] : [...salesTabs, ...purchaseTabs, ...dealTabs, ...aboutTabs];
  const filled = prospect || from === "suppliers" ? undefined : invoices.length ? "invoices" : orders.length ? "orders" : quotes.length ? "quotes" : bills.length ? "bills" : undefined;
  const meta = "inline-flex min-w-0 items-center gap-1 [&_svg]:size-3.5 [&_svg]:shrink-0";
  const where = addressLine(c);
  const bank = sides.purchases && c.supplier ? [c.supplier.bankName, c.supplier.iban].filter(Boolean).join(" ") : "";

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <BackButton fallback={`/${from}`} />
        <div className="grid min-w-48 flex-1 leading-tight">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-semibold" title={c.name}>
              {c.name}
            </h1>
            {c.customer && <Badge variant="secondary">Customer</Badge>}
            {c.supplier && <Badge variant="secondary">Supplier</Badge>}
            {prospect && <Badge variant="secondary">Prospect</Badge>}
          </div>
          <span className="truncate text-xs text-muted-foreground">
            {[
              c.nameAr,
              c.taxNumber ? `${words.taxId} ${c.taxNumber}` : "No tax number saved",
              c.registrationNo && `${words.registration} ${c.registrationNo}`,
              c.customer?.termsDays != null && `they pay: ${termsLabel(c.customer.termsDays)}`,
              sides.purchases && c.supplier?.termsDays != null && `we pay: ${termsLabel(c.supplier.termsDays)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {sides.sales && customerSide && <CustomerOwnersMenu companyId={id} owners={owners} users={users} canEdit={access.seesAll && can(access, "customers.edit")} />}
        {sides.sales && customerSide && can(access, "books.edit") && <OpeningInvoiceDialog company={{ id, name: c.name }} />}
        {may.takeMoney && advancesIn.length > 0 && openIn.length > 0 && <ApplyAdvanceDialog party="customer" advances={advancesIn} documents={openIn} />}
        {may.refundIn && advancesIn.length > 0 && <RefundAdvanceDialog party="customer" advances={advancesIn} accounts={accounts} />}
        {may.pay && advancesOut.length > 0 && openOut.length > 0 && <ApplyAdvanceDialog party="supplier" advances={advancesOut} documents={openOut} />}
        {may.refundOut && advancesOut.length > 0 && <RefundAdvanceDialog party="supplier" advances={advancesOut} accounts={accounts} />}
        {may.edit && (
          <ContactButton id={id} variant="outline">
            <Pencil /> Edit details
          </ContactButton>
        )}
        <ContactNewMenu id={id} sales={sides.sales} purchases={sides.purchases} />
        {may.edit && access.seesAll && can(access, "customers.cancel") && <MergeContactButton id={id} name={c.name} role={c.supplier && !c.customer ? "supplier" : "customer"} />}
        {sides.sales && can(access, "customers.cancel") && <DeleteContactButton id={id} name={c.name} deals={deals.length} back={`/${from}`} />}
      </div>

      {(where || c.industry || c.phone || c.email || c.website || bank) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
          {(where || c.industry) && (
            <span className={meta}>
              <MapPin /> <span className="truncate">{[where, c.industry].filter(Boolean).join(" · ")}</span>
            </span>
          )}
          {c.phone && (
            <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className={`${meta} hover:text-foreground`}>
              <Phone /> <bdi dir="ltr">{c.phone}</bdi>
            </a>
          )}
          {c.email && (
            <a href={`mailto:${c.email}`} className={`${meta} hover:text-foreground`}>
              <Mail /> {c.email}
            </a>
          )}
          {c.website && (
            <span className={meta}>
              <Globe /> {c.website}
            </span>
          )}
          {bank && (
            <span className={meta}>
              <Landmark /> {bank}
            </span>
          )}
        </div>
      )}

      {stats.length > 0 && <StatStrip items={stats} />}
      <UrlTabs initial={param(sp.tab) ?? filled} tabs={tabs} />
    </div>
  );
}
