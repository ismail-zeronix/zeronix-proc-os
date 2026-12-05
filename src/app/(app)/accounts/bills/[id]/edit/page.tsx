import { and, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { BillForm } from "@/components/purchases-ui";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { docTax } from "@/lib/tax/doc-tax";
import { lineCost } from "@/lib/purchases";
import { directInvoiceOptions, getBill, orderOptions, projectOptions, supplierOptions } from "@/lib/purchases-data";
import { param } from "@/lib/sales-base";

export async function generateMetadata({ params }: PageProps<"/accounts/bills/[id]/edit">) {
  await requireFinance();
  const b = await getBill(Number((await params).id)).catch(() => null);
  return { title: `Edit ${b?.number ?? "bill"} · Zeronix Accounts` };
}

/** An admin corrects a saved supplier bill (updateBill). `?request=` carries out a change request. Expenses are edited in their dialog. */
export default async function EditBillPage({ params, searchParams }: PageProps<"/accounts/bills/[id]/edit">) {
  const access = await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const sp = await searchParams;
  const requestId = Number(param(sp.request)) || 0;
  if (access.user.role !== "admin") redirect(`/accounts/bills/${id}`);
  const b = await getBill(id);
  if (!b) notFound();
  if (b.kind !== "bill" || b.status === "void") redirect(`/accounts/bills/${id}${requestId ? `?request=${requestId}` : ""}`);
  const c = schema.changeRequests;
  const itemIds = b.items.map((l) => l.itemId).filter((x): x is number => !!x);
  const [suppliers, orders, invoices, projects, [request], items, stockStart] = await Promise.all([
    supplierOptions(),
    orderOptions(),
    directInvoiceOptions(),
    projectOptions(),
    requestId
      ? db.select({ id: c.id, note: c.note, byName: schema.users.name }).from(c).leftJoin(schema.users, eq(schema.users.id, c.requestedBy)).where(and(eq(c.id, requestId), eq(c.docType, "bill"), eq(c.docId, id), eq(c.status, "pending")))
      : Promise.resolve([]),
    itemIds.length ? db.select({ id: schema.items.id, sku: schema.items.sku, trackSerials: schema.items.trackSerials, trackStock: schema.items.trackStock, onHand: schema.items.onHand, unit: schema.items.unit, avgCost: schema.items.avgCost, reorderLevel: schema.items.reorderLevel }).from(schema.items).where(inArray(schema.items.id, itemIds)) : Promise.resolve([]),
    access.trader ? currentOrgId().then(stockStartOf) : Promise.resolve(null),
  ]);
  const byItem = new Map(items.map((i) => [i.id, i]));
  const stockOf = (itemId: number | null) => {
    const it = itemId ? byItem.get(itemId) : null;
    return it ? { trackStock: it.trackStock, onHand: it.onHand, unit: it.unit, avgCost: it.avgCost, reorderLevel: it.reorderLevel } : null;
  };
  // the VAT was typed over the worked-out figure when the two differ
  const worked = docTax(b.items.map((l) => ({ net: lineCost(l), code: l.taxCode }))).vat;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback={`/accounts/bills/${id}`} />
        <h1 className="text-sm font-semibold">Edit {b.number}</h1>
        <span className="text-xs text-muted-foreground">Keeps its number. The ledger entry is reversed and posted again; History keeps what it said before.</span>
      </div>
        <BillForm
          stockStart={stockStart}
          suppliers={suppliers}
          orders={orders}
          invoices={invoices}
          projects={projects}
          preset={{ orderId: b.orderId ?? undefined, invoiceId: b.invoiceId ?? undefined, projectDealId: !b.orderId && !b.invoiceId && b.dealId ? b.dealId : undefined, supplierId: b.supplierId ?? undefined, kind: "bill" }}
          edit={{
            id: b.id,
            number: b.number,
            supplierRef: b.supplierRef,
            billDate: b.billDate,
            termsDays: b.termsDays,
            category: b.category,
            vatOverride: Math.abs(worked - b.vatAmount) > 0.001 ? b.vatAmount : null,
            notes: b.notes,
            lines: b.items.map((l) => ({ description: l.description, qty: String(l.qty), unitCost: String(l.unitCost), taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemId ? (byItem.get(l.itemId)?.sku ?? null) : null, trackSerials: l.itemId ? !!byItem.get(l.itemId)?.trackSerials : false, serials: l.serials.join("\n"), stock: stockOf(l.itemId) })),
            request: request ?? null,
          }}
        />
    </div>
  );
}
