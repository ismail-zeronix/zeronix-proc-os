import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { langOf } from "@/components/doc-parts";
import { SalesDocument } from "@/components/sales-document";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { debitDoc } from "@/lib/doc-views";
import { getBill } from "@/lib/purchases-data";
import { inLang, quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Debit note" };

/** A debit note to a supplier: what we take back off their bill. */
export default async function PrintDebitNote({ params, searchParams }: PageProps<"/print/debit-note/[id]">) {
  const access = await requirePage("bills.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const [row] = await db.select({ billId: schema.debitNotes.billId }).from(schema.debitNotes).where(eq(schema.debitNotes.id, id));
  const bill = row ? await getBill(row.billId) : null;
  const brand = inLang(await quoteBrand(), (await searchParams).lang, bill?.supplier?.paperLang);
  const d = bill ? debitDoc(bill, id, brand.book) : null;
  if (!bill || !d) notFound();
  return (
    <PrintPage back={`/bills/${bill.id}`} number={d.number} pdfHref={`/api/documents/debit-note/${id}/pdf?lang=${langOf(brand)}`} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {maySend(access, "debit-note") && <SendPaper iconOnly paper={{ kind: "debit-note", id, lang: langOf(brand) }} />}
        </>
      }>
      <SalesDocument d={d} brand={brand} />
    </PrintPage>
  );
}
