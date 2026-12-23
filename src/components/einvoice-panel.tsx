import { CircleAlert, CircleCheck, Download, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { einvoiceFor, einvoicingOn } from "@/lib/tax/einvoice-ae-data";

/**
 * "E-invoice" beside an issued invoice: whether its electronic file is ready, what it still lacks, and the file of the
 * invoice and of each credit note to download. Only for companies whose country has e-invoicing here. The page has
 * already checked that this person may see the invoice.
 */
export async function EInvoicePanel({ invoiceId, credits }: { invoiceId: number; credits: { id: number; number: string }[] }) {
  if (!(await einvoicingOn())) return null;
  const docs = await Promise.all([einvoiceFor(invoiceId), ...credits.map((c) => einvoiceFor(invoiceId, c.id))]);
  const main = docs[0];
  if (!main) return null;
  const files = docs.flatMap((d, i) => (d ? [{ d, href: i === 0 ? `/api/einvoice/${invoiceId}` : `/api/einvoice/${invoiceId}?cn=${credits[i - 1].id}` }] : []));
  const blocks = files.reduce((n, f) => n + f.d.problems.filter((p) => p.level === "block").length, 0);
  return (
    <section aria-label="E-invoice" className="rounded-xl border bg-card">
      <h2 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
        E-invoice
        {blocks ? <Badge variant="warning">{blocks === 1 ? "1 to fix" : `${blocks} to fix`}</Badge> : <Badge variant="success">Ready</Badge>}
      </h2>
      <div className="grid gap-2 px-3 py-2.5 text-sm">
        {files.map(({ d, href }) => (
          <div key={href} className="grid gap-1">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{d.doc.number}</span>
              <a href={href} download className="inline-flex items-center gap-1 text-xs font-medium text-link hover:underline">
                <Download className="size-3.5" aria-hidden />
                XML
              </a>
            </div>
            {d.problems.length ? (
              <ul className="grid gap-1">
                {d.problems.map((p, i) => (
                  <li key={i} className="flex gap-1.5 text-xs text-muted-foreground">
                    {p.level === "block" ? <CircleAlert className="mt-px size-3.5 shrink-0 text-danger" aria-label="Must be fixed" /> : <Info className="mt-px size-3.5 shrink-0 text-info" aria-label="To check" />}
                    <span>{p.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CircleCheck className="size-3.5 text-success" aria-hidden />
                Everything the file needs is there.
              </p>
            )}
          </div>
        ))}
        <p className="text-xs text-muted-foreground">The file is in the Peppol format your e-invoicing provider sends. Sending it is set up with the provider.</p>
      </div>
    </section>
  );
}
