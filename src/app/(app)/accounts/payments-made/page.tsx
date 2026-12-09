import { Printer, Wallet } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { VoidSupplierPaymentButton } from "@/components/purchases-ui";
import { AskVoidButton } from "@/components/ask-void";
import { ChangeRequestStrip, ReceiptEditDialog, RequestChangeButton, type ReceiptForEdit } from "@/components/doc-change-ui";
import { Button } from "@/components/ui/button";
import { db, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import { pendingRequestsOfType } from "@/lib/doc-edit";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { param } from "@/lib/sales-base";
import { requireFinance } from "@/lib/auth/session";
import { methodLabel } from "@/lib/invoicing";
import { readList } from "@/lib/list-params";
import { categoryLabel } from "@/lib/purchases";
import { listSupplierPayments, voucherTotals } from "@/lib/purchases-data";
import { longDay, money } from "@/lib/quotation";

export const metadata = { title: "Payments made · Zeronix Accounts" };

const PATH = "/accounts/payments-made";

const forEdit = (p: { id: number; number: string; paidOn: string; amount: number; method: string; bankAccountId: number | null; reference: string; notes: string }): ReceiptForEdit => ({ id: p.id, number: p.number, paidOn: p.paidOn, amount: p.amount, method: p.method === "cash" ? "cash" : "bank", bankAccountId: p.bankAccountId, reference: p.reference, notes: p.notes });

/**
 * Every payment voucher: supplier bills and expenses paid, newest first. An admin edits a payment from its row
 * (`?edit=` opens one, `&request=` with the change request it carries out); an expense's payment is edited with the expense.
 */
export default async function PaymentsMadePage({ searchParams }: PageProps<"/accounts/payments-made">) {
  const { user } = await requireFinance();
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const list = readList(sp, ["date", "amount", "number"], { sort: "date", dir: "desc" });
  const orgId = await currentOrgId();
  const editId = isAdmin ? Number(param(sp.edit)) || 0 : 0;
  const requestId = Number(param(sp.request)) || 0;
  const c = schema.changeRequests;
  const [rows, t, accounts, requests, [editing], [request]] = await Promise.all([
    listSupplierPayments({ limit: list.size, offset: list.offset, q: list.q, sort: list.sort as "date", dir: list.dir }),
    voucherTotals(list.q),
    bankAccountOptions(orgId),
    pendingRequestsOfType("supplier_payment", user.id),
    editId ? db.select().from(schema.supplierPayments).where(eq(schema.supplierPayments.id, editId)) : Promise.resolve([]),
    editId && requestId
      ? db.select({ id: c.id, note: c.note, byName: schema.users.name }).from(c).leftJoin(schema.users, eq(schema.users.id, c.requestedBy)).where(and(eq(c.id, requestId), eq(c.docType, "supplier_payment"), eq(c.docId, editId), eq(c.status, "pending")))
      : Promise.resolve([]),
  ]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Payments made" meta={`${money(t.thisMonth)} paid out this month`}>
        <ListSearch placeholder="Search voucher, supplier, reference" />
        <Button size="sm" nativeButton={false} render={<Link href="/accounts/payments-made/new" />}>
          <Wallet /> New voucher
        </Button>
      </PageToolbar>
      {editing && !editing.voidedAt && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="flex-1">Editing payment {editing.number}.</span>
          <ReceiptEditDialog key={`${editing.id}-${request?.id ?? 0}`} party="supplier" receipt={forEdit(editing)} accounts={accounts} request={request ?? null} defaultOpen compact={false} />
        </div>
      )}
      {requests.map((r) => (
        <ChangeRequestStrip key={r.id} requests={[{ ...r, note: `${r.docNumber}: ${r.note}` }]} isAdmin={isAdmin} number={r.docNumber} editPath={`/accounts/payments-made?edit=${r.docId}`} />
      ))}
      <DataTable
        noun="voucher"
        total={t.n}
        acrossPages={false}
        actions={<ExportActions list="vouchers" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={t.n} />}
        empty="No payments made yet. Press New voucher, pay a bill from its page, or record an expense."
        columns={[
          { label: head("Voucher", "date") },
          { label: "Paid to" },
          { label: "For", className: "hidden md:table-cell" },
          { label: "Method", className: "hidden sm:table-cell" },
          { label: head("Amount", "amount", "right"), className: "text-right" },
          { label: <span className="sr-only">Actions</span>, className: "w-20 text-right" },
        ]}
        rows={rows.map((p) => ({
          id: p.id,
          href: `/print/payment-voucher/${p.id}`,
          cells: [
            <>
              <span className={`font-mono text-sm font-medium ${p.voidedAt ? "text-muted-foreground line-through" : ""}`}>{p.number}</span>
              <div className="text-xs text-muted-foreground">{longDay(p.paidOn)}</div>
            </>,
            <div key="w" className="max-w-64">
              <div className="truncate font-medium" title={p.payee}>{p.payee}</div>
              {p.voidedAt && <div className="truncate text-xs text-destructive">Void: {p.voidReason}</div>}
            </div>,
            <div key="f" className="text-xs">
              <span className="flex flex-wrap gap-x-2">
                {p.documents.map((d) => (
                  <Link key={d.id} href={`/accounts/bills/${d.id}`} className="font-mono hover:underline" title={money(d.amount)}>
                    {d.number}
                  </Link>
                ))}
              </span>
              <div className="text-muted-foreground">
                {p.documents.length === 1 ? (p.documents[0].kind === "expense" ? categoryLabel(p.documents[0].category) : p.documents[0].supplierRef ? `their no. ${p.documents[0].supplierRef}` : "") : ""}
                {p.advance > 0 ? `Advance ${money(p.advance)}` : ""}
              </div>
            </div>,
            <span key="m" className="text-xs">
              {methodLabel(p.method)}
              {p.reference && <div className="text-muted-foreground">{p.reference}</div>}
            </span>,
            <span key="a" className="font-medium tabular-nums">
              {money(p.amount)}
            </span>,
            <span key="b" className="whitespace-nowrap">
              <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/payment-voucher/${p.id}`} target="_blank" />} aria-label="Print the payment voucher" title="Payment voucher">
                <Printer />
              </Button>
              {!p.voidedAt && !p.isExpense && (isAdmin ? <ReceiptEditDialog party="supplier" receipt={forEdit(p)} accounts={accounts} /> : <RequestChangeButton docType="supplier_payment" docId={p.id} number={p.number} compact />)}
              {!p.voidedAt && !p.isExpense && (isAdmin ? <VoidSupplierPaymentButton paymentId={p.id} number={p.number} /> : <AskVoidButton docType="supplier_payment" docId={p.id} number={p.number} compact />)}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
