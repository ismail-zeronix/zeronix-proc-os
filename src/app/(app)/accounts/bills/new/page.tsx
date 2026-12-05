import { BackButton } from "@/components/back-button";
import { BillForm } from "@/components/purchases-ui";
import { requireFinance } from "@/lib/auth/session";
import { stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { directInvoiceOptions, orderOptions, projectOptions, supplierOptions } from "@/lib/purchases-data";

export const metadata = { title: "New bill · Zeronix Accounts" };

/** A supplier's invoice to pay later, or (`?kind=opening`) one still unpaid from before the portal. `?order=`, `?invoice=` or `?project=` (deal id) links it to a sale or project, `?supplier=` picks who. */
export default async function NewBillPage({ searchParams }: PageProps<"/accounts/bills/new">) {
  const access = await requireFinance();
  const sp = await searchParams;
  const orderId = Number(sp.order) || undefined;
  const invoiceId = Number(sp.invoice) || undefined;
  const supplierId = Number(sp.supplier) || undefined;
  const projectDealId = Number(sp.project) || undefined;
  const [suppliers, orders, invoices, projects, stockStart] = await Promise.all([supplierOptions(), orderOptions(), directInvoiceOptions(), projectOptions(), access.trader ? currentOrgId().then(stockStartOf) : Promise.resolve(null)]);
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback="/accounts/bills" />
        <h1 className="text-sm font-semibold">New bill</h1>
        <span className="text-xs text-muted-foreground">Prices before VAT, as on the supplier&apos;s invoice.</span>
      </div>
        <BillForm stockStart={stockStart} suppliers={suppliers} orders={orders} invoices={invoices} projects={projects} preset={{ orderId, invoiceId, projectDealId, supplierId, kind: sp.kind === "opening" ? "opening" : "bill", category: access.trader ? "cogs" : "services" }} />
    </div>
  );
}
