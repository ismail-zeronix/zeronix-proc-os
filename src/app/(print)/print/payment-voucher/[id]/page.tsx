import { notFound } from "next/navigation";
import { VoucherDocument } from "@/components/money-documents";
import { PrintPage } from "@/components/print-page";
import { requirePage } from "@/lib/access/guard";
import { categoryLabel } from "@/lib/purchases";
import { getSupplierPayment } from "@/lib/purchases-data";
import { brandFor } from "@/lib/seller";
import { quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Payment voucher" };

/** Payment voucher: what went out, each bill it paid with what was still to pay right after, and any advance. */
export default async function PrintVoucher({ params }: PageProps<"/print/payment-voucher/[id]">) {
  await requirePage("payouts.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const p = await getSupplierPayment(id);
  if (!p) notFound();
  // the name, address and TRN it was issued with (older ones: the current details)
  const brand = brandFor(await quoteBrand(), p.sellerSnapshot);
  return (
    <PrintPage back={p.documents.length === 1 ? `/bills/${p.documents[0].id}` : "/payments-out"} number={p.number} pdfHref={`/api/documents/payment-voucher/${p.id}/pdf`}>
      <VoucherDocument brand={brand} v={{ ...p, documents: p.documents.map((d) => ({ ...d, category: categoryLabel(d.category) })), voided: p.voidedAt ? p.voidReason || "Voided" : null }} />
    </PrintPage>
  );
}
