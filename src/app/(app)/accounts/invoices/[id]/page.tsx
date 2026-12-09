import { inArray } from "drizzle-orm";
import { FileMinus, Plus, ReceiptText, Truck } from "lucide-react";
import { AskVoidButton } from "@/components/ask-void";
import { ChangeRequestStrip, HistoryButton, NoteEditDialog, RequestChangeButton } from "@/components/doc-change-ui";
import { docChangeState, notesEditState } from "@/lib/doc-edit";
import Link from "next/link";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, linesFrom } from "@/components/doc-editor/state";
import { notFound } from "next/navigation";
import { FileTable, UploadDialog } from "@/components/files-ui";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ApplyAdvanceDialog, RefundAdvanceDialog, RemoveAllocationButton } from "@/components/allocation-ui";
import { NoteDialog } from "@/components/note-ui";
import { CancelInvoiceButton, RecordPaymentDialog, VoidPaymentButton } from "@/components/order-ui";
import { SalesDocument } from "@/components/sales-document";
import { Button } from "@/components/ui/button";
import { customerAdvances, getInvoice } from "@/lib/accounts-data";
import { requireFinance } from "@/lib/auth/session";
import { LedgerEntries } from "@/components/ledger-entries";
import { financeViewerOf } from "@/lib/auth/visibility";
import { invoiceDoc } from "@/lib/doc-views";
import { bankAccountOptions } from "@/lib/ledger/data";
import { noteStockLines, type NoteStock } from "@/lib/inventory/data";
import { soldCostOf } from "@/lib/ledger/documents";
import { currentOrgId, withOrg } from "@/lib/org";
import { listFiles } from "@/lib/files-data";
import { methodLabel, termsLabel } from "@/lib/invoicing";
import { invoiceCosts, orderCosts } from "@/lib/purchases-data";
import { longDay, money, round2 } from "@/lib/quotation";
import { CostStateChip, SaleCostLines } from "@/components/sale-cost-ui";
import { saleCostOf } from "@/lib/sale-cost";
import { brandFor } from "@/lib/seller";
import { quoteBrand } from "@/lib/quote-view";
import { db, schema } from "@/db";
import { editorProps, idParam, requestOf } from "@/lib/editor-props";
import { param } from "@/lib/sales-base";
import { invoiceDealOf } from "@/lib/invoice-deal";

export async function generateMetadata({ params }: PageProps<"/accounts/invoices/[id]">) {
  const inv = await getInvoice(Number((await params).id)).catch(() => null);
  return { title: `${inv?.number ?? "Invoice"} · Zeronix Accounts` };
}

/**
 * One tax invoice on the document editor: to look at, with its payments, costs and files; an admin changes it with Edit
 * (updateInvoice). `?request=` carries out a change request. Others ask instead.
 */
