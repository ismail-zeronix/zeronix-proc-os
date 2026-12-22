import { PeekLink } from "@/components/peek-link";
import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/app/money";
import { LinkTiles } from "@/components/app/page";
import { DataTable } from "@/components/data-table";
import { DraftsMenu } from "@/components/documents/drafts-menu";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { PoStateBadge } from "@/components/purchase-order-bits";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { can, seesCosts } from "@/lib/auth/session";
import { listDrafts } from "@/lib/drafts";
import { readList } from "@/lib/list-params";
import { companyCurrency, companyMoney } from "@/lib/org";
import { PO_SORT_KEYS, purchaseOrderPage } from "@/lib/purchase-orders-data";
import { longDay } from "@/lib/quotation";

export const metadata = { title: "Purchase orders" };

const PATH = "/purchase-orders";
const VIEWS = [
  { key: "open", label: "Still to come" },
  { key: "late", label: "Late" },
  { key: "done", label: "Received" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
] as const;

/** What is ordered from suppliers: what is still to come, what is late, what came. Amounts only for who sees costs. */
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/purchase-orders">) {
  const access = await requirePage("purchaseOrders.see");
  const costs = seesCosts(access);
  const make = can(access, "purchaseOrders.make");
  const sp = await searchParams;
  const view = VIEWS.find((x) => x.key === sp.view) ?? VIEWS[0];
  // what is to come reads best by its day
  const list = readList(sp, PO_SORT_KEYS.filter((k) => costs || (k !== "total" && k !== "coming")), view.key === "open" || view.key === "late" ? { sort: "expected", dir: "asc" } : { sort: "date", dir: "desc" });
  const [{ money }, currency, { rows, total, counts, coming }, drafts] = await Promise.all([companyMoney(), companyCurrency(), purchaseOrderPage(view.key, list), make ? listDrafts(access.user.id, "po") : []]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Purchase orders" meta={costs ? `${money(coming.open)} still to come${access.vat ? ", before VAT" : ""}` : `${counts.open} still to come`}>
        <ListSearch placeholder="Search number, supplier, order" />
        {make && <DraftsMenu kind="po" rows={drafts} />}
        {make && (
          <Button size="sm" nativeButton={false} render={<Link href="/purchase-orders/new" />}>
            <FilePlus2 /> New purchase order
          </Button>
        )}
      </PageToolbar>
      <LinkTiles
        label="Purchase orders by state"
        value={view.key}
        options={VIEWS.map((x) => ({
          key: x.key,
          label: x.label,
          href: x.key === "open" ? PATH : `${PATH}?view=${x.key}`,
          count: counts[x.key] ?? 0,
          alert: x.key === "late",
          amount: costs && x.key in coming ? <Money value={coming[x.key]} currency={currency} /> : undefined,
        }))}
      />
      <DataTable list="purchase-orders"
        noun="purchase order"
        total={total}
        acrossPages={false}
        selectable={can(access, "purchaseOrders.export") && costs}
        actions={<ExportActions list="purchase-orders" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={total} />}
        empty={counts.all ? "Nothing in this view." : `No purchase orders yet.${make ? " Press New purchase order to order goods from a supplier." : ""}`}
        columns={[
          { name: "Order", label: head("Order", "date") },
          { name: "Supplier", label: head("Supplier", "supplier") },
          { label: "For", className: "hidden md:table-cell" },
          { name: "Expected", label: head("Expected", "expected"), className: "hidden sm:table-cell" },
          ...(costs
            ? [
                { name: "Total", label: head("Total", "total", "right"), className: "text-right" },
                { name: "Still to come", label: head("Still to come", "coming", "right"), className: "hidden text-right sm:table-cell" },
              ]
            : []),
          { label: "Status" },
        ]}
        rows={rows.map((p) => ({
          id: p.id,
          href: `/purchase-orders/${p.id}`,
          cells: [
            <>
              <Link href={`/purchase-orders/${p.id}`} className={`font-mono text-sm font-medium hover:underline ${p.status === "cancelled" ? "line-through" : ""}`}>
                {p.number}
              </Link>
              <div className="text-xs text-muted-foreground">{longDay(p.orderDate)}</div>
            </>,
            <div key="s" className="max-w-64">
              {can(access, "suppliers.see") ? (
                <PeekLink kind="contact" id={p.supplierId} href={`/suppliers/${p.supplierId}`} title={p.supplierName} className="block truncate font-medium hover:underline">
                  {p.supplierName}
                </PeekLink>
              ) : (
                <span className="block truncate font-medium" title={p.supplierName}>
                  {p.supplierName}
                </span>
              )}
              <div className="truncate text-xs text-muted-foreground">{p.supplierRef ? `Their quotation ${p.supplierRef}` : ""}</div>
            </div>,
            <span key="f" className="text-xs">
              {p.orderId && can(access, "orders.see") ? (
                <Link href={`/orders/${p.orderId}`} className="font-mono hover:underline">
                  {p.orderNumber}
                </Link>
              ) : (
                <span className="text-muted-foreground">{p.orderNumber ?? "-"}</span>
              )}
            </span>,
            <span key="d" className="text-xs whitespace-nowrap">
              {p.expectedOn ? longDay(p.expectedOn) : "-"}
            </span>,
            ...(costs
              ? [
                  <span key="t" className="tabular-nums">
                    {money(p.total)}
                  </span>,
                  <span key="c" className="font-medium tabular-nums">
                    {p.coming > 0 ? money(p.coming) : "-"}
                  </span>,
                ]
              : []),
            <PoStateBadge key="b" order={p} />,
          ],
        }))}
      />
    </div>
  );
}
