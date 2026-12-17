import { inArray } from "drizzle-orm";
import { FilePlus2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HistoryButton } from "@/components/doc-change-ui";
import { Drafts } from "@/components/doc-editor/drafts";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, blankLine, lineOfWaiting, linesFrom, type DocState } from "@/components/doc-editor/state";
import { DataTable } from "@/components/data-table";
import { ListPager } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { CancelPoButton, PoStatusBadge } from "@/components/po-ui";
import { SalesDocument } from "@/components/sales-document";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { db, schema } from "@/db";
import type { Access } from "@/lib/auth/session";
import { revisionsOf, revisionViews } from "@/lib/doc-edit";
import { draftPoDoc } from "@/lib/draft-doc";
import { docDefaults, editorProps, idParam, type SearchParams } from "@/lib/editor-props";
import { termsLabel } from "@/lib/invoicing";
import { matching, pageOf, readList } from "@/lib/list-params";
import { canChangePo, getPo, poRows, poSale, type PoDetail } from "@/lib/purchase-orders";
import { longDay, money } from "@/lib/quotation";
import { quoteBrand } from "@/lib/quote-view";
import { param, type SalesBase } from "@/lib/sales-base";

/**
 * Purchase orders to suppliers, the same pages in Sales and Accounts (links stay in the app the person came from). The
 * accounts team converts an open one to a bill when the goods come.
 */

