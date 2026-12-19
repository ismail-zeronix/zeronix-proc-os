import { notFound } from "next/navigation";
import { ProposalDocument } from "@/components/proposal/proposal-document";
import { ProposalPrintFrame } from "@/components/proposal/proposal-print";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { langOf } from "@/components/doc-parts";
import { QuoteDocument } from "@/components/quote-document";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { snapshotOfQuote } from "@/lib/proposals-data";
import { inLang, proposalBrand, quoteBrand, toDoc } from "@/lib/quote-view";
import { getQuote } from "@/lib/quotes-data";

export async function generateMetadata({ params }: PageProps<"/print/quote/[id]">) {
  const q = await getQuote(Number((await params).id), viewerOf(await requirePage("quotes.see", "projects.see"))).catch(() => null);
  return { title: q ? `Quotation ${q.number}` : "Quotation" };
}

/**
 * The quotation on its own page with no menus, so printing or "Save as PDF" gives a clean document. A project quote is
 * its proposal, exactly as it was frozen when the quote was made or last updated.
 */
export default async function PrintQuote({ params, searchParams }: PageProps<"/print/quote/[id]">) {
  // project quotes are made and sent from the Projects app too
  const access = await requirePage("quotes.see", "projects.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const q = await getQuote(id, viewerOf(access));
  if (!q) notFound();
  const [usual, snapshot] = await Promise.all([quoteBrand("quote"), snapshotOfQuote(q.id)]);
  const brand = inLang(usual, (await searchParams).lang, q.company.paperLang);
  const back = can(access, "quotes.see") ? `/quotes/${q.id}` : `/projects/list`;
  if (snapshot) {
    return (
      <ProposalPrintFrame back={back} label={`Proposal ${q.number}`} pdfHref={`/api/quotes/${q.id}/pdf`}>
        <ProposalDocument blocks={snapshot.blocks} cover={{ ...snapshot.cover, validUntil: snapshot.cover.validUntil ?? q.validUntil }} boq={snapshot.boq} brand={await proposalBrand()} />
      </ProposalPrintFrame>
    );
  }
  return (
    <PrintPage back={back} number={q.number} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {maySend(access, "quote") && <SendPaper iconOnly paper={{ kind: "quote", id, lang: langOf(brand) }} />}
        </>
      }>
      <QuoteDocument q={toDoc(q, brand.book)} brand={brand} />
    </PrintPage>
  );
}
