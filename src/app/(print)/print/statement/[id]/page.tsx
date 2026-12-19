import { partyOf } from "@/lib/contacts/party";
import { notFound } from "next/navigation";
import { langOf } from "@/components/doc-parts";
import { StatementDocument } from "@/components/money-documents";
import { SendPaper } from "@/components/send-paper";
import { maySend } from "@/lib/paper-send";
import { PaperLangChoice } from "@/components/paper-lang-choice";
import { PrintPage } from "@/components/print-page";
import { statement } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { inLang, quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Statement of account" };

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Statement of account for a customer (id = company). Default period: 1 January this year to today. */
export default async function PrintStatement({ params, searchParams }: PageProps<"/print/statement/[id]">) {
  const access = await requirePage("invoices.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || !(await canSeeCompany(viewerOf(access), id))) notFound();
  const sp = await searchParams;
  const today = dubaiToday();
  const to = isDay(sp.to) ? sp.to : today;
  const from = isDay(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 4)}-01-01`;
  const [s, usual] = await Promise.all([statement(id, from, to), quoteBrand()]);
  if (!s) notFound();
  const brand = inLang(usual, sp.lang, s.company.paperLang);
  return (
    <PrintPage back={`/customers/${id}`} number={`Statement ${s.company.name}`} pdfHref={`/api/documents/statement/${id}/pdf?from=${from}&to=${to}&lang=${langOf(brand)}`} options={
        <>
          <PaperLangChoice lang={langOf(brand)} />
          {maySend(access, "statement") && <SendPaper iconOnly paper={{ kind: "statement", id, from, to, lang: langOf(brand) }} />}
        </>
      }>
      <StatementDocument brand={brand} s={{ customer: partyOf(s.company), from, to, opening: s.opening, lines: s.lines, closing: s.closing }} />
    </PrintPage>
  );
}
