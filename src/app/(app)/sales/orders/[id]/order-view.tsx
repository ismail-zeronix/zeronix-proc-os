import { eq, inArray } from "drizzle-orm";
import { Receipt, Truck } from "lucide-react";
import Link from "next/link";
import { AppLink } from "@/components/app-link";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, linesFrom } from "@/components/doc-editor/state";
import { HistoryButton } from "@/components/doc-change-ui";
import { SalesDocument } from "@/components/sales-document";
import { notFound } from "next/navigation";
import { FileTable, UploadDialog } from "@/components/files-ui";
import { InvoiceStateBadge, OrderStatusBadge } from "@/components/order-bits";
import { CancelOrderButton, IssueInvoiceDialog, MarkDeliveredDialog } from "@/components/order-ui";
import { Button } from "@/components/ui/button";
import { db, schema } from "@/db";
import { nextInvoiceNumber } from "@/lib/accounts-data";
import type { Access } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { listFiles } from "@/lib/files-data";
import { termsLabel } from "@/lib/invoicing";
import { getOrder } from "@/lib/orders-data";
import { orderCosts } from "@/lib/purchases-data";
import { posOfOrder } from "@/lib/purchase-orders";
import { PoStatusBadge } from "@/components/po-ui";
import { CostStateChip, SaleCostLines } from "@/components/sale-cost-ui";
import { saleCostOf } from "@/lib/sale-cost";
import { getSetting } from "@/lib/settings";
import { longDay, money } from "@/lib/quotation";
import { revisionsOf, revisionViews } from "@/lib/doc-edit";
import { proformaDoc } from "@/lib/doc-views";
import { editorProps } from "@/lib/editor-props";
import { invoiceDealOf } from "@/lib/invoice-deal";
import { quoteBrand } from "@/lib/quote-view";
import { salesPeople } from "@/lib/sales-data";
import { param, type SalesBase } from "@/lib/sales-base";

/**
 * One sales order on the document editor: to look at, with its delivery, invoice, costs and files. A confirmed order is
 * changed by an admin only, with Edit (lib/sales-docs.ts writeOrder checks the same).
 */
