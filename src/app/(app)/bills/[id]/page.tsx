import { FileMinus, Pencil, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RemoveAllocationButton } from "@/components/allocation-ui";
import { NoteDialog } from "@/components/note-ui";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ExpenseDialog, PayBillDialog, VoidBillButton, VoidSupplierPaymentButton } from "@/components/purchases-ui";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { LedgerEntries } from "@/components/ledger-entries";
import { CorrectionsPanel } from "@/components/corrections-panel";
import { DocTimeline } from "@/components/doc-timeline";
import { EditPaymentDialog } from "@/components/corrections-ui";
import { versionOf } from "@/lib/corrections";
import { paymentsToEdit, salesFor } from "@/lib/corrections-data";
import { methodLabel, spotMethod, termsLabel } from "@/lib/invoicing";
import { noteStockLines, type NoteStock } from "@/lib/inventory/data";
import { qtyText } from "@/lib/item-units";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId, companyBook } from "@/lib/org";
import { billKindLabel, categoryLabel, lineCost } from "@/lib/purchases";
import { getBill, supplierAdvances } from "@/lib/purchases-data";
import { longDay } from "@/lib/quotation";
import { registeredOn } from "@/lib/book";
import { docTax, taxCodeLabel } from "@/lib/tax/doc-tax";
import { PhoneCards } from "@/components/phone-cards";
import { can } from "@/lib/auth/session";
import { AppLink } from "@/components/app-link";
import { companyMoney } from "@/lib/org";
import { exact } from "@/lib/money";

export async function generateMetadata({ params }: PageProps<"/bills/[id]">) {
  await requirePage("bills.see", "expenses.see");
  const b = await getBill(Number((await params).id)).catch(() => null);
  return { title: `${b?.number ?? "Bill"}` };
}

