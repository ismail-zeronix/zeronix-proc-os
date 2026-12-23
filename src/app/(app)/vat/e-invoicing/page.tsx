import { CircleAlert, CircleCheck, Globe } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { PageToolbar } from "@/components/page-toolbar";
import { StatStrip } from "@/components/stat-strip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePage } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { longDay } from "@/lib/quotation";
import { EINVOICE_PHASES, EINVOICE_WORDS } from "@/lib/tax/einvoice-ae";
import { einvoiceReadiness, einvoicingOn } from "@/lib/tax/einvoice-ae-data";

export const metadata = { title: "E-invoicing" };

/**
 * Getting ready for e-invoicing: the dates, what our own details lack, and the customers of the last year whose
 * details would stop their e-invoices. Each invoice has its own file and checks on its page.
 */
export default async function EInvoicingPage() {
  await requirePage("vat.see");
  if (!(await einvoicingOn())) notFound();
  const today = dubaiToday();
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const r = await einvoiceReadiness(since);
  const missing = r.customers.filter((c) => c.missing.length);
  const abroad = r.customers.filter((c) => !c.missing.length && c.abroad);
  const ready = r.invoices - r.blocked;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={EINVOICE_WORDS.title} meta="What your invoices still need before they can go as e-invoices">
        <BackButton fallback="/vat" />
      </PageToolbar>

      <StatStrip
        items={[
          { label: "Our details", value: r.seller.length ? `${r.seller.length} to fix` : "Ready", hint: "name, tax number, address, bank" },
          { label: "Invoices, last 12 months", value: String(r.invoices), hint: `${ready} to customers with full details` },
          { label: "Customers to complete", value: String(missing.length), hint: missing.length ? `${r.blocked} invoices waiting on them` : "none" },
          { label: "Customers abroad", value: String(abroad.length), hint: "sent to the export address" },
        ]}
      />

      <Alert tone="info">
        <Globe />
        <div className="grid gap-1.5">
          <AlertDescription>{EINVOICE_WORDS.intro}</AlertDescription>
          <ul className="grid gap-0.5 text-[0.8125rem]">
            {EINVOICE_PHASES.map((p) => (
              <li key={p.who}>
                <span className="font-medium">{p.who}:</span> go live {longDay(p.live)}
                {p.provider && <>, provider chosen by {longDay(p.provider)}</>}
                {p.live <= today && <Badge variant="neutral" className="ms-1.5">started</Badge>}
              </li>
            ))}
          </ul>
        </div>
      </Alert>

      <section aria-label="Our details" className="rounded-xl border bg-card">
        <h2 className="border-b px-3 py-2 text-sm font-medium">Our details</h2>
        {r.seller.length ? (
          <ul className="grid gap-1.5 px-3 py-2.5 text-sm">
            {r.seller.map((p) => (
              <li key={p.text} className="flex gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                {p.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 px-3 py-2.5 text-sm">
            <CircleCheck className="size-4 text-success" aria-hidden />
            Everything an e-invoice needs about us is there.
          </p>
        )}
      </section>

      <section aria-label="Customers to complete" className="rounded-xl border bg-card">
        <h2 className="border-b px-3 py-2 text-sm font-medium">Customers to complete</h2>
        {r.customers.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Missing</TableHead>
                <TableHead className="text-end">Invoices</TableHead>
                <TableHead>Last invoice</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...missing, ...abroad].map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="max-w-72 truncate">
                    <Link href={`/contacts/${c.id}`} className="font-medium text-link hover:underline">
                      {c.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {c.missing.length ? c.missing.map((m) => <Badge key={m} variant="warning">{m}</Badge>) : <Badge variant="info">Abroad</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{c.invoices}</TableCell>
                  <TableCell className="tabular-nums">{longDay(c.lastDay)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="flex items-center gap-2 px-3 py-2.5 text-sm">
            <CircleCheck className="size-4 text-success" aria-hidden />
            {r.invoices ? "Every customer invoiced in the last 12 months has full details." : "No invoices in the last 12 months."}
          </p>
        )}
      </section>
    </div>
  );
}
