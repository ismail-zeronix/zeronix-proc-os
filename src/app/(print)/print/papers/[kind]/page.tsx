import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { PrintPage } from "@/components/print-page";
import { QuoteDocument } from "@/components/quote-document";
import { SalesDocument } from "@/components/sales-document";
import { getInvoice } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { invoiceDoc } from "@/lib/doc-views";
import { snapshotOfQuote } from "@/lib/proposals-data";
import { inLang, quoteBrand, toDoc } from "@/lib/quote-view";
import { getQuote } from "@/lib/quotes-data";
import { brandFor } from "@/lib/seller";

/** At most this many papers in one print, so the page stays quick to open. */
const MOST = 50;

function idsOf(raw: string | string[] | undefined): number[] {
  const s = Array.isArray(raw) ? raw.join(",") : (raw ?? "");
  return [...new Set(s.split(",").map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, MOST);
}

export async function generateMetadata({ params }: PageProps<"/print/papers/[kind]">) {
  return { title: (await params).kind === "quote" ? "Quotations" : "Invoices" };
}

/**
 * Several invoices or quotes one after another, each starting on a new page: the lists' "Papers" button for the
 * ticked rows. Only the papers this person may see are printed; opening invoices and project proposals are left out.
 */
export default async function PrintPapers({ params, searchParams }: PageProps<"/print/papers/[kind]">) {
  const kind = (await params).kind;
  if (kind !== "invoice" && kind !== "quote") notFound();
  const sp = await searchParams;
  const ids = idsOf(sp.ids);
  const lang = typeof sp.lang === "string" ? sp.lang : undefined;
  const papers: { key: number; number: string; node: ReactNode }[] = [];

  if (kind === "invoice") {
    const access = await requirePage("invoices.see");
    const viewer = viewerOf(access);
    const usual = await quoteBrand();
    for (const id of ids) {
      if (!(await canSeeInvoice(viewer, id))) continue;
      const inv = await getInvoice(id);
      if (!inv || inv.kind === "opening") continue;
      const d = await invoiceDoc(inv);
      if (!d) continue;
      papers.push({ key: id, number: d.number, node: <SalesDocument d={d} brand={inLang(brandFor(usual, inv.sellerSnapshot), lang, inv.paperLang)} /> });
    }
  } else {
    const access = await requirePage("quotes.see");
    const viewer = viewerOf(access);
    const usual = await quoteBrand("quote");
    for (const id of ids) {
      const q = await getQuote(id, viewer);
      if (!q || (await snapshotOfQuote(q.id))) continue;
      const brand = inLang(usual, lang, q.company.paperLang);
      papers.push({ key: id, number: q.number, node: <QuoteDocument q={toDoc(q, brand.book)} brand={brand} /> });
    }
  }
  if (!papers.length) notFound();

  const label = `${papers.length} ${kind === "quote" ? (papers.length === 1 ? "quotation" : "quotations") : papers.length === 1 ? "invoice" : "invoices"}`;
  return (
    <PrintPage back={kind === "quote" ? "/quotes" : "/invoices"} number={label}>
      {papers.map((p, i) => (
        <Fragment key={p.key}>
          {i > 0 && <div aria-hidden className="h-4 bg-muted print:hidden" />}
          <div className={i < papers.length - 1 ? "break-after-page" : undefined}>{p.node}</div>
        </Fragment>
      ))}
    </PrintPage>
  );
}
