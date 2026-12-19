import { ClipboardPen, FileText, Files, ListOrdered, Printer, Receipt, Truck } from "lucide-react";
import Link from "next/link";
import { AppLink } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import { FileTable, UploadDialog } from "@/components/files-ui";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { CancelOrderButton, EditOrderDialog, IssueInvoiceDialog, MarkDeliveredDialog } from "@/components/order-ui";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UrlTabs } from "@/components/url-tabs";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { can, seesCosts } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { listFiles } from "@/lib/files-data";
import { termsLabel } from "@/lib/invoicing";
import { qtyText } from "@/lib/item-units";
import { getOrder } from "@/lib/orders-data";
import { orderCosts } from "@/lib/purchases-data";
import { PurchaseOrderLines } from "@/components/purchase-order-bits";
import { purchaseOrdersOf } from "@/lib/purchase-orders-data";
import { getSetting } from "@/lib/settings";
import { lineTotal, longDay, profitOf } from "@/lib/quotation";
import { param } from "@/lib/list-params";
import { companyMoney, companyBook } from "@/lib/org";
import { addressText } from "@/lib/contacts/address";

/** One sales order: delivery, invoice and money in one place, with the customer's PO and other files. */
export async function generateMetadata({ params }: PageProps<"/orders/[id]">) {
  const o = await getOrder(Number((await params).id), viewerOf(await requirePage("orders.see"))).catch(() => null);
  return { title: o ? `Order ${o.number}` : "Order" };
}