/** One bill or expense: who, what for, the lines, what is paid and what is still to pay. */
export default async function BillPage({ params, searchParams }: PageProps<"/bills/[id]">) {
  const access = await requirePage("bills.see", "expenses.see");
  const [{ money }, book] = await Promise.all([companyMoney(), companyBook()]);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const b = await getBill(id);
  if (!b) notFound();
  const expense = b.kind === "expense";
  if (!can(access, expense ? "expenses.see" : "bills.see")) notFound();
  const may = {
    pay: can(access, "payouts.make"),
    undo: can(access, "payouts.cancel"),
    cancel: can(access, expense ? "expenses.cancel" : "bills.cancel"),
    edit: can(access, expense ? "expenses.edit" : "bills.edit"),
    payments: can(access, "payouts.see"),
  };
  const live = b.payments.filter((p) => !p.voidedAt);
  const orgId = await currentOrgId();
  const [accounts, noteStock] = await Promise.all([bankAccountOptions(orgId), access.features.has("stock") && b.kind === "bill" ? noteStockLines(orgId, "bill", b.id) : Promise.resolve({} as Record<number, NoteStock>)]);
  // what corrects it: a bill on its own page, an expense in the window it was entered in, a payment in its own window
  const editable = may.edit && b.status !== "void" && b.kind !== "opening" && !b.debitNotes.length;
  const toEdit = await paymentsToEdit("supplier", (expense ? may.edit : can(access, "payouts.edit")) ? live.map((p) => p.id) : []);
  const voucher = expense && editable && b.items.length === 1 && !b.items[0].itemId && live.length === 1 ? toEdit.get(live[0].id) : undefined;
  const fix = voucher && (await Promise.all([salesFor(b, access.features.has("orders")), versionOf("bill", b.id)]));
  // by the bill's own day: what was bought before registering has its VAT in the cost
  const vat = b.vatAmount > 0 || registeredOn(book, b.billDate);
  const selfAssessed = docTax(b.items.map((l) => ({ net: lineCost(l, book.decimals), code: l.taxCode })), book).selfAssessed;
  const advances = !expense && b.status !== "void" && (b.state.balance > 0 || b.debitNotes.length > 0) && b.supplierId ? await supplierAdvances(b.supplierId) : [];

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback={expense ? "/expenses" : "/bills"} />
        <h1 className="font-mono text-lg font-semibold tracking-tight">{b.number}</h1>
        <InvoiceStateBadge state={b.state} />
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {billKindLabel(b.kind)} ·{" "}
          {b.supplierId ? (
            <AppLink can={can(access, "suppliers.see")} href={`/suppliers/${b.supplierId}`} className="hover:text-foreground hover:underline">
              {b.payee}
            </AppLink>
          ) : (
            b.payee
          )}
          {b.supplierRef ? ` · their no. ${b.supplierRef}` : ""}
        </span>
        {editable && !expense && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/bills/${b.id}/edit`} />} title="Correct this bill, with a reason">
            <Pencil /> Edit
          </Button>
        )}
        {voucher && fix && (
          <ExpenseDialog
            {...fix[0]}
            accounts={accounts}
            edit={{ id: b.id, number: b.number, version: fix[1], paidOn: b.billDate, category: b.category, supplier: b.supplier ? { id: b.supplier.id, name: b.supplier.name } : null, paidTo: b.paidTo, description: b.items[0].description, amount: lineCost(b.items[0], book.decimals), taxCode: b.items[0].taxCode, method: spotMethod(voucher.method), reference: voucher.reference, bankAccountId: voucher.bankAccountId, orderId: b.orderId, invoiceId: b.invoiceId, notes: b.notes }}
          />
        )}
        {may.undo && b.debitNotes.length > 0 && advances.length > 0 && <RefundAdvanceDialog party="supplier" advances={advances} accounts={accounts} />}
        {may.pay && advances.length > 0 && b.state.balance > 0 && <ApplyAdvanceDialog party="supplier" advances={advances} documents={[{ id: b.id, number: b.number, issueDate: b.billDate, balance: b.state.balance }]} />}
        {may.pay && b.status !== "void" && b.state.balance > 0 && !expense && <PayBillDialog billId={b.id} number={b.number} balance={b.state.balance} billDate={b.billDate} accounts={accounts} />}
        {may.cancel && b.status !== "void" && b.kind === "bill" && (
          <NoteDialog
            party="supplier"
            documentId={b.id}
            number={b.number}
            documentDate={b.billDate}
            lines={b.lines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, unitPrice: l.unitCost, taxCode: l.taxCode, left: l.left, isProduct: true, stock: noteStock[l.id] ?? null }))}
            vatLeft={exact(b.vatAmount - b.debitNotes.reduce((n, d) => n + d.vatAmount, 0))}
            valueLeft={exact(b.total - b.creditedTotal)}
            paid={b.state.paid}
            defaultOpen={(await searchParams).debit === "1"}
          />
        )}
        {may.cancel && b.status !== "void" && (expense || !live.length) && b.creditedTotal === 0 && <VoidBillButton billId={b.id} number={b.number} expense={expense} />}
      </div>
      {b.status === "void" && <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">Voided: {b.voidReason}</p>}

      <StatStrip
        items={[
          { label: vat ? "Total with VAT" : "Total", value: money(b.total), hint: b.creditedTotal > 0 ? `${money(b.creditedTotal)} on debit notes` : vat ? `${money(b.subtotal)} + VAT ${money(b.vatAmount)}` : undefined },
          { label: "Paid", value: money(b.state.paid), hint: `${live.length} payment${live.length === 1 ? "" : "s"}` },
          { label: "Still to pay", value: money(b.state.balance), hint: b.state.label },
          { label: expense ? "Paid on" : "Due date", value: longDay(b.dueDate), hint: expense ? categoryLabel(b.category) : `${termsLabel(b.termsDays)} from ${longDay(b.billDate)}` },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-x-auto rounded-xl border bg-card">
          <PhoneCards><table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 text-left font-medium">Item</th>
                {vat && <th className="px-3 py-2 text-left font-medium">VAT</th>}
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Unit cost</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {b.items.map((l) => (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="px-3 py-1.5">{l.description}</td>
                  {vat && <td className="px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{taxCodeLabel(l.taxCode, book)}</td>}
                  <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{qtyText(l)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{money(l.unitCost)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{money(lineCost(l, book.decimals))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-xs">
              {vat && (
                <>
                  <tr className="border-t">
                    <td colSpan={4} className="px-3 py-1 text-right text-muted-foreground">
                      Subtotal
                    </td>
                    <td className="px-3 py-1 text-right tabular-nums">{money(b.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={4} className="px-3 py-1 text-right text-muted-foreground">
                      VAT {b.vatPct}%
                    </td>
                    <td className="px-3 py-1 text-right tabular-nums">{money(b.vatAmount)}</td>
                  </tr>
                </>
              )}
              <tr className={vat ? "" : "border-t"}>
                <td colSpan={vat ? 4 : 3} className="px-3 py-1 text-right font-medium">
                  Total
                </td>
                <td className="px-3 py-1 text-right font-semibold tabular-nums">{money(b.total)}</td>
              </tr>
              {selfAssessed > 0 && (
                <tr title="Not paid to the supplier: we report it and reclaim it on the VAT return">
                  <td colSpan={4} className="px-3 py-1 text-right text-muted-foreground">
                    Reverse charge VAT, ours to report
                  </td>
                  <td className="px-3 py-1 text-right tabular-nums text-muted-foreground">{money(selfAssessed)}</td>
                </tr>
              )}
            </tfoot>
          </table></PhoneCards>
        </section>

        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-3 py-2 text-sm font-medium">Payments</h2>
            <ul className="divide-y">
              {b.payments.map((p) => (
                <li key={p.allocationId} className={`flex items-center gap-2 px-3 py-2 text-sm ${p.voidedAt ? "opacity-60" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className={`font-mono text-xs font-medium ${p.voidedAt ? "line-through" : ""}`}>{p.number}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {longDay(p.appliedOn)}
                      {p.appliedOn !== p.paidOn ? ` · advance from ${longDay(p.paidOn)}` : ""} · {methodLabel(p.method)}
                      {p.reference ? ` · ${p.reference}` : ""}
                      {p.paymentVoided ? ` · void: ${p.voidReason}` : p.voidedAt ? " · taken off, kept as an advance" : ""}
                      {p.voucherTotal !== p.amount ? ` · of ${money(p.voucherTotal)}` : ""}
                    </div>
                  </div>
                  <span className="tabular-nums">{money(p.amount)}</span>
                  {may.payments && (
                    <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/payment-voucher/${p.id}`} target="_blank" />} aria-label="Print the payment voucher" title="Payment voucher">
                      <Printer />
                    </Button>
                  )}
                  {!expense && !p.voidedAt && toEdit.has(p.id) && <EditPaymentDialog party="supplier" payment={toEdit.get(p.id)!} accounts={accounts} />}
                  {may.undo && !p.voidedAt && !expense && <RemoveAllocationButton party="supplier" allocationId={p.allocationId} number={p.number} documentNumber={b.number} />}
                  {may.undo && !p.voidedAt && !expense && <VoidSupplierPaymentButton paymentId={p.id} number={p.number} />}
                </li>
              ))}
              {!b.payments.length && <li className="px-3 py-4 text-center text-xs text-muted-foreground">Not paid yet.</li>}
            </ul>
          </section>
          {b.debitNotes.length > 0 && (
            <section className="rounded-xl border bg-card">
              <h2 className="border-b px-3 py-2 text-sm font-medium">Debit notes</h2>
              <ul className="divide-y">
                {b.debitNotes.map((d) => (
                  <li key={d.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                    <div className="grid min-w-0 flex-1 leading-tight">
                      <span className="font-medium tabular-nums">{money(d.total)}</span>
                      <span className="truncate text-xs text-muted-foreground" title={d.reason}>
                        {longDay(d.issueDate)} · {d.reason}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {d.number}
                        {d.supplierRef ? ` · their no. ${d.supplierRef}` : ""}
                      </span>
                    </div>
                    <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/debit-note/${d.id}`} target="_blank" />} aria-label={`Debit note ${d.number}`} title="Debit note">
                      <FileMinus />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="grid gap-1.5 rounded-xl border bg-card p-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Category</span>
              <span>{categoryLabel(b.category)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Bill date</span>
              <span>{longDay(b.billDate)}</span>
            </div>
            {b.purchaseOrder && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">From purchase order</span>
                <AppLink can={can(access, "purchaseOrders.see")} href={`/purchase-orders/${b.purchaseOrder.id}`} className="truncate font-mono hover:underline">
                  {b.purchaseOrder.number}
                </AppLink>
              </div>
            )}
            {b.order && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">For order</span>
                <AppLink can={can(access, "orders.see")} href={`/orders/${b.order.id}`} className="truncate font-mono hover:underline">
                  {b.order.number} · {b.order.companyName}
                </AppLink>
              </div>
            )}
            {b.invoice && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">For invoice</span>
                <AppLink can={can(access, "invoices.see")} href={`/invoices/${b.invoice.id}`} className="truncate font-mono hover:underline">
                  {b.invoice.number} · {b.invoice.customerName}
                </AppLink>
              </div>
            )}
            {b.author && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Entered by</span>
                <span>{b.author}</span>
              </div>
            )}
            {b.notes && <p className="border-t pt-1.5 whitespace-pre-line">{b.notes}</p>}
          </section>
          <DocTimeline kind="bill" id={b.id} />
          <CorrectionsPanel docs={[{ docType: "bill", docId: b.id }, ...(may.payments ? [...new Map(b.payments.map((p) => [p.id, p.number]))].map(([docId, number]) => ({ docType: "supplier_payment" as const, docId, number })) : [])]} />
          {can(access, "journals.see") && (
            <LedgerEntries
              refs={[{ sourceType: expense ? "expense" : "bill", sourceId: b.id }, ...b.debitNotes.map((d) => ({ sourceType: "debit_note", sourceId: d.id })), ...b.payments.map((p) => ({ sourceType: "supplier_payment", sourceId: p.id })), ...b.payments.map((p) => ({ sourceType: "supplier_allocation", sourceId: p.allocationId }))]}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