export default async function InvoicePage({ params, searchParams }: PageProps<"/accounts/invoices/[id]">) {
  const access = await requireFinance();
  const { user, apps } = access;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const inv = await getInvoice(id);
  if (!inv) notFound();
  const canFiles = apps.includes("files");
  const opening = inv.kind === "opening";
  const orgId = await currentOrgId();
  const isAdmin = user.role === "admin";
  const editable = inv.status !== "cancelled" && !opening;
  const [brand, doc, files, advances, costs, saleCost, accounts, soldCost, noteStock, changes, deal] = await Promise.all([
    quoteBrand().then((b) => brandFor(b, inv.sellerSnapshot)),
    invoiceDoc(inv),
    canFiles ? listFiles(financeViewerOf(access), { relatedType: "invoice", relatedId: inv.id, finance: true }) : Promise.resolve([]),
    (inv.status !== "cancelled" && inv.state.balance > 0) || inv.credits.length > 0 ? customerAdvances(inv.companyId) : Promise.resolve([]),
    opening ? Promise.resolve(null) : inv.orderId ? orderCosts(inv.orderId) : invoiceCosts(inv.id),
    opening ? Promise.resolve(null) : saleCostOf(inv.id),
    bankAccountOptions(orgId),
    opening ? Promise.resolve(0) : withOrg(orgId, (tx) => soldCostOf(tx, orgId, inv.id)),
    opening || !access.trader ? Promise.resolve({}) : noteStockLines(orgId, "invoice", inv.id),
    docChangeState("invoice", inv.id, user.id),
    invoiceDealOf(inv.dealId),
  ]);
  const sp = await searchParams;
  const notes = inv.credits.length ? await notesEditState("credit_note", inv.id, inv.status !== "cancelled", user.id) : {};
  const noteId = Number(sp.note) || 0;
  const noteRequest = Number(sp.request) || 0;
  const s = inv.state;
  const itemIds = inv.items.map((l) => l.itemId).filter((x): x is number => !!x);
  const [request, skus] = await Promise.all([isAdmin && editable ? requestOf(idParam(sp.request), "invoice", id) : null, itemIds.length ? db.select({ id: schema.items.id, sku: schema.items.sku, oneOff: schema.items.oneOff }).from(schema.items).where(inArray(schema.items.id, itemIds)) : []]);
  const sku = new Map(skus.map((x) => [x.id, x.oneOff ? "One-off" : x.sku]));
  const live = inv.payments.filter((p) => !p.voidedAt);

  const initial = blankDoc("invoice", {
    company: { id: inv.companyId, name: inv.customerName, phone: inv.companyPhone },
    address: inv.customerAddress,
    trn: inv.customerTrn,
    deal,
    kind: deal?.kind ?? "product",
    date: inv.issueDate,
    supplyDate: inv.supplyDate !== inv.issueDate ? inv.supplyDate : "",
    termsDays: inv.termsDays,
    vatPct: inv.vatPct,
    customerRef: inv.customerRef,
    invoiceNote: inv.notes,
    invoiceTerms: inv.terms,
    // an opening balance has no lines here: the tax invoice itself is in Zoho
    lines: linesFrom(inv.items.length ? inv.items.map((l) => ({ ...l, cost: l.estCost, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null })) : [{ description: "Opening balance", qty: 1, unitPrice: inv.total, taxCode: "OS", lineKind: "service" }]),
  });

  const actions = (
    <>
      <HistoryButton revisions={changes.revisions} />
      {!opening && inv.status !== "cancelled" && (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/print/invoice/${inv.id}?doc=delivery`} target="_blank" />} title="With or without our header: choose on the print page">
          <Truck /> Delivery note
        </Button>
      )}
      {editable && !isAdmin && <RequestChangeButton docType="invoice" docId={inv.id} number={inv.number} />}
      {inv.credits.length > 0 && advances.length > 0 && <RefundAdvanceDialog party="customer" advances={advances} accounts={accounts} />}
      {advances.length > 0 && inv.status !== "cancelled" && s.balance > 0 && <ApplyAdvanceDialog party="customer" advances={advances} documents={[{ id: inv.id, number: inv.number, issueDate: inv.issueDate, balance: s.balance }]} />}
      {inv.status !== "cancelled" && s.balance > 0 && <RecordPaymentDialog invoiceId={inv.id} invoiceNumber={inv.number} balance={s.balance} issueDate={inv.issueDate} accounts={accounts} />}
      {inv.status !== "cancelled" && !opening && (
        <NoteDialog
          party="customer"
          documentId={inv.id}
          number={inv.number}
          documentDate={inv.issueDate}
          lines={inv.lines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unitPrice: l.unitPrice, taxCode: l.taxCode, left: l.left, isProduct: l.lineKind === "product", stock: (noteStock as Record<number, NoteStock>)[l.id] ?? null }))}
          vatLeft={round2(inv.vatAmount - inv.credits.reduce((n, c) => n + c.vatAmount, 0))}
          valueLeft={round2(inv.total - inv.creditedTotal)}
          paid={s.paid}
          soldCost={soldCost}
          defaultOpen={sp.credit === "1"}
        />
      )}
      {inv.status !== "cancelled" && (isAdmin ? <CancelInvoiceButton invoiceId={inv.id} number={inv.number} opening={opening} /> : <AskVoidButton docType="invoice" docId={inv.id} number={inv.number} />)}
    </>
  );
  const notices = (
    <>
      <ChangeRequestStrip requests={changes.requests} isAdmin={isAdmin} number={inv.number} editPath={editable ? `/accounts/invoices/${inv.id}?edit=1` : null} />
      {inv.credits.map((n) => {
        const ns = notes[n.id];
        return ns?.requests.length ? <ChangeRequestStrip key={n.id} requests={ns.requests} isAdmin={isAdmin} number={n.number} editPath={ns.editable ? `/accounts/invoices/${inv.id}?note=${n.id}` : null} /> : null;
      })}
      {advances.length > 0 && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {inv.customerName} has {money(advances.reduce((n, a) => n + a.left, 0))} paid in advance. {s.balance > 0 && inv.status !== "cancelled" ? "Use Apply advance to set it against this invoice" : "Set it against another invoice"}{inv.credits.length > 0 ? ", or use Refund to hand it back." : "."}
        </p>
      )}
      {inv.status === "cancelled" && !opening && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm">
          Cancelled by credit note. {inv.orderId ? "Issue a corrected invoice from the order (Orders › To invoice)." : "Make a new invoice if it needs correcting."}
        </p>
      )}
      {opening && <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">Opening balance carried over from Zoho: the tax invoice itself is in Zoho. It counts in what the customer owes, not in this year&apos;s sales or VAT.</p>}
    </>
  );
  const more = (
    <>
      <section className="rounded-xl border bg-card">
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
                  {p.paymentVoided && <span className="text-xs text-red-700 dark:text-red-400">Voided: {p.voidReason}</span>}
                  {p.voidedAt && !p.paymentVoided && <span className="text-xs text-muted-foreground">Taken off, kept as an advance</span>}
                </div>
                <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/receipt/${p.id}`} target="_blank" />} aria-label={`Receipt ${p.number}`} title="Receipt voucher">
                  <ReceiptText />
                </Button>
                {!p.voidedAt && <RemoveAllocationButton party="customer" allocationId={p.allocationId} number={p.number} documentNumber={inv.number} />}
                {!p.paymentVoided && !p.voidedAt && (isAdmin ? <VoidPaymentButton paymentId={p.id} number={p.number} /> : <AskVoidButton docType="receipt" docId={p.id} number={p.number} compact />)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-4 text-sm text-muted-foreground">No payment yet.</p>
        )}
      </section>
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
                {notes[c.id] && <HistoryButton revisions={notes[c.id].revisions} />}
                {notes[c.id]?.editable && isAdmin && (
                  <NoteEditDialog
                    party="customer"
                    note={{ id: c.id, number: c.number, issueDate: c.issueDate, eventDate: notes[c.id].eventDate, reason: c.reason, supplierRef: notes[c.id].supplierRef, total: c.total, lines: notes[c.id].lines }}
                    request={noteId === c.id ? (notes[c.id].requests.find((r) => r.id === noteRequest) ?? null) : null}
                    defaultOpen={noteId === c.id && notes[c.id].requests.some((r) => r.id === noteRequest)}
                  />
                )}
                {notes[c.id]?.editable && !isAdmin && <RequestChangeButton compact docType="credit_note" docId={c.id} number={c.number} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {costs && (
        <section className="rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-3 py-1.5">
            <h2 className="text-sm font-medium">What it cost</h2>
            {saleCost && <CostStateChip state={saleCost.state} />}
            {inv.status !== "cancelled" && (
              <Button variant="ghost" size="xs" className="ml-auto" nativeButton={false} render={<Link href={inv.orderId ? `/accounts/bills/new?order=${inv.orderId}` : `/accounts/bills/new?invoice=${inv.id}`} />}>
                <Plus /> Add bill
              </Button>
            )}
          </div>
          {costs.bills.length > 0 && (
            <ul className="divide-y border-b text-sm">
              {costs.bills.map((b) => (
                <li key={b.id} className="flex justify-between gap-2 px-3 py-1.5">
                  <Link href={`/accounts/bills/${b.id}`} className="truncate text-xs hover:underline">
                    <span className="font-mono">{b.number}</span> · {b.payee}
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums" title="The whole bill before VAT; only what this sale used counts below">
                    {money(round2(b.subtotal - b.creditedNet))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="px-3 py-2 text-sm">{saleCost ? <SaleCostLines cost={saleCost} /> : <p className="text-xs text-muted-foreground">Cancelled: no cost is counted.</p>}</div>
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
          <FileTable rows={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))} meId={user.id} isAdmin={user.role === "admin"} showFolder={false} empty="No files." />
        </section>
      )}
      {access.accountant && (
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
        Issued by {inv.author?.name ?? "-"}. {isAdmin ? "Edit corrects it under the same number; a credit note gives back part of it." : "Only an admin can edit it: use Request a change. A credit note gives back part of it."}
      </p>
    </>
  );

  const props = await editorProps(access, {
    base: "/accounts",
    initial,
    searchParams: sp,
    edit: { id, number: inv.number, customerLocked: !!inv.orderId || !!inv.quoteId, note: null, request },
    printed: { number: inv.number, createdAt: inv.createdAt, preparedBy: inv.author?.name ?? "", seller: inv.sellerSnapshot },
    view: {
      badge: <InvoiceStateBadge state={s} />,
      about: (
        <>
          <Link href={`/accounts/customers/${inv.companyId}`} className="hover:text-foreground hover:underline">
            {inv.customerName}
          </Link>
          {inv.order && (
            <>
              {" · "}
              <Link href={`/accounts/orders/${inv.order.id}`} className="hover:text-foreground hover:underline">
                order {inv.order.number}
              </Link>
            </>
          )}
          {deal && (
            <>
              {" · "}
              <Link href={deal.kind === "project" ? `/accounts/projects/${deal.id}` : `/crm/deals/${deal.id}`} className="hover:text-foreground hover:underline" title={deal.title}>
                {deal.projectNumber ? `${deal.projectNumber} · ` : ""}
                {deal.title}
              </Link>
            </>
          )}
        </>
      ),
      actions,
      notices,
      money: [
        ...(inv.creditedTotal > 0 ? [["Credited", money(inv.creditedTotal)] as const] : []),
        [`Paid (${live.length})`, money(s.paid)],
        ["Still owed", money(s.balance)],
        ["Due", `${longDay(inv.dueDate)} · ${termsLabel(inv.termsDays)}`],
      ],
      more,
      realProfit: true,
      totals: { subtotal: inv.subtotal, vat: inv.vatAmount, total: inv.total },
      paper: opening ? null : <SalesDocument d={doc} brand={brand} />,
      canEdit: editable && isAdmin,
      locked: editable ? "Issued: only an admin can change it" : opening ? "Opening balance" : "Cancelled",
      preview: param(sp.view) === "preview",
    },
  });
  return <DocEditor {...props} />;
}
