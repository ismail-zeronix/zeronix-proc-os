import { inArray } from "drizzle-orm";
import { FileMinus, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { BillScans } from "@/components/bill-scans";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, linesFrom } from "@/components/doc-editor/state";
import { db, schema } from "@/db";
import { editorProps, requestOf } from "@/lib/editor-props";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RemoveAllocationButton } from "@/components/allocation-ui";
import { NoteDialog } from "@/components/note-ui";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ExpenseDialog, MoveBillDialog, PayBillDialog, VoidBillButton, VoidSupplierPaymentButton } from "@/components/purchases-ui";
import { AskVoidButton } from "@/components/ask-void";
import { ChangeRequestStrip, HistoryButton, NoteEditDialog, RequestChangeButton } from "@/components/doc-change-ui";
import { docChangeState, notesEditState } from "@/lib/doc-edit";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { requireFinance } from "@/lib/auth/session";
import { LedgerEntries } from "@/components/ledger-entries";
import { methodLabel, termsLabel } from "@/lib/invoicing";
import { noteStockLines, type NoteStock } from "@/lib/inventory/data";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { billKindLabel, categoryLabel, lineCost } from "@/lib/purchases";
import { directInvoiceOptions, getBill, orderOptions, projectOptions, supplierAdvances, supplierOptions } from "@/lib/purchases-data";
import { param } from "@/lib/sales-base";
import { longDay, money, round2 } from "@/lib/quotation";
import { docTax, taxCodeLabel } from "@/lib/tax/doc-tax";
import { PhoneCards } from "@/components/phone-cards";

export async function generateMetadata({ params }: PageProps<"/accounts/bills/[id]">) {
  await requireFinance();
  const b = await getBill(Number((await params).id)).catch(() => null);
  return { title: `${b?.number ?? "Bill"} · Zeronix Accounts` };
}

/**
 * One bill on the document editor: to look at, with its payments; an admin changes it with Edit (updateBill), also to
 * carry out a change request (`?request=`). An expense is typed and edited in its own dialog, so it keeps a short page.
 */
