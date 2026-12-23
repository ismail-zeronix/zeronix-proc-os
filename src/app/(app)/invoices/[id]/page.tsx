import { FileMinus, Pencil, Plus, Printer, ReceiptText } from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import { FileTable, UploadDialog } from "@/components/files-ui";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RemoveAllocationButton } from "@/components/allocation-ui";
import { NoteDialog } from "@/components/note-ui";
import { CancelInvoiceButton, RecordPaymentDialog, VoidPaymentButton } from "@/components/order-ui";
import { SalesDocument } from "@/components/sales-document";
import { SendPaper } from "@/components/send-paper";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { customerAdvances, getInvoice } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { LedgerEntries } from "@/components/ledger-entries";
import { CorrectionsPanel } from "@/components/corrections-panel";
import { DocTimeline } from "@/components/doc-timeline";
import { EInvoicePanel } from "@/components/einvoice-panel";
import { EditPaymentDialog } from "@/components/corrections-ui";
import { paymentsToEdit } from "@/lib/corrections-data";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { invoiceDoc } from "@/lib/doc-views";
import { bankAccountOptions } from "@/lib/ledger/data";
import { noteStockLines, type NoteStock } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { listFiles } from "@/lib/files-data";
import { methodLabel, termsLabel } from "@/lib/invoicing";
import { invoiceCosts, orderCosts } from "@/lib/purchases-data";
import { waitingLines } from "@/lib/inventory/waiting";
import { roundQty } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import { lastSent, maySend } from "@/lib/paper-send";
import { brandFor } from "@/lib/seller";
import { inLang, quoteBrand } from "@/lib/quote-view";
import { FitWidth } from "@/components/fit-width";
import { can } from "@/lib/auth/session";
import { AppLink } from "@/components/app-link";
import { registeredOn } from "@/lib/book";
import { companyBook, companyMoney } from "@/lib/org";
import { exact } from "@/lib/money";

export async function generateMetadata({ params }: PageProps<"/invoices/[id]">) {
  const access = await requirePage("invoices.see");
  const id = Number((await params).id);
  const inv = (await canSeeInvoice(viewerOf(access), id)) ? await getInvoice(id) : null;
  return { title: `${inv?.number ?? "Invoice"}` };
}