export default async function OrderPage({ params, searchParams: asked }: PageProps<"/orders/[id]">) {
  const access = await requirePage("orders.see");
  const [{ money }, book] = await Promise.all([companyMoney(), companyBook()]);
  const id = Number((await params).id);
  const searchParams = await asked;
  const { user } = access;
  if (!Number.isInteger(id) || id < 1) notFound();
  const o = await getOrder(id, viewerOf(access));
  if (!o) notFound();
  const vat = o.vatPct > 0 || access.vat;
  const tab = param(searchParams.tab);
  const prices = can(access, "prices.see");
  const margin = can(access, "margin.see");
  const makeInvoice = can(access, "invoices.make");
  const deliver = can(access, "deliveries.make");
  const bills = can(access, "bills.see");
  const canFiles = can(access, "files.see");
  // the delivery note is optional: an order is ready to invoice as soon as it is confirmed
  const toInvoice = o.status === "open" || o.status === "delivered";
  const [files, nextNumber, ourTrn, costs, ordered] = await Promise.all([
    canFiles ? listFiles(viewerOf(access), { relatedType: "order", relatedId: o.id }) : Promise.resolve([]),
    makeInvoice && toInvoice ? nextInvoiceNumber() : Promise.resolve(""),
    getSetting("quote_trn"),
    // what it really cost, from the supplier bills bought for it
    bills ? orderCosts(o.id) : Promise.resolve(null),
    can(access, "purchaseOrders.see") ? purchaseOrdersOf({ orderId: o.id }) : Promise.resolve([]),
  ]);
  const active = o.invoices.find((i) => i.status !== "cancelled");
  const closed = o.status === "invoiced" || o.status === "cancelled";
  const pr = profitOf(o, book.decimals);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={`/orders`} />
        <h1 className="font-mono text-lg font-semibold tracking-tight">{o.number}</h1>
        <OrderStatusBadge status={o.status} />
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={o.deal?.title}>
          <AppLink can={can(access, "customers.see")} href={`/customers/${o.companyId}`} className="hover:text-foreground hover:underline">
            {o.company.name}
          </AppLink>
          {" · "}
          {!o.deal ? (
            // an order from an instant quote has no deal
            "Instant quote"
          ) : can(access, "leads.see") ? (
            <AppLink href={`/crm/deals/${o.deal.id}`} className="hover:text-foreground hover:underline" title="Open the deal">
              {o.deal.title}
            </AppLink>
          ) : (
            o.deal.title
          )}
        </span>
        {!closed && can(access, "orders.edit") && (
          // only what the window edits goes to the browser, never the costs on the order
          <EditOrderDialog order={{ id: o.id, customerRef: o.customerRef, customerRefDate: o.customerRefDate, termsDays: o.termsDays, deliveryAddress: o.deliveryAddress, notes: o.notes }} />
        )}
        {prices && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/order/${o.id}`} target="_blank" />} title="Proforma invoice for advance payment">
            <Printer /> Proforma
          </Button>
        )}
        {o.dnNumber && access.features.has("delivery") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/order/${o.id}?doc=delivery`} target="_blank" />} title="Delivery note for the customer to sign">
            <Truck /> Delivery note
          </Button>
        )}
        {active && can(access, "invoices.see") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/invoice/${active.id}`} target="_blank" />}>
            <Receipt /> Invoice
          </Button>
        )}
        {toInvoice && can(access, "purchaseOrders.make") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/purchase-orders/new?order=${o.id}`} />} title="Order these goods from a supplier">
            <ClipboardPen /> Order goods
          </Button>
        )}
        {deliver && !o.dnNumber && o.status !== "cancelled" && <MarkDeliveredDialog orderId={o.id} deliveryAddress={o.deliveryAddress} />}
        {toInvoice && makeInvoice && (
          <IssueInvoiceDialog
            orderId={o.id}
            orderNumber={o.number}
            termsDays={o.termsDays}
            deliveredOn={o.deliveredOn ?? ""}
            address={o.deliveryAddress || addressText(o.company)}
            total={o.total}
            customerTrn={o.company.taxNumber}
            nextNumber={nextNumber}
            ourTrn={ourTrn}
          />
        )}
        {toInvoice && can(access, "orders.cancel") && <CancelOrderButton orderId={o.id} number={o.number} bills={costs?.bills.length ?? 0} />}
      </div>

      {o.status === "cancelled" && (
        <p className="rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm">
          Cancelled{o.cancelledAt ? ` on ${longDay(o.cancelledAt.toISOString().slice(0, 10))}` : ""}: {o.cancelReason}
        </p>
      )}
      <StatStrip
        items={[
          ...(prices ? [vat ? { label: "Total with VAT", value: money(o.total), hint: `${money(o.subtotal)} + VAT ${o.vatPct}%` } : { label: "Total", value: money(o.total) }] : []),
          { label: "Customer PO", value: o.customerRef || "-", hint: `${termsLabel(o.termsDays)}${o.customerRefDate ? ` · PO dated ${longDay(o.customerRefDate)}` : ""}` },
          ...(access.features.has("delivery")
            ? [
                {
                  label: "Delivery",
                  value: o.dnNumber ?? "Not yet",
                  hint: o.deliveredOn ? `${longDay(o.deliveredOn)}${o.receivedBy ? ` · ${o.receivedBy}` : ""}` : "Optional: mark delivered when the goods go out",
                },
              ]
            : []),
          {
            label: "Invoice",
            value: active ? active.number : "Not yet",
            hint: active ? `${active.state.label}${prices && active.state.balance > 0 ? ` · owed ${money(active.state.balance)}` : ""}` : toInvoice ? "Ready to invoice" : "-",
          },
        ]}
      />

      <UrlTabs
        initial={tab}
        tabs={[
          {
            key: "lines",
            label: "Lines",
            icon: <ListOrdered />,
            content: (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="overflow-x-auto rounded-lg border bg-card">
                  <Table cards>
                    <TableHeader>
                      <TableRow className="text-xs">
                        <TableHead className="w-8">#</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        {prices && (
                          <>
                            <TableHead className="text-right">Unit price</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                          </>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {o.items.map((i, n) => (
                        <TableRow key={i.id}>
                          <TableCell className="py-1.5 text-muted-foreground">{n + 1}</TableCell>
                          <TableCell className="py-1.5 whitespace-normal">{i.description}</TableCell>
                          <TableCell className="py-1.5 text-right whitespace-nowrap tabular-nums">{qtyText(i)}</TableCell>
                          {prices && (
                            <>
                              <TableCell className="py-1.5 text-right tabular-nums">{money(i.unitPrice)}</TableCell>
                              <TableCell className="py-1.5 text-right tabular-nums">{money(lineTotal(i, book.decimals))}</TableCell>
                            </>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                    {prices && <TableFooter>
                      {vat && (
                        <TableRow>
                          <TableCell colSpan={4} className="py-1.5 text-right text-muted-foreground">
                            Subtotal · VAT {o.vatPct}%
                          </TableCell>
                          <TableCell className="py-1.5 text-right tabular-nums">
                            {money(o.subtotal)} · {money(o.vatAmount)}
                          </TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell colSpan={4} className="py-1.5 text-right font-semibold">
                          Total
                        </TableCell>
                        <TableCell className="py-1.5 text-right font-semibold tabular-nums">{money(o.total)}</TableCell>
                      </TableRow>
                    </TableFooter>}
                  </Table>
                </div>
                <aside className="grid content-start gap-2 rounded-lg border bg-card p-3 text-sm">
                  <h2 className="text-sm font-medium">Inside the company only</h2>
                  <dl className="grid gap-1">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">From quote</dt>
                      <dd>
                        <AppLink can={can(access, "quotes.see")} href={`/quotes/${o.quote.id}`} className="font-mono hover:underline">
                          {o.quote.number}
                        </AppLink>
                      </dd>
                    </div>
                    {margin && o.costTotal != null && (
                      <>
                        <div className="flex justify-between">
                          <dt className="text-muted-foreground">Quoted cost</dt>
                          <dd className="tabular-nums">{money(o.costTotal)}</dd>
                        </div>
                        <div className="flex justify-between font-medium">
                          <dt>{pr.partial ? "Expected profit (partial)" : "Expected profit"}</dt>
                          <dd className="tabular-nums">{money(pr.profit!)}</dd>
                        </div>
                        {pr.partial && <p className="mt-1 text-xs text-warning-fg">{pr.uncostedLines} line{pr.uncostedLines === 1 ? " has" : "s have"} no cost, so this profit covers only {money(pr.soldWithCost)} of the sale.</p>}
                      </>
                    )}
                    {costs && (
                      <div className="mt-1 grid gap-1 border-t pt-1.5">
                        <div className="flex items-center justify-between">
                          <dt className="text-muted-foreground">What it cost</dt>
                          {can(access, "bills.make") && (
                            <dd>
                              <Link href={`/bills/new?order=${o.id}`} className="text-xs font-medium hover:underline">
                                + Add bill
                              </Link>
                            </dd>
                          )}
                        </div>
                        {costs.bills.map((b) => (
                          <div key={b.id} className="flex justify-between gap-2 text-xs">
                            <Link href={`/bills/${b.id}`} className="truncate hover:underline">
                              <span className="font-mono">{b.number}</span> · {b.payee}
                            </Link>
                            <span className="whitespace-nowrap tabular-nums">{b.cost === 0 && b.subtotal > 0 ? "went into stock" : money(b.cost)}</span>
                          </div>
                        ))}
                        {costs.stock != null && (
                          <div className="flex justify-between gap-2 text-xs">
                            <span className="truncate">From stock, at average cost</span>
                            <span className="whitespace-nowrap tabular-nums">{money(costs.stock)}</span>
                          </div>
                        )}
                        {(costs.stock != null || costs.bills.length > 0) && (
                          <>
                            <div className="flex justify-between">
                              <dt className="text-muted-foreground">Real cost</dt>
                              <dd className="tabular-nums">{money(costs.cost)}</dd>
                            </div>
                            {margin && (
                              <div className="flex justify-between font-medium">
                                <dt>Real profit</dt>
                                <dd className={`tabular-nums ${o.subtotal - costs.cost < 0 ? "text-destructive" : ""}`}>{money(o.subtotal - costs.cost)}</dd>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <dt>Made by</dt>
                      <dd>{o.author?.name ?? "-"}</dd>
                    </div>
                  </dl>
                  {o.deliveryAddress && (
                    <div className="text-xs">
                      <div className="text-muted-foreground">Delivery address</div>
                      <div className="whitespace-pre-line">{o.deliveryAddress}</div>
                    </div>
                  )}
                  {o.notes && (
                    <div className="text-xs">
                      <div className="text-muted-foreground">Notes</div>
                      <div className="whitespace-pre-line">{o.notes}</div>
                    </div>
                  )}
                </aside>
              </div>
            ),
          },
          ...(ordered.length ? [{
            key: "purchase-orders",
            label: `Purchase orders (${ordered.length})`,
            icon: <ClipboardPen />,
            content: <PurchaseOrderLines rows={ordered} costs={seesCosts(access)} supplier />,
          }] : []),
          ...(can(access, "invoices.see") ? [{
            key: "invoices",
            label: `Invoice${o.invoices.length > 1 ? "s" : ""}`,
            icon: <FileText />,
            content: (
              <div className="overflow-hidden rounded-lg border bg-card">
                {o.invoices.length ? (
                  <ul className="divide-y">
                    {o.invoices.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                        <Link href={`/invoices/${i.id}`} className="font-mono text-sm font-medium hover:underline">
                          {i.number}
                        </Link>
                        <InvoiceStateBadge state={i.state} />
                        <span className="text-xs text-muted-foreground">
                          {longDay(i.issueDate)} · due {longDay(i.dueDate)}
                        </span>
                        <span className="ml-auto text-sm tabular-nums">
                          {money(i.total)}
                          {i.state.paid > 0 && <span className="text-muted-foreground"> · paid {money(i.state.paid)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">No invoice yet{makeInvoice && toInvoice ? ". Press Make invoice" : ""}.</p>
                )}
              </div>
            ),
          }] : []),
          ...(canFiles
            ? [
                {
                  key: "files",
                  label: `Files${files.length ? ` (${files.length})` : ""}`,
                  icon: <Files />,
                  content: (
                    <div className="overflow-hidden rounded-lg border bg-card">
                      <div className="flex items-center gap-2 border-b px-3 py-1.5">
                        <span className="text-xs text-muted-foreground">Customer PO, signed delivery note, anything for this order</span>
                        <div className="ml-auto">
                          <UploadDialog folder={o.status === "open" ? "lpo" : "delivery"} related={{ type: "order", id: o.id }} relatedLabel={o.number} />
                        </div>
                      </div>
                      <FileTable rows={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))} meId={user.id} isAdmin={access.admin} empty="No files yet. Upload the customer's PO with +." />
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
