import { pickedContact } from "@/lib/contacts/data";
import { BillForm, type BillDraft } from "@/components/documents/bill-form";
import { DRAFT_SHAPE } from "@/lib/draft-kinds";
import { openDraft } from "@/lib/drafts";
import { requirePage } from "@/lib/access/guard";
import { redirect } from "next/navigation";
import { directInvoiceOptions, orderOptions } from "@/lib/purchases-data";
import { can } from "@/lib/auth/session";
import { billFromOrder } from "@/lib/purchase-orders-bill";
import { usualLineKind } from "@/lib/items-data";

export const metadata = { title: "New bill" };

/** A supplier's invoice to pay later, or (`?kind=opening`) one still unpaid from before the company started here. `?order=` or `?invoice=` links it to a sale, `?supplier=` picks who, `?po=` fills in what is still to come on a purchase order, `?draft=` carries on with a draft. */
export default async function NewBillPage({ searchParams }: PageProps<"/bills/new">) {
  const access = await requirePage("bills.make");
  const sp = await searchParams;
  const opening = sp.kind === "opening" && can(access, "books.edit");
  const withOrders = access.features.has("orders");
  const orderId = (withOrders && Number(sp.order)) || undefined;
  const invoiceId = Number(sp.invoice) || undefined;
  const [supplier, orders, invoices, draft] = await Promise.all([pickedContact(Number(sp.supplier)), withOrders ? orderOptions() : [], directInvoiceOptions(), openDraft<BillDraft>(access.user.id, "bill", Number(sp.draft), DRAFT_SHAPE.bill)]);
  const kind = await usualLineKind(access.features);
  const from = !draft && Number(sp.po) > 0 && access.features.has("po") ? await billFromOrder(access, Number(sp.po)) : null;
  if (from && !from.lines.length) redirect(`/purchase-orders/${from.po.id}`);
  if (from) {
    const sale = from.orderId && orders.some((o) => o.id === from.orderId) ? from.orderId : undefined;
    return <BillForm orders={orders} invoices={invoices} preset={{ orderId: sale, supplier: from.supplier, category: kind === "product" || from.lines.some((l) => l.itemId) ? "cogs" : "services", from }} />;
  }
  return <BillForm orders={orders} invoices={invoices} draft={draft} preset={{ orderId, invoiceId, supplier, kind: opening ? "opening" : "bill", category: kind === "product" ? "cogs" : "services" }} />;
}
