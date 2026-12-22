import { PeekLink } from "@/components/peek-link";
import { eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { IssueInvoiceDialog } from "@/components/order-ui";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { UserAvatar } from "@/components/user-avatar";
import { db, schema } from "@/db";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { dayLabel, dubaiToday } from "@/lib/dates";
import { termsLabel } from "@/lib/invoicing";
import { pageOf, readList, sortRows, param } from "@/lib/list-params";
import { listOrders } from "@/lib/orders-data";

import { getSetting } from "@/lib/settings";
import { companyMoney } from "@/lib/org";
import { addressText } from "@/lib/contacts/address";

export const metadata = { title: "Orders" };

const VIEWS = [
  // the delivery note is optional, so every confirmed order is waiting for its invoice, delivered or not
  { key: "delivered", label: "To invoice", match: (s: string) => s === "open" || s === "delivered" },
  { key: "invoiced", label: "Invoiced", match: (s: string) => s === "invoiced" },
  { key: "all", label: "All", match: () => true },
] as const;

/**
 * Sales orders made from accepted quotes: what to invoice and what customers still owe. On "To invoice" the invoice is
 * issued straight from the list (oldest first: by delivery date, or order date when not delivered).
 */
export default async function OrdersPage({ searchParams: asked }: PageProps<"/orders">) {
  const access = await requirePage("orders.see");
  const { money } = await companyMoney();
  const searchParams = await asked;
  const prices = can(access, "prices.see");
  const customers = can(access, "customers.see");
  const invoices = can(access, "invoices.see");
  // ?view=open is the old "To deliver" view: it is part of "To invoice" now
  const v = param(searchParams.view) === "open" ? "delivered" : param(searchParams.view);
  const view = VIEWS.find((x) => x.key === v) ?? VIEWS[2];
  const all = await listOrders(viewerOf(access));
  const toInvoice = view.key === "delivered";
  const path = `/orders`;
  const list = readList(searchParams, ["date", "customer", "total", "delivered"], toInvoice ? { sort: "delivered", dir: "asc" } : { sort: "date", dir: "desc" });
  const rows = all.filter((o) => view.match(o.status));
  const shown = pageOf(sortRows(rows, { date: (o) => o.createdAt.toISOString(), customer: (o) => o.companyName, total: (o) => o.total, delivered: (o) => o.deliveredOn ?? o.createdAt.toISOString().slice(0, 10) }, list), list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={path} sp={searchParams} list={list} align={align} />;
  const today = dubaiToday();
  const count = (k: string) => all.filter((o) => VIEWS.find((x) => x.key === k)!.match(o.status)).length;
  const invoicing = toInvoice && can(access, "invoices.make") && rows.length > 0;
  const [nextNumber, ourTrn, details] = invoicing
    ? await Promise.all([
        nextInvoiceNumber(),
        getSetting("quote_trn"),
        db
          .select({ id: schema.salesOrders.id, deliveryAddress: schema.salesOrders.deliveryAddress, street: schema.contacts.street, area: schema.contacts.area, city: schema.contacts.city, region: schema.contacts.region, postcode: schema.contacts.postcode, country: schema.contacts.country, trn: schema.contacts.taxNumber })
          .from(schema.salesOrders)
          .innerJoin(schema.contacts, eq(schema.contacts.id, schema.salesOrders.companyId))
          .where(inArray(schema.salesOrders.id, shown.length ? shown.map((r) => r.id) : [0])),
      ])
    : ["", "", []];

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Sales orders" meta={`${rows.length} shown${invoicing ? ` · next invoice ${nextNumber}` : " · make a sales order from an accepted quote"}`}>
        <Segmented
          items={VIEWS.map((x) => ({
            href: x.key === "all" ? `/orders` : `/orders?view=${x.key}`,
            label: `${x.label}${x.key === "all" ? "" : ` ${count(x.key)}`}`,
            title: x.label,
            active: view.key === x.key,
          }))}
        />
      </PageToolbar>
      <DataTable list="orders"
        noun="sales order"
        total={rows.length}
        acrossPages={false}
        selectable={can(access, "orders.export")}
        actions={<ExportActions list="orders" />}
        pager={<ListPager path={path} sp={searchParams} list={list} total={rows.length} />}
        empty={!all.length ? "No sales orders yet. Open an accepted quote and press Convert to sales order." : toInvoice ? "Nothing to invoice. Confirmed sales orders show here until their invoice is issued." : "Nothing in this view."}
        columns={[
          { name: "Sales order", label: head("Sales order", "date") },
          { name: "Customer", label: head("Customer", "customer") },
          { label: "PO", className: "hidden md:table-cell" },
          ...(prices ? [{ name: "Total", label: head("Total", "total", "right"), className: "text-right" }] : []),
          { label: "Status" },
          { label: toInvoice ? head("Delivered", "delivered") : "Invoice", className: "hidden sm:table-cell" },
          { label: "Owner", className: "hidden lg:table-cell" },
          ...(invoicing ? [{ label: <span className="sr-only">Invoice</span>, className: "text-right" }] : []),
        ]}
        rows={shown.map((o) => {
          const d = details.find((x) => x.id === o.id);
          return {
            id: o.id,
            cells: [
              <>
                <Link href={`/orders/${o.id}`} className="font-mono text-sm font-medium hover:underline">
                  {o.number}
                </Link>
                <div className="text-xs text-muted-foreground">{toInvoice && o.dnNumber ? o.dnNumber : dayLabel(o.createdAt.toISOString().slice(0, 10), today)}</div>
              </>,
              <div key="c" className="max-w-64">
                <PeekLink kind="contact" id={o.companyId} can={customers} href={`/customers/${o.companyId}`} className="block truncate font-medium hover:underline">
                  {o.companyName}
                </PeekLink>
                <div className="truncate text-xs text-muted-foreground" title={o.dealTitle || undefined}>
                  {o.dealTitle || "Instant quote"}
                </div>
              </div>,
              <span key="p" className="text-xs">
                {o.customerRef || "-"}
                <div className="text-muted-foreground">{termsLabel(o.termsDays)}</div>
              </span>,
              ...(prices
                ? [
                    <span key="t" className="tabular-nums">
                      {money(o.total)}
                    </span>,
                  ]
                : []),
              <OrderStatusBadge key="s" status={o.status} />,
              toInvoice ? (
                <span key="v" className="text-xs">
                  {o.deliveredOn ? dayLabel(o.deliveredOn, today) : "-"}
                </span>
              ) : o.invoice ? (
                <div key="v" className="grid justify-items-start gap-0.5">
                  {invoices ? (
                    <PeekLink kind="invoice" id={o.invoice.id} href={`/invoices/${o.invoice.id}`} className="font-mono text-xs hover:underline">
                      {o.invoice.number}
                    </PeekLink>
                  ) : (
                    <span className="font-mono text-xs">{o.invoice.number}</span>
                  )}
                  <InvoiceStateBadge state={o.invoice.state} />
                </div>
              ) : (
                <span key="v" className="text-xs text-muted-foreground">
                  -
                </span>
              ),
              o.ownerName ? <UserAvatar key="u" name={o.ownerName} size={24} /> : "-",
              ...(invoicing
                ? [
                    <IssueInvoiceDialog
                      key="i"
                      orderId={o.id}
                      orderNumber={o.number}
                      termsDays={o.termsDays}
                      deliveredOn={o.deliveredOn ?? ""}
                      address={d?.deliveryAddress || (d ? addressText(d) : "")}
                      total={o.total}
                      customerTrn={d?.trn ?? ""}
                      nextNumber={nextNumber}
                      ourTrn={ourTrn}
                    />,
                  ]
                : []),
            ],
          };
        })}
      />
    </div>
  );
}
