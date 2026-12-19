import { notFound } from "next/navigation";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { langOf } from "@/components/doc-parts";
import { type SalesDocData, SalesDocument } from "@/components/sales-document";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { methodLabel } from "@/lib/invoicing";
import { oneOf, SAYS, W } from "@/lib/paper-words";
import { inLang, quoteBrand } from "@/lib/quote-view";
import { getRefund } from "@/lib/refunds-data";

export const metadata = { title: "Refund voucher" };

/** A refund of an advance: to a customer, or received back from a supplier. */
export default async function PrintRefund({ params, searchParams }: PageProps<"/print/refund/[id]">) {
  const access = await requirePage("receipts.see", "payouts.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const r = await getRefund(id);
  if (!r || !can(access, r.party === "customer" ? "receipts.see" : "payouts.see")) notFound();
  if (r.companyId && !(await canSeeCompany(viewerOf(access), r.companyId))) notFound();
  const brand = inLang(await quoteBrand(), (await searchParams).lang, r.who.paperLang);
  const customer = r.party === "customer";
  const back = customer ? `/customers/${r.companyId}` : `/suppliers/${r.supplierId}`;
  return (
    <PrintPage back={back} number={r.number} pdfHref={`/api/documents/refund/${r.id}/pdf?lang=${langOf(brand)}`} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {!r.voidedAt && maySend(access, "refund") && <SendPaper iconOnly paper={{ kind: "refund", id, lang: langOf(brand) }} />}
        </>
      }>
      <SalesDocument
        brand={brand}
        d={{
          title: customer ? W.refundVoucher : W.refundReceived,
          partyLabel: customer ? W.paidTo : W.receivedFrom,
          number: r.number,
          meta: [
            [W.date, { day: r.refundedOn }],
            [W.advance, r.paymentNumber],
            [W.paidBy, r.method === "cash" ? W.cash : r.method === "bank" ? W.bankMethod : methodLabel(r.method)],
            ...(r.reference ? ([[W.reference, r.reference]] as SalesDocData["meta"]) : []),
          ],
          to: { name: r.who.name, nameAr: r.who.nameAr, lines: [r.who.address], trn: r.who.trn },
          items: [{ id: r.id, description: oneOf(SAYS.refundOf(r.paymentNumber), langOf(brand)), qty: 1, unitPrice: r.amount }],
          showPrices: true,
          noVat: true,
          vatPct: 0,
          subtotal: r.amount,
          vatAmount: 0,
          total: r.amount,
          amountInWords: true,
          notes: [SAYS.reason(r.reason)],
          stamp: r.voidedAt ? W.void : undefined,
          signatures: customer ? [W.paidBySign, W.receivedBySign] : undefined,
        }}
      />
    </PrintPage>
  );
}
