import { notFound } from "next/navigation";
import { companyBook } from "@/lib/org";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { langOf } from "@/components/doc-parts";
import { SalesDocument } from "@/components/sales-document";
import { getInvoice } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { creditDoc, invoiceDoc } from "@/lib/doc-views";
import { brandFor } from "@/lib/seller";
import { inLang, quoteBrand } from "@/lib/quote-view";

/** The invoice, only for someone who may see it (the title must not give away another team's invoice number). */
async function visibleInvoice(id: number) {
  const access = await requirePage("invoices.see");
  if (!Number.isInteger(id) || id < 1) return null;
  if (!(await canSeeInvoice(viewerOf(access), id))) return null;
  return getInvoice(id);
}

export async function generateMetadata({ params, searchParams }: PageProps<"/print/invoice/[id]">) {
  const inv = await visibleInvoice(Number((await params).id)).catch(() => null);
  const sp = await searchParams;
  const note = sp.doc === "credit" ? (inv?.credits.find((c) => c.id === Number(sp.cn)) ?? inv?.credits.at(-1)) : null;
  return { title: inv ? (note ? `Credit note ${note.number}` : `Invoice ${inv.number}`) : "Invoice" };
}

/** The tax invoice, or one of its credit notes (?doc=credit&cn=id). */
export default async function PrintInvoice({ params, searchParams }: PageProps<"/print/invoice/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  // sales people see the ones on their deals, orders, quotes and customers (lib/auth/visibility.ts)
  const inv = await visibleInvoice(id);
  // an opening invoice (carried from Zoho) has no lines to print here: Zoho holds the tax invoice
  if (!inv || inv.kind === "opening") notFound();
  const access = await requirePage("invoices.see");
  const sp = await searchParams;
  const wantCredit = sp.doc === "credit";
  const cn = Number(sp.cn) || undefined;
  const d = wantCredit ? creditDoc(inv, await companyBook(), cn) : await invoiceDoc(inv);
  if (!d) notFound();
  // the name, address and TRN it was issued with (older ones: the current details)
  const brand = inLang(brandFor(await quoteBrand(), inv.sellerSnapshot), sp.lang, inv.paperLang);
  const q = new URLSearchParams({ lang: langOf(brand), ...(wantCredit ? { doc: "credit", ...(cn ? { cn: String(cn) } : {}) } : {}) });
  return (
    <PrintPage back={`/invoices/${inv.id}`} number={d.number} pdfHref={`/api/documents/invoice/${inv.id}/pdf?${q}`} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {maySend(access, "invoice") && (wantCredit || inv.status !== "cancelled") && <SendPaper iconOnly paper={{ kind: wantCredit ? "credit" : "invoice", id, cn, lang: langOf(brand) }} />}
        </>
      }>
      <SalesDocument d={d} brand={brand} />
    </PrintPage>
  );
}
