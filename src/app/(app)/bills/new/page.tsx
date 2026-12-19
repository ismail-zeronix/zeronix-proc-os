import { BackButton } from "@/components/back-button";
import { BillForm } from "@/components/purchases-ui";
import { requirePage } from "@/lib/access/guard";
import { directInvoiceOptions, orderOptions, supplierOptions } from "@/lib/purchases-data";
import { can } from "@/lib/auth/session";
import { usualLineKind } from "@/lib/items-data";

export const metadata = { title: "New bill" };

/** A supplier's invoice to pay later, or (`?kind=opening`) one still unpaid from before the company started here. `?order=` or `?invoice=` links it to a sale, `?supplier=` picks who. */
export default async function NewBillPage({ searchParams }: PageProps<"/bills/new">) {
  const access = await requirePage("bills.make");
  const sp = await searchParams;
  const opening = sp.kind === "opening" && can(access, "books.edit");
  const withOrders = access.features.has("orders");
  const orderId = (withOrders && Number(sp.order)) || undefined;
  const invoiceId = Number(sp.invoice) || undefined;
  const supplierId = Number(sp.supplier) || undefined;
  const [suppliers, orders, invoices] = await Promise.all([supplierOptions(), withOrders ? orderOptions() : [], directInvoiceOptions()]);
  const kind = await usualLineKind(access.features);
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback="/bills" />
        <h1 className="text-sm font-semibold">New bill</h1>
        {access.vat && <span className="text-xs text-muted-foreground">Prices before VAT, as on the supplier&apos;s invoice.</span>}
      </div>
      <section className="rounded-xl border bg-card p-3 sm:p-4">
        <BillForm suppliers={suppliers} orders={orders} invoices={invoices} preset={{ orderId, invoiceId, supplierId, kind: opening ? "opening" : "bill", category: kind === "product" ? "cogs" : "services" }} />
      </section>
    </div>
  );
}