export default async function BillPage({ params, searchParams }: PageProps<"/accounts/bills/[id]">) {
  const access = await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const b = await getBill(id);
  if (!b) notFound();
  const expense = b.kind === "expense";
  const live = b.payments.filter((p) => !p.voidedAt);
  const orgId = await currentOrgId();
  const [accounts, noteStock] = await Promise.all([bankAccountOptions(orgId), access.trader && b.kind === "bill" ? noteStockLines(orgId, "bill", b.id) : Promise.resolve({} as Record<number, NoteStock>)]);
  const selfAssessed = docTax(b.items.map((l) => ({ net: lineCost(l), code: l.taxCode }))).selfAssessed;
  const user = access.user;
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const requestId = Number(param(sp.request)) || 0;
  const changes = await docChangeState(expense ? "expense" : "bill", b.id, user.id);
  const notes = b.debitNotes.length ? await notesEditState("debit_note", b.id, b.status !== "void", user.id) : {};
  const noteId = Number(param(sp.note)) || 0;
  const noteRequest = requestId;
  // what an edit may touch: not void, not an opening balance, no debit notes against it
  const editable = b.status !== "void" && b.kind !== "opening" && b.debitNotes.length === 0;
  const voucher = expense ? b.payments.find((p) => !p.voidedAt) : undefined;
  const expenseEdit =
    expense && editable && isAdmin && b.items[0]
      ? {
          options: await Promise.all([supplierOptions(), orderOptions(), directInvoiceOptions(), projectOptions()]),
          edit: {
            id: b.id,
            number: b.number,
            values: {
              paidOn: b.billDate,
              category: b.category,
              supplierId: b.supplierId ? String(b.supplierId) : "",
              paidTo: b.supplierId ? "" : b.payee,
              description: b.items[0].description,
              amount: String(b.items[0].unitCost),
              taxCode: b.items[0].taxCode,
              method: (voucher?.method === "bank" ? "bank" : "cash") as "cash" | "bank",
              reference: voucher?.reference ?? "",
              orderId: b.orderId ? `o${b.orderId}` : b.invoiceId ? `i${b.invoiceId}` : b.dealId ? `p${b.dealId}` : "",
              notes: b.notes ?? "",
            },
            bankAccountId: voucher?.bankAccountId ?? null,
            request: (requestId && changes.requests.find((r) => r.id === requestId)) || null,
          },
        }
      : null;
  // a paid bill, or one whose items are in stock, can still be booked to a project or order
  const moveOptions = isAdmin && b.status !== "void" && b.kind !== "opening" ? await Promise.all([orderOptions(), directInvoiceOptions(), projectOptions()]) : null;
  const booked = b.orderId ? `o${b.orderId}` : b.invoiceId ? `i${b.invoiceId}` : b.dealId ? `p${b.dealId}` : "";
  const advances = !expense && b.status !== "void" && (b.state.balance > 0 || b.debitNotes.length > 0) && b.supplierId ? await supplierAdvances(b.supplierId) : [];

  const actions = (
    <>
      <HistoryButton revisions={changes.revisions} />
      {expenseEdit && <ExpenseDialog suppliers={expenseEdit.options[0]} orders={expenseEdit.options[1]} invoices={expenseEdit.options[2]} projects={expenseEdit.options[3]} accounts={accounts} edit={expenseEdit.edit} defaultOpen={!!expenseEdit.edit.request} />}
      {moveOptions && <MoveBillDialog billId={b.id} number={b.number} current={booked} orders={moveOptions[0]} invoices={moveOptions[1]} projects={moveOptions[2]} />}
      {editable && !isAdmin && <RequestChangeButton docType={expense ? "expense" : "bill"} docId={b.id} number={b.number} />}
      {b.debitNotes.length > 0 && advances.length > 0 && <RefundAdvanceDialog party="supplier" advances={advances} accounts={accounts} />}
      {advances.length > 0 && b.state.balance > 0 && <ApplyAdvanceDialog party="supplier" advances={advances} documents={[{ id: b.id, number: b.number, issueDate: b.billDate, balance: b.state.balance }]} />}
      {b.status !== "void" && b.state.balance > 0 && !expense && <PayBillDialog billId={b.id} number={b.number} balance={b.state.balance} billDate={b.billDate} accounts={accounts} />}
      {b.status !== "void" && b.kind === "bill" && (
        <NoteDialog
          party="supplier"
          documentId={b.id}
          number={b.number}
          documentDate={b.billDate}
          lines={b.lines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unitPrice: l.unitCost, taxCode: l.taxCode, left: l.left, isProduct: true, stock: noteStock[l.id] ?? null }))}
          vatLeft={round2(b.vatAmount - b.debitNotes.reduce((n, d) => n + d.vatAmount, 0))}
          valueLeft={round2(b.total - b.creditedTotal)}
          paid={b.state.paid}
          defaultOpen={sp.debit === "1"}
        />
      )}
      {b.status !== "void" && (expense || !live.length) && b.creditedTotal === 0 && (isAdmin ? <VoidBillButton billId={b.id} number={b.number} expense={expense} /> : <AskVoidButton docType={expense ? "expense" : "bill"} docId={b.id} number={b.number} />)}
    </>
  );
  const notices = (
    <>
      <ChangeRequestStrip requests={changes.requests} isAdmin={isAdmin} number={b.number} editPath={editable ? (expense ? `/accounts/bills/${b.id}` : `/accounts/bills/${b.id}?edit=1`) : null} />
      {b.debitNotes.map((n) => {
        const ns = notes[n.id];
        return ns?.requests.length ? <ChangeRequestStrip key={n.id} requests={ns.requests} isAdmin={isAdmin} number={n.number} editPath={ns.editable ? `/accounts/bills/${b.id}?note=${n.id}` : null} /> : null;
      })}
      {b.status === "void" && <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">Voided: {b.voidReason}</p>}
    </>
  );
  const more = (
    <>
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
              <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/payment-voucher/${p.id}`} target="_blank" />} aria-label="Print the payment voucher" title="Payment voucher">
                <Printer />
              </Button>
              {!p.voidedAt && !expense && <RemoveAllocationButton party="supplier" allocationId={p.allocationId} number={p.number} documentNumber={b.number} />}
              {!p.voidedAt && !expense && (isAdmin ? <VoidSupplierPaymentButton paymentId={p.id} number={p.number} /> : <AskVoidButton docType="supplier_payment" docId={p.id} number={p.number} compact />)}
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
                {notes[d.id] && <HistoryButton revisions={notes[d.id].revisions} />}
                {notes[d.id]?.editable && isAdmin && (
                  <NoteEditDialog
                    party="supplier"
                    note={{ id: d.id, number: d.number, issueDate: d.issueDate, eventDate: notes[d.id].eventDate, reason: d.reason, supplierRef: notes[d.id].supplierRef, total: d.total, lines: notes[d.id].lines }}
                    request={noteId === d.id ? (notes[d.id].requests.find((r) => r.id === noteRequest) ?? null) : null}
                    defaultOpen={noteId === d.id && notes[d.id].requests.some((r) => r.id === noteRequest)}
                  />
                )}
                {notes[d.id]?.editable && !isAdmin && <RequestChangeButton compact docType="debit_note" docId={d.id} number={d.number} />}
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
        {b.order && (
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">For order</span>
            <Link href={`/accounts/orders/${b.order.id}`} className="truncate font-mono hover:underline">
              {b.order.number} · {b.order.companyName}
            </Link>
          </div>
        )}
        {b.invoice && (
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">For invoice</span>
            <Link href={`/accounts/invoices/${b.invoice.id}`} className="truncate font-mono hover:underline">
              {b.invoice.number} · {b.invoice.customerName}
            </Link>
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
      {!expense && <BillScans access={access} type="bill" id={b.id} label={b.number} />}
      {access.accountant && (
        <LedgerEntries
          refs={[{ sourceType: expense ? "expense" : "bill", sourceId: b.id }, ...b.payments.map((p) => ({ sourceType: "supplier_payment", sourceId: p.id })), ...b.payments.map((p) => ({ sourceType: "supplier_allocation", sourceId: p.allocationId }))]}
        />
      )}
    </>
  );

  if (!expense) {
    const itemIds = b.items.map((l) => l.itemId).filter((x): x is number => !!x);
    const canEdit = editable && isAdmin;
    const [request, items] = await Promise.all([canEdit ? requestOf(requestId, "bill", id) : null, itemIds.length ? db.select().from(schema.items).where(inArray(schema.items.id, itemIds)) : []]);
    const byId = new Map(items.map((i) => [i.id, i]));
    // the VAT was typed over the worked-out figure when the two differ
    const worked = docTax(b.items.map((l) => ({ net: lineCost(l), code: l.taxCode }))).vat;
    const opening = b.kind === "opening";
    const initial = blankDoc("bill", {
      opening,
      supplierId: b.supplierId ? String(b.supplierId) : "",
      supplierRef: b.supplierRef,
      date: b.billDate,
      termsDays: b.termsDays,
      category: b.category,
      sale: booked,
      vatOverride: !opening && Math.abs(worked - b.vatAmount) > 0.001 ? String(b.vatAmount) : "",
      roundOff: b.roundOff ? String(b.roundOff) : "",
      notes: b.notes,
      freeLines: b.items.some((l) => !(l.unitCost > 0)),
      lines: linesFrom(
        b.items.map((l) => {
          const it = l.itemId ? byId.get(l.itemId) : null;
          return { ...l, unitPrice: l.unitCost, itemSku: it && !it.oneOff ? it.sku : null, stock: it ? { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit, avgCost: it.avgCost, reorderLevel: it.reorderLevel } : null };
        }),
      ),
    });
    const props = await editorProps(access, {
      base: "/accounts",
      initial,
      searchParams: sp,
      edit: { id, number: b.number, customerLocked: false, note: null, request },
      own: {
        supplier: b.supplierId ? { id: b.supplierId, name: b.payee, termsDays: b.termsDays } : undefined,
        order: b.order ? { id: b.order.id, number: b.order.number, companyName: b.order.companyName } : undefined,
        invoice: b.invoice ? { id: b.invoice.id, number: b.invoice.number, companyName: b.invoice.customerName } : undefined,
      },
      view: {
        badge: <InvoiceStateBadge state={b.state} />,
        about: (
          <>
            {billKindLabel(b.kind)} ·{" "}
            {b.supplierId ? (
              <Link href={`/accounts/suppliers/${b.supplierId}`} className="hover:text-foreground hover:underline">
                {b.payee}
              </Link>
            ) : (
              b.payee
            )}
          </>
        ),
        actions,
        notices,
        money: [
          ...(b.creditedTotal > 0 ? [["On debit notes", money(b.creditedTotal)] as const] : []),
          [`Paid (${live.length})`, money(b.state.paid)],
          ["Still to pay", money(b.state.balance)],
          ["Due", `${longDay(b.dueDate)} · ${termsLabel(b.termsDays)}`],
        ],
        more,
        totals: { subtotal: b.subtotal, vat: b.vatAmount, total: b.total },
        paper: null,
        canEdit,
        locked: b.status === "void" ? "Voided" : opening ? "Opening balance" : b.debitNotes.length ? "It has a debit note, so it stays as it is" : "Saved: only an admin can change it",
        preview: false,
      },
    });
    return <DocEditor {...props} />;
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback="/accounts/expenses" />
        <h1 className="font-mono text-lg font-semibold tracking-tight">{b.number}</h1>
        <InvoiceStateBadge state={b.state} />
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {billKindLabel(b.kind)} ·{" "}
          {b.supplierId ? (
            <Link href={`/accounts/suppliers/${b.supplierId}`} className="hover:text-foreground hover:underline">
              {b.payee}
            </Link>
          ) : (
            b.payee
          )}
          {b.supplierRef ? ` · their no. ${b.supplierRef}` : ""}
        </span>
        {actions}
      </div>
      {notices}
      <StatStrip
        items={[
          { label: "Total with VAT", value: money(b.total), hint: b.creditedTotal > 0 ? `${money(b.creditedTotal)} on debit notes` : `${money(b.subtotal)} + VAT ${money(b.vatAmount)}` },
          { label: "Paid", value: money(b.state.paid), hint: `${live.length} payment${live.length === 1 ? "" : "s"}` },
          { label: "Still to pay", value: money(b.state.balance), hint: b.state.label },
          { label: "Paid on", value: longDay(b.dueDate), hint: categoryLabel(b.category) },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-x-auto rounded-xl border bg-card">
          <PhoneCards><table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 text-left font-medium">Item</th>
                <th className="px-3 py-2 text-left font-medium">VAT</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Unit cost</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {b.items.map((l) => (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="px-3 py-1.5">
                    {l.description}
                    {l.category && <span className="ml-2 text-xs text-muted-foreground">{categoryLabel(l.category)}</span>}
                  </td>
                  <td className="px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{taxCodeLabel(l.taxCode)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{l.qty}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{money(l.unitCost)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{money(lineCost(l))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-xs">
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
              <tr>
                <td colSpan={4} className="px-3 py-1 text-right font-medium">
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

        <aside className="grid gap-3">{more}</aside>
      </div>
    </div>
  );
}