const VIEWS = [
  { key: "open", label: "Open" },
  { key: "received", label: "Received" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
] as const;

export async function PoList({ access, base, searchParams: sp }: { access: Access; base: SalesBase; searchParams: SearchParams }) {
  const path = `${base}/purchase-orders`;
  const view = VIEWS.find((x) => x.key === sp.view) ?? VIEWS[0];
  const list = readList(sp, ["date"], { sort: "date", dir: "desc" });
  const all = await poRows(access);
  const counts: Record<string, number> = { all: all.length };
  for (const r of all) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const found = matching(
    all.filter((r) => view.key === "all" || r.status === view.key),
    list.q,
    (r) => [r.number, r.supplier, r.orderNumber, r.customer, r.billNumber],
  );
  const open = all.filter((r) => r.status === "open").reduce((n, r) => n + r.total, 0);
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Purchase orders" meta={`${money(open)} on order`}>
        <ListSearch placeholder="Search number, supplier, order" />
        <Segmented items={VIEWS.map((x) => ({ href: x.key === "open" ? path : `${path}?view=${x.key}`, label: `${x.label} ${counts[x.key] ?? 0}`, title: x.label, active: view.key === x.key }))} />
        <Drafts access={access} type="po" base={base} />
        <Button size="sm" nativeButton={false} render={<Link href={`${path}/new`} />}>
          <FilePlus2 /> New purchase order
        </Button>
      </PageToolbar>
      <DataTable
        noun="purchase order"
        total={found.length}
        acrossPages={false}
        pager={<ListPager path={path} sp={sp} list={list} total={found.length} />}
        empty={counts.all ? "Nothing in this view." : "No purchase orders yet. Press New purchase order to ask a supplier for goods."}
        columns={[{ label: "Purchase order" }, { label: "Supplier" }, { label: "For", className: "hidden md:table-cell" }, { label: "Delivery", className: "hidden sm:table-cell" }, { label: "Total", className: "text-right" }, { label: "Status" }]}
        rows={pageOf(found, list).map((r) => ({
          id: r.id,
          href: `${path}/${r.id}`,
          cells: [
            <>
              <Link href={`${path}/${r.id}`} className={`font-mono text-sm font-medium hover:underline ${r.status === "cancelled" ? "line-through" : ""}`}>
                {r.number}
              </Link>
              <div className="text-xs text-muted-foreground">{longDay(r.poDate)}</div>
            </>,
            <div key="s" className="max-w-64">
              <span className="block truncate font-medium" title={r.supplier}>
                {r.supplier}
              </span>
              {r.author && <div className="truncate text-xs text-muted-foreground">By {r.author}</div>}
            </div>,
            <span key="f" className="text-xs">
              {r.orderId ? (
                <Link href={`${base}/orders/${r.orderId}`} className="hover:underline">
                  <span className="font-mono">{r.orderNumber}</span>
                  {r.customer ? ` · ${r.customer}` : ""}
                </Link>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
            </span>,
            <span key="d" className="text-xs whitespace-nowrap">
              {r.expectedOn ? longDay(r.expectedOn) : "-"}
            </span>,
            <span key="t" className="tabular-nums">
              {money(r.total)}
            </span>,
            <span key="b" className="flex flex-wrap items-center gap-1.5">
              <PoStatusBadge status={r.status} />
              {r.billNumber && access.finance && (
                <Link href={`/accounts/bills/${r.billId}`} className="font-mono text-xs hover:underline">
                  {r.billNumber}
                </Link>
              )}
            </span>,
          ],
        }))}
      />
    </div>
  );
}

/** A new purchase order. `?order=` buys for a sales order (its goods still to buy fill the lines), `?supplier=` picks who. */
export async function NewPoView({ access, base, searchParams: sp }: { access: Access; base: SalesBase; searchParams: SearchParams }) {
  const supplierId = idParam(sp.supplier);
  const orderId = idParam(sp.order);
  const sale = orderId ? `o${orderId}` : "";
  const initial = blankDoc("po", { ...(await docDefaults(access)), supplierId: supplierId ? String(supplierId) : "", termsDays: 30, category: "cogs", sale });
  const props = await editorProps(access, { base, initial, searchParams: sp });
  if (!props.draft) {
    const { suppliers, waiting } = props.purchase!;
    props.initial.termsDays = suppliers.find((s) => s.id === supplierId)?.termsDays ?? 30;
    const its = sale ? waiting.filter((w) => w.sale === sale && !w.linkOnly) : [];
    if (its.length) props.initial.lines = its.map((w, i) => blankLine(i + 1, { ...lineOfWaiting(w), price: w.estCost != null ? String(w.estCost) : "" }));
  }
  return <DocEditor {...props} />;
}

/** The editor's form of a saved purchase order. */
async function poState(po: PoDetail): Promise<DocState> {
  const ids = po.items.map((l) => l.itemId).filter((x): x is number => !!x);
  const items = ids.length ? await db.select({ id: schema.items.id, sku: schema.items.sku, oneOff: schema.items.oneOff, trackStock: schema.items.trackStock, trackSerials: schema.items.trackSerials, onHand: schema.items.onHand, unit: schema.items.unit }).from(schema.items).where(inArray(schema.items.id, ids)) : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  return blankDoc("po", {
    supplierId: String(po.supplierId),
    date: po.poDate,
    expectedOn: po.expectedOn ?? "",
    termsDays: po.termsDays,
    sale: poSale(po),
    deliveryAddress: po.deliveryAddress,
    supplierNote: po.supplierNote,
    notes: po.notes,
    lines: linesFrom(
      po.items.map((l) => {
        const it = l.itemId ? byId.get(l.itemId) : null;
        return { description: l.description, qty: l.qty, unitPrice: l.unitCost, taxCode: l.taxCode, itemId: l.itemId, itemSku: it && !it.oneOff ? it.sku : null, stock: it ? { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit } : null };
      }),
    ),
  });
}

/** The paper of a saved purchase order, for its page and the print page. */
export async function poPaper(po: PoDetail, state?: DocState) {
  const brand = await quoteBrand("invoice");
  const d = draftPoDoc(state ?? (await poState(po)), { bank: null, number: po.number, createdAt: po.createdAt.toISOString(), preparedBy: po.author ?? "", authors: [] }, { supplier: po.supplier, ourAddress: brand.address, stamp: po.status === "cancelled" ? "CANCELLED" : undefined });
  return { d, brand };
}

export async function PoView({ access, base, id, searchParams: sp }: { access: Access; base: SalesBase; id: number; searchParams: SearchParams }) {
  if (!Number.isInteger(id) || id < 1) notFound();
  const po = await getPo(access, id);
  if (!po) notFound();
  const initial = await poState(po);
  const [{ d, brand }, revisions] = await Promise.all([poPaper(po, initial), revisionsOf("purchase_order", po.id)]);
  const canEdit = canChangePo(access, po);
  const forSale = po.order ? { href: `${base}/orders/${po.order.id}`, label: `${po.order.number} · ${po.order.companyName}` } : po.invoice ? { href: access.finance ? `/accounts/invoices/${po.invoice.id}` : null, label: `${po.invoice.number} · ${po.invoice.companyName}` } : po.project ? { href: null, label: `${po.project.number} ${po.project.companyName}`.trim() } : null;

  const actions = (
    <>
      <HistoryButton revisions={revisionViews(revisions)} text="Each edit, newest first, with the reason given." />
      {po.bill && access.finance && (
        <Button variant="secondary" size="sm" nativeButton={false} render={<Link href={`/accounts/bills/${po.bill.id}`} />}>
          <ReceiptText /> {po.bill.number}
        </Button>
      )}
      {po.status === "open" && access.finance && (
        <Button size="sm" nativeButton={false} render={<Link href={`/accounts/bills/new?po=${po.id}`} />} title="The goods came: enter the supplier's bill from this order">
          <ReceiptText /> Convert to bill
        </Button>
      )}
      {canEdit && <CancelPoButton poId={po.id} number={po.number} />}
    </>
  );
  const notices = (
    <>
      {po.status === "cancelled" && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm">
          Cancelled{po.cancelledAt ? ` on ${longDay(po.cancelledAt.toISOString().slice(0, 10))}` : ""}: {po.cancelReason}
        </p>
      )}
      {po.status === "open" && !access.finance && <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">When the goods come, the accounts team converts this order to the supplier&apos;s bill.</p>}
    </>
  );
  const more = (
    <section className="grid grid-cols-1 gap-1.5 rounded-xl border bg-card p-3 text-xs">
      <h2 className="text-sm font-medium">Inside the company only</h2>
      <div className="flex justify-between gap-2">
        <span className="shrink-0 text-muted-foreground">Bought for</span>
        {forSale ? (
          forSale.href ? (
            <Link href={forSale.href} className="min-w-0 truncate hover:underline">
              {forSale.label}
            </Link>
          ) : (
            <span className="min-w-0 truncate">{forSale.label}</span>
          )
        ) : (
          <span>Stock, no particular sale</span>
        )}
      </div>
      <div className="flex justify-between gap-2">
        <span className="shrink-0 text-muted-foreground">Made by</span>
        <span className="min-w-0 truncate">{po.author ?? "-"}</span>
      </div>
      {po.notes && <p className="border-t pt-1.5 whitespace-pre-line">{po.notes}</p>}
    </section>
  );

  const props = await editorProps(access, {
    base,
    initial,
    searchParams: sp,
    edit: { id: po.id, number: po.number, customerLocked: false, note: null, request: null },
    own: { supplier: po.supplier ?? undefined, order: po.order ?? undefined, invoice: po.invoice ?? undefined, project: po.project ?? undefined },
    printed: { number: po.number, createdAt: po.createdAt, preparedBy: po.author ?? "" },
    view: {
      badge: <PoStatusBadge status={po.status} />,
      about: (
        <>
          {access.finance ? (
            <Link href={`/accounts/suppliers/${po.supplierId}`} className="hover:text-foreground hover:underline">
              {po.supplier?.name}
            </Link>
          ) : (
            po.supplier?.name
          )}
          {po.order ? ` · for ${po.order.number}` : ""}
        </>
      ),
      actions,
      notices,
      money: [
        ["Delivery expected", po.expectedOn ? longDay(po.expectedOn) : "Not set"],
        ["Pay within", termsLabel(po.termsDays)],
        ["Bill", po.bill ? `${po.bill.number}${po.bill.status === "void" ? " (void)" : ""}` : po.status === "cancelled" ? "-" : "Not yet"],
      ],
      more,
      totals: { subtotal: po.subtotal, vat: po.vatAmount, total: po.total },
      paper: <SalesDocument d={d} brand={brand} />,
      printHref: `/print/purchase-order/${po.id}`,
      canEdit,
      locked: canEdit ? undefined : po.status === "received" ? "Received: its bill is saved" : po.status === "cancelled" ? "Cancelled" : "Only whoever made it, or the accounts team, can change it",
      preview: param(sp.view) === "preview",
    },
  });
  // its lines bought for a sales order are those order lines again, so a save keeps the link
  const waits = new Map(props.purchase!.waiting.filter((w) => w.orderLineId).map((w) => [w.orderLineId!, w]));
  // a purchase order has no headings, so its lines and the editor's are in the same order
  props.initial = {
    ...props.initial,
    lines: props.initial.lines.map((l, i) => {
      const w = po.items[i]?.orderLineId ? waits.get(po.items[i].orderLineId!) : undefined;
      return w && !l.waits ? { ...l, waits: { ...w, qty: Number(l.qty) || 0 } } : l;
    }),
  };
  return <DocEditor {...props} />;
}
