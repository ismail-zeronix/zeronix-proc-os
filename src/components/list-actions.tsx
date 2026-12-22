"use client";

import { Files, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useSelection } from "@/components/data-table";
import { ExportButton } from "@/components/export-button";
import { Button } from "@/components/ui/button";

/** Lists whose ticked rows can also be printed as their own papers, one after another. */
const PAPERS: Record<string, string> = { invoices: "invoice", quotes: "quote" };

/** What can be done with ticked rows on any Accounts list: take them to Excel or CSV, print the list, or print the papers. */
export function ExportActions({ list }: { list: string }) {
  const { ids } = useSelection();
  const q = `list=${encodeURIComponent(list)}&ids=${ids.join(",")}`;
  return (
    <>
      <ExportButton variant="outline" size="sm" url={`/api/lists?${q}&format=xlsx`} label={`${ids.length} selected (Excel)`}>
        <FileSpreadsheet /> Excel
      </ExportButton>
      <ExportButton variant="outline" size="sm" url={`/api/lists?${q}&format=csv`} label={`${ids.length} selected (CSV)`}>
        <FileText /> CSV
      </ExportButton>
      <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/print/list/${encodeURIComponent(list)}?ids=${ids.join(",")}`} target="_blank" rel="noopener" />}>
        <Printer /> Print
      </Button>
      {PAPERS[list] && (
        <Button variant="outline" size="sm" nativeButton={false} title="Print the papers themselves, one after another (at most 50)" render={<a href={`/print/papers/${PAPERS[list]}?ids=${ids.slice(0, 50).join(",")}`} target="_blank" rel="noopener" />}>
          <Files /> Papers
        </Button>
      )}
    </>
  );
}
