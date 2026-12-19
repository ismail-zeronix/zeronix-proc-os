import { notFound } from "next/navigation";
import { langOf } from "@/components/doc-parts";
import { ReceiptDocument } from "@/components/money-documents";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { getPayment } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { brandFor } from "@/lib/seller";
import { inLang, quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Receipt" };

/** Receipt voucher: what came in, each invoice it paid with what was still owed right after, and any advance. */
export default async function PrintReceipt({ params, searchParams }: PageProps<"/print/receipt/[id]">) {
  const access = await requirePage("receipts.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const p = await getPayment(id);
  if (!p || !(await canSeeCompany(viewerOf(access), p.companyId))) notFound();
  // the name, address and TRN it was issued with (older ones: the current details)
  const brand = inLang(brandFor(await quoteBrand(), p.sellerSnapshot), (await searchParams).lang, p.paperLang);
  return (
    <PrintPage back={p.documents.length === 1 ? `/invoices/${p.documents[0].id}` : "/payments-in"} number={p.number} pdfHref={`/api/documents/receipt/${p.id}/pdf?lang=${langOf(brand)}`} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {!p.voidedAt && maySend(access, "receipt") && <SendPaper iconOnly paper={{ kind: "receipt", id, lang: langOf(brand) }} />}
        </>
      }>
      <ReceiptDocument brand={brand} r={{ ...p, voided: p.voidedAt ? p.voidReason || "Voided" : null }} />
    </PrintPage>
  );
}
