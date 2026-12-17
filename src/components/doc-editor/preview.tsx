"use client";

import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { memo, useDeferredValue, useState } from "react";
import type { CustomerInfo } from "@/app/(app)/sales/editor-actions";
import { ExportButton } from "@/components/export-button";
import { FitWidth } from "@/components/fit-width";
import { PrintButton } from "@/components/print-button";
import { QuoteDocument } from "@/components/quote-document";
import { SalesDocument } from "@/components/sales-document";
import { Button } from "@/components/ui/button";
import { draftPoDoc, draftQuoteDoc, draftSaleDoc, type PoSupplier } from "@/lib/draft-doc";
import { Choice } from "./header";
import { DocSide } from "./side";
import { DOC_NAME, type DocState } from "./state";
import type { Ed, EditorProps } from "./types";

/** The document being typed, drawn by the same code as the saved one. */
const Typed = memo(function Typed({ s, info, print, stamp, supplier }: { s: DocState; info: CustomerInfo | null; print: NonNullable<EditorProps["print"]>; stamp?: string; supplier: PoSupplier | null }) {
  const o = { phone: info?.phone, stamp };
  if (s.type === "po") return <SalesDocument brand={print.brand} d={draftPoDoc(s, print.facts, { supplier, ourAddress: print.brand.address, stamp })} />;
  return s.type === "quote" ? <QuoteDocument brand={print.brand} q={draftQuoteDoc(s, print.facts, { ...o, contact: info?.contacts.find((c) => c.id === s.contactId) })} /> : <SalesDocument brand={print.brand} d={draftSaleDoc(s, print.facts, o)} />;
});

const VIEWS = [
  ["summary", "Summary"],
  ["preview", "Preview"],
] as const;

/**
 * The right column: the Summary cards, or the paper as it will print. Print and PDF work from both. A saved document
 * with nothing changed shows the real paper, from the server.
 */
export function DocRight({ ed, ready, draft }: { ed: Ed; /** Something is typed, so there is something to print. */ ready: boolean; /** New, or changed since it was saved: it prints marked DRAFT and has no PDF yet. */ draft: boolean }) {
  const { print, edit, view: page } = ed.p;
  const [view, setView] = useState<"summary" | "preview">(ed.viewing && page?.preview ? "preview" : "summary");
  // typing comes first; the paper follows a moment later
  const s = useDeferredValue(ed.s);
  const info = useDeferredValue(ed.info);
  if (!print || (page && !page.paper)) return <DocSide ed={ed} />;
  const type = ed.s.type;
  const doc = draft ? null : edit;
  const name = doc?.number ?? `Draft ${DOC_NAME[type]}`;
  const supplier = ed.p.purchase?.suppliers.find((x) => String(x.id) === s.supplierId) ?? null;
  const paper = (stamp?: string) => (doc && page ? page.paper : <Typed s={s} info={info} print={print} stamp={stamp} supplier={supplier} />);
  return (
    // the preview is as tall as the room between the top row and the pinned card, and stays in view on a long document
    <div className={`flex min-w-0 flex-col gap-2 ${view === "preview" ? "@min-[75rem]/doc:sticky @min-[75rem]/doc:top-[calc(var(--header-h)+0.5rem)] @min-[75rem]/doc:h-[calc(100svh-var(--header-h)-8rem)]" : ""}`}>
      <div className="flex items-center gap-1.5">
        <Choice label="Right column" className="mr-auto" value={view} options={VIEWS} onChange={setView} />
        {doc && page?.printHref ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={page.printHref} target="_blank" />} aria-label="Print">
            <Printer /> <span className="hidden @min-[22rem]/side:inline">Print</span>
          </Button>
        ) : (
          <PrintButton variant="outline" size="sm" disabled={!ready} name={name} aria-label="Print" paper={paper(draft ? "DRAFT" : undefined)}>
            <Printer /> <span className="hidden @min-[22rem]/side:inline">Print</span>
          </PrintButton>
        )}
        <ExportButton variant="outline" size="sm" disabled={!doc} url={doc ? (type === "quote" ? `/api/quotes/${doc.id}/pdf` : `/api/documents/${type === "po" ? "purchase-order" : type}/${doc.id}/pdf`) : ""} label={`${name} (PDF)`} title={doc ? "Download the PDF" : "Ready once it is saved"}>
          <Download /> PDF
        </ExportButton>
      </div>
      {view === "summary" ? (
        <DocSide ed={ed} />
      ) : (
        <div className="min-h-0 overflow-y-auto rounded-xl border bg-muted p-2 @min-[75rem]/doc:flex-1" tabIndex={-1} role="group" aria-label="Preview">
          <FitWidth className="shadow-sm">
            <div className="min-h-[1123px] bg-white">{paper()}</div>
          </FitWidth>
        </div>
      )}
    </div>
  );
}
