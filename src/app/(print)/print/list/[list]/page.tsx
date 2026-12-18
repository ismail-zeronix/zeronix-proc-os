import { notFound } from "next/navigation";
import { PrintPage } from "@/components/print-page";
import { ReportPaper } from "@/components/report-view";
import { requireAccess } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { TZ } from "@/lib/dates";
import { canExportList, isExportList, listReport, parseIds } from "@/lib/list-exports";
import { quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Selected rows" };

const BACK: Record<string, string> = { vouchers: "payments-out", receipts: "payments-in" };

/** The rows ticked on a list, on A4 paper. */
export default async function PrintList({ params, searchParams }: PageProps<"/print/list/[list]">) {
  const access = await requireAccess();
  const list = (await params).list;
  if (!isExportList(list) || !canExportList(list, access)) notFound();
  const ids = (await searchParams).ids;
  const [report, brand] = await Promise.all([listReport(list, parseIds(Array.isArray(ids) ? ids[0] : ids), viewerOf(access)), quoteBrand()]);
  const when = new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
  return (
    <PrintPage back={`/${BACK[list] ?? list}`} number={report.title} landscape={report.landscape}>
      <ReportPaper report={report} brand={brand} generated={`Printed by ${access.user.name} on ${when}. Amounts in ${brand.book.code}.`} />
    </PrintPage>
  );
}
