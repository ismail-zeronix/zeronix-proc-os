import { notFound } from "next/navigation";
import { langOf } from "@/components/doc-parts";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { SalesDocument } from "@/components/sales-document";
import { SendPaper } from "@/components/send-paper";
import { requirePage } from "@/lib/access/guard";
import { seesCosts } from "@/lib/auth/session";
import { maySend } from "@/lib/paper-send";
import { purchaseOrderPaper } from "@/lib/purchase-orders";
import { getPurchaseOrder, paperOfOrder } from "@/lib/purchase-orders-data";
import { inLang, quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Purchase order" };

/** The order as the supplier gets it. Quantities only for someone who does not see costs (the store checks goods with it). */
export default async function PrintPurchaseOrder({ params, searchParams }: PageProps<"/print/purchase-order/[id]">) {
  const access = await requirePage("purchaseOrders.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const p = await getPurchaseOrder(id);
  if (!p) notFound();
  const brand = inLang(await quoteBrand(), (await searchParams).lang, p.supplier.paperLang);
  const lang = langOf(brand);
  const costs = seesCosts(access);
  return (
    <PrintPage
      back={`/purchase-orders/${p.id}`}
      number={p.number}
      pdfHref={`/api/documents/purchase-order/${id}/pdf?lang=${lang}`}
      options={
        <>
          <PaperLangChoice lang={lang} />
          {costs && maySend(access, "purchase-order") && p.status !== "cancelled" && <SendPaper iconOnly paper={{ kind: "purchase-order", id, lang }} />}
        </>
      }
    >
      <SalesDocument d={purchaseOrderPaper(paperOfOrder(p), brand.book, costs)} brand={brand} />
    </PrintPage>
  );
}