/** One tax invoice: what is owed and by when, the payments with their receipts, and the document as the customer sees it. */
export default async function InvoicePage({ params, searchParams }: PageProps<"/invoices/[id]">) {
  const access = await requirePage("invoices.see");
  const { money } = await companyMoney();
  const { user } = access;
  const v = viewerOf(access);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  if (!(await canSeeInvoice(v, id))) notFound();
  const inv = await getInvoice(id);
  if (!inv) notFound();
  const vat = registeredOn(await companyBook(), inv.issueDate);
  const may = {
    cancel: can(access, "invoices.cancel"),
    edit: can(access, "invoices.edit"),
    editMoney: can(access, "receipts.edit"),
    payments: can(access, "receipts.see"),
    takeMoney: can(access, "receipts.make"),
    undo: can(access, "receipts.cancel"),
    bills: can(access, "bills.see"),
    margin: can(access, "margin.see"),
  };
  const canFiles = can(access, "files.see");
  const opening = inv.kind === "opening";
  const orgId = await currentOrgId();
  const [brand, doc, files, advances, costs, accounts, noteStock, toEdit, sent, waiting] = await Promise.all([
    quoteBrand().then((b) => inLang(brandFor(b, inv.sellerSnapshot), inv.paperLang)),
    invoiceDoc(inv),
    canFiles ? listFiles(v, { relatedType: "invoice", relatedId: inv.id }) : Promise.resolve([]),
    (inv.status !== "cancelled" && inv.state.balance > 0) || inv.credits.length > 0 ? customerAdvances(inv.companyId) : Promise.resolve([]),
    opening || !may.bills ? Promise.resolve(null) : inv.orderId ? orderCosts(inv.orderId) : invoiceCosts(inv.id),
    bankAccountOptions(orgId),
    opening || !access.features.has("stock") ? Promise.resolve({}) : noteStockLines(orgId, "invoice", inv.id),
    paymentsToEdit("customer", may.editMoney ? inv.payments.filter((p) => !p.voidedAt).map((p) => p.id) : []),
    lastSent("invoice", inv.id),
    // lines sold before they were bought, still without their supplier's bill
    opening || !may.bills ? Promise.resolve([]) : waitingLines(v, { invoiceId: inv.id }),
  ]);
  const s = inv.state;
  // with a credit note (or cancelled) it has been answered already, so it stays as it is
  const editable = may.edit && !opening && inv.status !== "cancelled" && !inv.credits.length;
  const live = inv.payments.filter((p) => !p.voidedAt);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback="/invoices" />
        <h1 className="font-mono text-lg font-semibold tracking-tight">{inv.number}</h1>
        <InvoiceStateBadge state={s} />
        <AppLink can={can(access, "customers.see")} href={`/customers/${inv.companyId}`} className="min-w-0 flex-1 truncate text-sm text-muted-foreground hover:text-foreground hover:underline">
          {inv.customerName}
          {inv.order ? ` · order ${inv.order.number}` : ""}
        </AppLink>
        {editable && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/invoices/${inv.id}/edit`} />} title="Correct this invoice, with a reason">
            <Pencil /> Edit
          </Button>
        )}
        {!opening && inv.status !== "cancelled" && maySend(access, "invoice") && <SendPaper paper={{ kind: "invoice", id: inv.id }} autoOpen={(await searchParams).then === "send"} />}
        {!opening && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/invoice/${inv.id}`} target="_blank" />}>
            <Printer /> Print / PDF
          </Button>
        )}
        {may.undo && inv.credits.length > 0 && advances.length > 0 && <RefundAdvanceDialog party="customer" advances={advances} accounts={accounts} />}
        {may.takeMoney && advances.length > 0 && inv.status !== "cancelled" && s.balance > 0 && <ApplyAdvanceDialog party="customer" advances={advances} documents={[{ id: inv.id, number: inv.number, issueDate: inv.issueDate, balance: s.balance }]} />}
        {may.takeMoney && inv.status !== "cancelled" && s.balance > 0 && <RecordPaymentDialog invoiceId={inv.id} invoiceNumber={inv.number} balance={s.balance} issueDate={inv.issueDate} accounts={accounts} />}
        {may.cancel && inv.status !== "cancelled" && !opening && (
          <NoteDialog
            party="customer"
            documentId={inv.id}
            number={inv.number}
            documentDate={inv.issueDate}
            lines={inv.lines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, unitPrice: l.unitPrice, taxCode: l.taxCode, left: l.left, isProduct: l.lineKind === "product", stock: (noteStock as Record<number, NoteStock>)[l.id] ?? null }))}
            vatLeft={exact(inv.vatAmount - inv.credits.reduce((n, c) => n + c.vatAmount, 0))}
            valueLeft={exact(inv.total - inv.creditedTotal)}
            paid={s.paid}
            defaultOpen={(await searchParams).credit === "1"}
          />
        )}
        {may.cancel && inv.status !== "cancelled" && <CancelInvoiceButton invoiceId={inv.id} number={inv.number} opening={opening} stock={Object.keys(noteStock).length > 0} />}
      </div>

      {may.payments && advances.length > 0 && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {inv.customerName} has {money(advances.reduce((n, a) => n + a.left, 0))} paid in advance. {s.balance > 0 && inv.status !== "cancelled" ? "Use Apply advance to set it against this invoice" : "Set it against another invoice"}{inv.credits.length > 0 ? ", or use Refund to hand it back." : "."}
        </p>
      )}
      {inv.status === "cancelled" && !opening && (
        <p className="rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm">
          Cancelled by credit note. {inv.orderId ? "Issue a corrected invoice from the order (Orders, under To invoice)." : "Make a new invoice if it needs correcting."}
        </p>
      )}

      <StatStrip
        items={[
          { label: vat ? "Total with VAT" : "Total", value: money(inv.total), hint: inv.creditedTotal > 0 ? `${money(inv.creditedTotal)} credited` : vat ? `${money(inv.subtotal)} + VAT ${money(inv.vatAmount)}` : undefined },
          { label: "Paid", value: money(s.paid), hint: `${live.length} payment${live.length === 1 ? "" : "s"}` },
          { label: "Still owed", value: money(s.balance), hint: s.label },
          { label: "Due date", value: longDay(inv.dueDate), hint: `${termsLabel(inv.termsDays)} from ${longDay(inv.issueDate)}` },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-x-auto rounded-xl border bg-card" aria-label="The invoice the customer receives">
          {opening ? (
            <p className="p-6 text-sm text-muted-foreground">
              Opening balance from your old system: the tax invoice itself is there. It counts in what the customer owes, not in this year&apos;s sales or VAT.
            </p>
          ) : (
            // phones: the paper layout scaled down, like a PDF preview
            <FitWidth>
              <SalesDocument d={doc} brand={brand} />
            </FitWidth>
          )}
        </section>
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          {may.payments && <section className="rounded-xl border bg-card">
            <h2 className="border-b px-3 py-2 text-sm font-medium">Payments</h2>
            {inv.payments.length ? (
              <ul className="divide-y">
                {inv.payments.map((p) => (
                  <li key={p.allocationId} className={`flex items-start gap-2 px-3 py-2 text-sm ${p.voidedAt ? "text-muted-foreground" : ""}`}>
                    <div className="grid min-w-0 flex-1 leading-tight">
                      <span className={`font-medium tabular-nums ${p.voidedAt ? "line-through" : ""}`}>
                        {money(p.amount)}
                        {p.receiptTotal !== p.amount && <span className="ml-1 text-xs font-normal text-muted-foreground">of {money(p.receiptTotal)}</span>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {longDay(p.appliedOn)}
                        {p.appliedOn !== p.paidOn ? ` · advance from ${longDay(p.paidOn)}` : ""} · {methodLabel(p.method)}
                        {p.reference ? ` · ${p.reference}` : ""}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {p.number}
                        {p.byName ? ` · by ${p.byName}` : ""}
                      </span>
                      {p.paymentVoided && <span className="text-xs text-danger-fg">Voided: {p.voidReason}</span>}
                      {p.voidedAt && !p.paymentVoided && <span className="text-xs text-muted-foreground">Taken off, kept as an advance</span>}
                    </div>
                    <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/receipt/${p.id}`} target="_blank" />} aria-label={`Receipt ${p.number}`} title="Receipt voucher">
                      <ReceiptText />
                    </Button>
                    {toEdit.has(p.id) && !p.voidedAt && <EditPaymentDialog party="customer" payment={toEdit.get(p.id)!} accounts={accounts} />}
                    {may.undo && !p.voidedAt && <RemoveAllocationButton party="customer" allocationId={p.allocationId} number={p.number} documentNumber={inv.number} />}
                    {may.undo && !p.paymentVoided && !p.voidedAt && <VoidPaymentButton paymentId={p.id} number={p.number} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-4 text-sm text-muted-foreground">No payment yet.</p>
            )}
          </section>}
          {inv.credits.length > 0 && (
            <section className="rounded-xl border bg-card">
              <h2 className="border-b px-3 py-2 text-sm font-medium">Credit notes</h2>
              <ul className="divide-y">
                {inv.credits.map((c) => (
                  <li key={c.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                    <div className="grid min-w-0 flex-1 leading-tight">
                      <span className="font-medium tabular-nums">{money(c.total)}</span>
                      <span className="truncate text-xs text-muted-foreground" title={c.reason}>
                        {longDay(c.issueDate)} · {c.reason}
                      </span>
                      <span className="text-xs text-muted-foreground">{c.number}</span>
                    </div>
                    <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/invoice/${inv.id}?doc=credit&cn=${c.id}`} target="_blank" />} aria-label={`Credit note ${c.number}`} title="Credit note">
                      <FileMinus />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {costs && (
            <section className="rounded-xl border bg-card">
              <div className="flex items-center gap-2 border-b px-3 py-1.5">
                <h2 className="text-sm font-medium">What it cost</h2>
                {can(access, "bills.make") && inv.status !== "cancelled" && (
                  <Button variant="ghost" size="xs" className="ml-auto" nativeButton={false} render={<Link href={inv.orderId ? `/bills/new?order=${inv.orderId}` : `/bills/new?invoice=${inv.id}`} />}>
                    <Plus /> Add bill
                  </Button>
                )}
              </div>
              {costs.bills.length || costs.stock != null || waiting.length ? (
                <ul className="divide-y text-sm">
                  {waiting.map((w) => (
                    <li key={`${w.kind}-${w.invoiceItemId}`} className="flex justify-between gap-2 px-3 py-1.5 text-warning-fg">
                      <span className="truncate text-xs">
                        No bill yet: {w.description} · {roundQty(w.qty)} {w.unit}
                      </span>
                      <span className="shrink-0 text-xs">{w.kind === "buy" ? "bought for it" : "sold short"}</span>
                    </li>
                  ))}
                  {costs.stock != null && (
                    <li className="flex justify-between gap-2 px-3 py-1.5">
                      <span className="text-xs">Items from stock, at average cost</span>
                      <span className="tabular-nums">{money(costs.stock)}</span>
                    </li>
                  )}
                  {costs.bills.map((b) => (
                    <li key={b.id} className="flex justify-between gap-2 px-3 py-1.5">
                      <Link href={`/bills/${b.id}`} className="truncate text-xs hover:underline">
                        <span className="font-mono">{b.number}</span> · {b.payee}
                      </Link>
                      <span className="tabular-nums">{b.cost === 0 && b.subtotal > 0 ? <span className="text-xs text-muted-foreground">went into stock</span> : money(b.cost)}</span>
                    </li>
                  ))}
                  {may.margin && <li className="flex justify-between px-3 py-1.5 font-medium">
                    <span>
                      Profit before expenses
                      {waiting.length > 0 && <span className="block text-xs font-normal text-warning-fg">too high until {waiting.length === 1 ? "that line has its bill" : `those ${waiting.length} lines have their bills`}</span>}
                    </span>
                    <span className={`tabular-nums ${inv.subtotal - inv.creditedNet - costs.cost < 0 ? "text-destructive" : ""}`}>{money(inv.subtotal - inv.creditedNet - costs.cost)}</span>
                  </li>}
                </ul>
              ) : (
                <p className="px-3 py-3 text-xs text-muted-foreground">Nothing from stock and no supplier bill for this sale yet{may.margin ? ", so its profit looks too high" : ""}.</p>
              )}
            </section>
          )}
          {canFiles && (
            <section className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center gap-2 border-b px-3 py-1.5">
                <h2 className="text-sm font-medium">Files</h2>
                <span className="text-xs text-muted-foreground">e.g. transfer proof</span>
                <div className="ml-auto">
                  <UploadDialog folder="invoices" related={{ type: "invoice", id: inv.id }} relatedLabel={inv.number} />
                </div>
              </div>
              <FileTable rows={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))} meId={user.id} isAdmin={access.admin} showFolder={false} empty="No files." />
            </section>
          )}
          {vat && inv.kind === "sale" && <EInvoicePanel invoiceId={inv.id} credits={inv.credits.map((c) => ({ id: c.id, number: c.number }))} />}
          <DocTimeline kind="invoice" id={inv.id} />
          <CorrectionsPanel docs={[{ docType: "invoice", docId: inv.id }, ...(may.payments ? [...new Map(inv.payments.map((p) => [p.id, p.number]))].map(([docId, number]) => ({ docType: "payment" as const, docId, number })) : [])]} />
          {can(access, "journals.see") && (
            <LedgerEntries
              refs={[
                { sourceType: "invoice", sourceId: inv.id },
                ...inv.credits.map((c) => ({ sourceType: "credit_note", sourceId: c.id })),
                ...inv.payments.map((p) => ({ sourceType: "receipt", sourceId: p.id })),
                ...inv.payments.map((p) => ({ sourceType: "payment_allocation", sourceId: p.allocationId })),
              ]}
            />
          )}
          <p className="px-1 text-xs text-muted-foreground">
            Issued by {inv.author?.name ?? "-"}.{sent ? ` Emailed to ${sent.to} on ${longDay(sent.at.slice(0, 10))}${sent.by ? ` by ${sent.by}` : ""}.` : ""}{editable ? " Edit corrects a mistake on it. To give money or goods back, use a credit note." : ""}
          </p>
        </aside>
      </div>
    </div>
  );
}
