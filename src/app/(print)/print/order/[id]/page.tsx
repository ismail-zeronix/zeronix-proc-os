import { notFound } from "next/navigation";
import { PrintPage } from "@/components/print-page";
import { SalesDocument } from "@/components/sales-document";
import { DeliveryChoice } from "@/components/delivery-choice";
import { requireAnyApp } from "@/lib/auth/any-app";
import { financeViewerOf } from "@/lib/auth/visibility";
import { bareNumber, deliveryDoc, proformaDoc } from "@/lib/doc-views";
import { getOrder } from "@/lib/orders-data";
import { quoteBrand } from "@/lib/quote-view";

export async function generateMetadata({ params, searchParams }: PageProps<"/print/order/[id]">) {
  const o = await getOrder(Number((await params).id), financeViewerOf(await requireAnyApp("sales", "accounts"))).catch(() => null);
  const sp = await searchParams;
  const note = o?.dnNumber ?? o?.number ?? "";
  // the browser prints the title at the top of the paper: without our header it carries no letters of ours
  return { title: o ? (sp.doc === "delivery" ? `Delivery note ${sp.plain === "1" ? bareNumber(note) : note}` : `Proforma ${o.number}`) : "Sales order" };
}

/** Proforma invoice (default) or delivery note (?doc=delivery, &plain=1 for the version without our details) of an order. */
export default async function PrintOrder({ params, searchParams }: PageProps<"/print/order/[id]">) {
  const access = await requireAnyApp("sales", "accounts");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const o = await getOrder(id, financeViewerOf(access));
  if (!o) notFound();
  const sp = await searchParams;
  const dn = sp.doc === "delivery";
  if (dn && !o.dnNumber) notFound();
  const plain = dn && sp.plain === "1";
  const [brand, d] = await Promise.all([quoteBrand(), dn ? deliveryDoc(o, plain) : proformaDoc(o)]);
  return (
    <PrintPage back={`${access.apps.includes("sales") ? "/sales" : "/accounts"}/orders/${o.id}`} number={d.number} pdfHref={`/api/documents/order/${o.id}/pdf${dn ? `?doc=delivery${plain ? "&plain=1" : ""}` : ""}`} options={dn ? <DeliveryChoice base={`/print/order/${o.id}?doc=delivery`} plain={plain} /> : undefined}>
      <SalesDocument d={d} brand={plain ? { ...brand, plain: true } : brand} />
    </PrintPage>
  );
}
