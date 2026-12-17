import { notFound } from "next/navigation";
import { poPaper } from "@/app/(app)/accounts/purchase-orders/po-views";
import { PrintPage } from "@/components/print-page";
import { SalesDocument } from "@/components/sales-document";
import { requireAnyApp } from "@/lib/auth/any-app";
import { getPo } from "@/lib/purchase-orders";

export async function generateMetadata({ params }: PageProps<"/print/purchase-order/[id]">) {
  const po = await getPo(await requireAnyApp("sales", "accounts"), Number((await params).id)).catch(() => null);
  return { title: po ? `Purchase order ${po.number}` : "Purchase order" };
}

/** A purchase order as the supplier gets it. */
export default async function PrintPurchaseOrder({ params }: PageProps<"/print/purchase-order/[id]">) {
  const access = await requireAnyApp("sales", "accounts");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const po = await getPo(access, id);
  if (!po) notFound();
  const { d, brand } = await poPaper(po);
  return (
    <PrintPage back={`${access.apps.includes("accounts") ? "/accounts" : "/sales"}/purchase-orders/${po.id}`} number={d.number} pdfHref={`/api/documents/purchase-order/${po.id}/pdf`}>
      <SalesDocument d={d} brand={brand} />
    </PrintPage>
  );
}