export async function OrderView({ access, base, id, searchParams }: { access: Access; base: SalesBase; id: number; searchParams: Record<string, string | string[] | undefined> }) {
  const { user, apps } = access;
  if (!Number.isInteger(id) || id < 1) notFound();
  const o = await getOrder(id, financeViewerOf(access));
  if (!o) notFound();
  const canAccounts = access.finance;
  const canFiles = apps.includes("files");
  // the delivery note is optional: an order is ready to invoice as soon as it is confirmed
  const toInvoice = o.status === "open" || o.status === "delivered";
  const [files, nextNumber, ourTrn, costs, pos] = await Promise.all([
    canFiles ? listFiles(financeViewerOf(access), { relatedType: "order", relatedId: o.id, finance: access.finance }) : Promise.resolve([]),
    canAccounts && toInvoice ? nextInvoiceNumber() : Promise.resolve(""),
    getSetting("quote_trn"),
    // what it really cost, from the supplier bills bought for it (the accounts team only)
    canAccounts ? orderCosts(o.id) : Promise.resolve(null),
    posOfOrder(access, o.id),
  ]);
  const active = o.invoices.find((i) => i.status !== "cancelled");
  // the real profit exists once the order is invoiced
  const saleCost = canAccounts && active ? await saleCostOf(active.id) : null;
  const itemIds = o.items.map((l) => l.itemId).filter((x): x is number => !!x);
  const [brand, doc, revisions, people, deal, [quote], skus] = await Promise.all([
    quoteBrand(),
    proformaDoc(o),
    revisionsOf("order", o.id),
    salesPeople(),
    invoiceDealOf(o.dealId),
    db.select({ ownerId: schema.quotes.ownerId, ownerName: schema.users.name }).from(schema.quotes).leftJoin(schema.users, eq(schema.users.id, schema.quotes.ownerId)).where(eq(schema.quotes.id, o.quoteId)),
    itemIds.length ? db.select({ id: schema.items.id, sku: schema.items.sku, oneOff: schema.items.oneOff }).from(schema.items).where(inArray(schema.items.id, itemIds)) : [],
  ]);
  const sku = new Map(skus.map((x) => [x.id, x.oneOff ? "One-off" : x.sku]));
  const owner = quote?.ownerId ?? o.createdBy ?? user.id;

  const initial = blankDoc("order", {
    company: { id: o.companyId, name: o.company.name, address: o.company.address, trn: o.company.trn, phone: o.company.phone },
    deal,
    contactId: o.contactId,
    ownerId: owner,
    termsDays: o.termsDays,
    vatPct: o.vatPct,
    customerRef: o.customerRef,
    deliveryAddress: o.deliveryAddress,
    notes: o.notes,
    lines: linesFrom(o.items.map((l) => ({ ...l, cost: l.estCost, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null }))),
  });
  const actions = (
    <>
      <HistoryButton revisions={revisionViews(revisions)} text="Each edit, newest first, with the reason given." />
      {o.dnNumber && (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/order/${o.id}?doc=delivery`} target="_blank" />} title="Delivery note for the customer to sign">
          <Truck /> Delivery note
        </Button>
      )}
      {active && (
        <Button variant="secondary" size="sm" nativeButton={false} render={canAccounts ? <Link href={`/accounts/invoices/${active.id}`} /> : <Link href={`/print/invoice/${active.id}`} target="_blank" />}>
          <Receipt /> {active.number}
        </Button>
      )}
      {!o.dnNumber && o.status !== "cancelled" && <MarkDeliveredDialog orderId={o.id} deliveryAddress={o.deliveryAddress} />}
      {toInvoice && canAccounts && (
        <IssueInvoiceDialog
          orderId={o.id}
          orderNumber={o.number}
          termsDays={o.termsDays}
          deliveredOn={o.deliveredOn ?? ""}
          address={o.deliveryAddress || o.company.address || (o.company.emirate ? `${o.company.emirate}, United Arab Emirates` : "")}
          total={o.total}
          customerTrn={o.company.trn}
          nextNumber={nextNumber}
          ourTrn={ourTrn}
        />
      )}
      {toInvoice && <CancelOrderButton orderId={o.id} number={o.number} bills={costs?.bills.length ?? 0} />}
    </>
  );
  const notices = (
    <>
      {o.status === "cancelled" && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm">
          Cancelled{o.cancelledAt ? ` on ${longDay(o.cancelledAt.toISOString().slice(0, 10))}` : ""}: {o.cancelReason}
        </p>
      )}
      {toInvoice && !canAccounts && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{o.status === "delivered" ? "Delivered. " : ""}The tax invoice is made in Accounts; ask whoever handles invoices.</p>
      )}
    </>
  );
  const more = (
    <>
      <section className="rounded-xl border bg-card p-3 text-sm">
        <h2 className="mb-1.5 text-sm font-medium">Inside the company only</h2>
        <dl className="grid gap-1">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">From quote</dt>
            <dd>
              <Link href={`${base}/quotes/${o.quote.id}`} className="font-mono hover:underline">
                {o.quote.number}
              </Link>
            </dd>
          </div>
          {(o.status !== "cancelled" || pos.length > 0) && (
            <div className="mt-1 grid gap-1 border-t pt-1.5">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Purchase orders</dt>
                {o.status !== "cancelled" && (
                  <dd>
                    <Link href={`${base}/purchase-orders/new?order=${o.id}`} className="text-xs font-medium hover:underline" title="Order the goods of this sale from a supplier">
                      + Buy for this order
                    </Link>
                  </dd>
                )}
              </div>
              {pos.map((x) => (
                <div key={x.id} className="flex items-center justify-between gap-2 text-xs">
                  <Link href={`${base}/purchase-orders/${x.id}`} className="truncate hover:underline">
                    <span className="font-mono">{x.number}</span> · {x.supplier}
                  </Link>
                  <PoStatusBadge status={x.status} />
                </div>
              ))}
            </div>
          )}
          {costs && (
            <div className="mt-1 grid gap-1 border-t pt-1.5">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Supplier bills</dt>
                <dd>
                  <Link href={`/accounts/bills/new?order=${o.id}`} className="text-xs font-medium hover:underline">
                    + Add bill
                  </Link>
                </dd>
              </div>
              {costs.bills.map((b) => (
                <div key={b.id} className="flex justify-between gap-2 text-xs">
                  <Link href={`/accounts/bills/${b.id}`} className="truncate hover:underline">
                    <span className="font-mono">{b.number}</span> · {b.payee}
                  </Link>
                  <span className="tabular-nums">{money(b.subtotal)}</span>
                </div>
              ))}
              {!saleCost && costs.bills.length > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Bought so far</dt>
                  <dd className="tabular-nums">{money(costs.cost)}</dd>
                </div>
              )}
            </div>
          )}
          {saleCost && (
            <div className="mt-1 grid gap-1 border-t pt-1.5">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Real profit</dt>
                <dd>
                  <CostStateChip state={saleCost.state} />
                </dd>
              </div>
              <SaleCostLines cost={saleCost} />
            </div>
          )}
          <div className="flex justify-between text-xs text-muted-foreground">
            <dt>Made by</dt>
            <dd>{o.author?.name ?? "-"}</dd>
          </div>
        </dl>
      </section>
      <div className="overflow-hidden rounded-xl border bg-card">
        {o.invoices.length ? (
          <ul className="divide-y">
            {o.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                {canAccounts ? (
                  <Link href={`/accounts/invoices/${i.id}`} className="font-mono text-sm font-medium hover:underline">
                    {i.number}
                  </Link>
                ) : (
                  <Link href={`/print/invoice/${i.id}`} target="_blank" className="font-mono text-sm font-medium hover:underline">
                    {i.number}
                  </Link>
                )}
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
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No invoice yet. It is made after delivery{canAccounts ? " with Make invoice" : " in Accounts"}.</p>
        )}
      </div>
      {canFiles && (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-3 py-1.5">
            <span className="text-xs text-muted-foreground">Customer PO, signed delivery note, anything for this order</span>
            <div className="ml-auto">
              <UploadDialog folder={o.status === "open" ? "lpo" : "delivery"} related={{ type: "order", id: o.id }} relatedLabel={o.number} />
            </div>
          </div>
          <FileTable rows={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))} meId={user.id} isAdmin={user.role === "admin"} empty="No files yet. Upload the customer's PO with +." />
        </div>
      )}
    </>
  );

  const props = await editorProps(access, {
    base,
    initial,
    searchParams,
    edit: { id, number: o.number, customerLocked: true, dealLocked: true, note: active ? `This order is already invoice ${active.number}. Only the order changes here: the invoice keeps its own lines.` : o.dnNumber ? `Delivery note ${o.dnNumber} was made from these lines: print it again after saving.` : null, request: null },
    printed: { number: o.number, createdAt: o.createdAt, preparedBy: o.author?.name ?? "" },
    people: people.some((x) => x.id === owner) ? people : [...people, { id: owner, name: quote?.ownerName ?? "Salesperson" }],
    view: {
      badge: <OrderStatusBadge status={o.status} />,
      about: (
        <>
          <Link href={`${base}/customers/${o.companyId}`} className="hover:text-foreground hover:underline">
            {o.company.name}
          </Link>
          {" · "}
          {!o.deal ? (
            // an order from an instant quote has no deal
            "Instant quote"
          ) : apps.includes("crm") ? (
            <AppLink href={`/crm/deals/${o.deal.id}`} className="hover:text-foreground hover:underline" title="Open the deal">
              {o.deal.title}
            </AppLink>
          ) : (
            o.deal.title
          )}
        </>
      ),
      actions,
      notices,
      money: [
        ["Delivered", o.dnNumber ? `${o.deliveredOn ? longDay(o.deliveredOn) : ""}${o.receivedBy ? ` · ${o.receivedBy}` : ""}` : "Not yet"],
        ["Invoice", active ? active.state.label : toInvoice ? "Ready to invoice" : "-"],
        ...(active && active.state.balance > 0 ? [["Still owed", money(active.state.balance)] as const] : []),
        ["Terms", termsLabel(o.termsDays)],
        ...(o.customerRefDate ? [["PO date", longDay(o.customerRefDate)] as const] : []),
      ],
      more,
      realProfit: !!saleCost,
      totals: { subtotal: o.subtotal, vat: o.vatAmount, total: o.total },
      paper: <SalesDocument d={doc} brand={brand} />,
      canEdit: o.status !== "cancelled",
      locked: o.status === "cancelled" ? "Cancelled" : undefined,
      preview: param(searchParams.view) === "preview",
    },
  });
  return <DocEditor {...props} />;
}
