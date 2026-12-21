"use client";

import { ArrowLeft, Download, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { canGoBack, useGoBack } from "@/components/back-button";
import { ExportButton } from "@/components/export-button";
import { Button } from "@/components/ui/button";

/** Back and Print buttons above the document; hidden when printing. */
export function PrintBar({ dealHref, number, pdfHref, options }: { dealHref: string; number: string; pdfHref?: string; options?: React.ReactNode }) {
  // dealHref: where Back goes when there is nothing to return to
  const router = useRouter();
  const goBack = useGoBack(dealHref);
  // "Issue and print" opens this page with ?autoprint=1: the print window comes up once the fonts are in.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("autoprint") !== "1") return;
    let gone = false;
    void document.fonts.ready.then(() => setTimeout(() => !gone && window.print(), 300));
    return () => {
      gone = true;
    };
  }, []);
  const back = () => {
    if (canGoBack()) return goBack();
    // print pages open in their own tab: close it so the user is back on the tab they came from
    window.close();
    setTimeout(() => router.push(dealHref), 150); // only runs when the browser would not close the tab
  };
  return (
    <div className="mx-auto flex max-w-[794px] flex-wrap items-center gap-2 sm:flex-nowrap print:hidden">
      <Button variant="outline" size="sm" onClick={back}>
        <ArrowLeft /> <span className="max-sm:sr-only">Back</span>
      </Button>
      {pdfHref ? (
        <>
          {/* the server-made PDF has the running header, page numbers and a full-page cover */}
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground max-sm:hidden">{number}</span>
          {options}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer /> <span className="max-sm:sr-only">Print</span>
          </Button>
          <ExportButton size="sm" url={pdfHref} label={`${number} (PDF)`}>
            <Download /> <span className="max-sm:sr-only">Download</span> PDF
          </ExportButton>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground max-sm:hidden">{number}: choose “Save as PDF” in the print window to get a file.</span>
          {options}
          <Button size="sm" onClick={() => window.print()}>
            <Printer /> Print / PDF
          </Button>
        </>
      )}
    </div>
  );
}
