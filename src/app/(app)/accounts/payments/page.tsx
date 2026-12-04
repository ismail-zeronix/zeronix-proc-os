import { ReceiptText, Wallet } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { ChangeRequestStrip, ReceiptEditDialog, RequestChangeButton, type ReceiptForEdit } from "@/components/doc-change-ui";
import { Button } from "@/components/ui/button";
import { db, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import { pendingRequestsOfType } from "@/lib/doc-edit";
import { bankAccountOptions } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { param } from "@/lib/sales-base";
import { listPayments, paymentTotals } from "@/lib/accounts-data";
import { requireFinance } from "@/lib/auth/session";
import { methodLabel } from "@/lib/invoicing";
import { readList } from "@/lib/list-params";
import { longDay, money } from "@/lib/quotation";

export const metadata = { title: "Payments received · Zeronix Accounts" };

const PATH = "/accounts/payments";

const forEdit = (p: { id: number; number: string; paidOn: string; amount: number; method: string; bankAccountId: number | null; reference: string; notes: string }): ReceiptForEdit => ({ id: p.id, number: p.number, paidOn: p.paidOn, amount: p.amount, method: p.method === "cash" ? "cash" : "bank", bankAccountId: p.bankAccountId, reference: p.reference, notes: p.notes });

/**
 * Every receipt, newest first. Voided ones stay on the list, crossed out. An admin edits a receipt from its row
 * (`?edit=` opens one, with `&request=` the change request it carries out); anyone else asks for a change.
 */
export default async function PaymentsPage({ searchParams }: PageProps<"/accounts/payments">) {
  const { user } = await requireFinance();
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const list = readList(sp, ["date", "amount", "number", "customer"], { sort: "date", dir: "desc" });
  const orgId = await currentOrgId();
  const editId = isAdmin ? Number(param(sp.edit)) || 0 : 0;
  const requestId = Number(param(sp.request)) || 0;
  const c = schema.changeRequests;
  const [rows, t, accounts, requests, [editing], [request]] = await Promise.all([
    listPayments({ limit: list.size, offset: list.offset, q: list.q, sort: list.sort as "date", dir: list.dir }),
    paymentTotals(list.q),
    bankAccountOptions(orgId),
    pendingRequestsOfType("receipt", user.id),
    editId ? db.select().from(schema.payments).where(eq(schema.payments.id, editId)) : Promise.resolve([]),
    editId && requestId
      ? db.select({ id: c.id, note: c.note, byName: schema.users.name }).from(c).leftJoin(schema.users, eq(schema.users.id, c.requestedBy)).where(and(eq(c.id, requestId), eq(c.docType, "receipt"), eq(c.docId, editId), eq(c.status, "pending")))
      : Promise.resolve([]),
  ]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Payments received" meta={`${t.live} received · cash ${money(t.cash)} · bank ${money(t.bank)}`}>
        <ListSearch placeholder="Search receipt, customer, reference" />
        <Button size="sm" nativeButton={false} render={<Link href="/accounts/payments/new" />}>
          <Wallet /> New receipt
        </Button>
      </PageToolbar>
      {editing && !editing.voidedAt && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="flex-1">Editing receipt {editing.number}.</span>
          <ReceiptEditDialog key={`${editing.id}-${request?.id ?? 0}`} receipt={forEdit(editing)} accounts={accounts} request={request ?? null} defaultOpen compact={false} />
        </div>
      )}
      {requests.map((r) => (
        <ChangeRequestStrip key={r.id} requests={[{ ...r, note: `${r.docNumber}: ${r.note}` }]} isAdmin={isAdmin} number={r.docNumber} editPath={`/accounts/payments?edit=${r.docId}`} />
      ))}
      <DataTable
        noun="receipt"
        total={t.n}
        acrossPages={false}
        actions={<ExportActions list="receipts" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={t.n} />}
        empty="No payments yet. Press New receipt, or record one from an invoice."
        columns={[
          { label: head("Receipt", "date") },
          { label: head("Customer", "customer") },
          { label: "Invoice", className: "hidden sm:table-cell" },
          { label: "Paid by", className: "hidden md:table-cell" },
          { label: head("Amount", "amount", "right"), className: "text-right" },
          { label: <span className="sr-only">Receipt</span>, className: "w-20" },
        ]}
        rows={rows.map((p) => ({
          id: p.id,
          href: `/print/receipt/${p.id}`,
          cells: [
            <>
              <span className={`font-mono text-sm ${p.voidedAt ? "text-muted-foreground line-through" : "font-medium"}`}>{p.number}</span>
              <div className="text-xs text-muted-foreground">
                {longDay(p.paidOn)}
                {p.voidedAt ? " · voided" : ""}
              </div>
            </>,
            <Link key="c" href={`/accounts/customers/${p.companyId}`} title={p.customerName} className="block max-w-64 truncate font-medium hover:underline">
              {p.customerName}
            </Link>,
            <div key="d">
              <span className="flex flex-wrap gap-x-2">
                {p.documents.map((d) => (
                  <Link key={d.id} href={`/accounts/invoices/${d.id}`} className="font-mono text-xs hover:underline" title={money(d.amount)}>
                    {d.number}
                  </Link>
                ))}
              </span>
              {p.advance > 0 && <span className="text-xs text-muted-foreground">Advance {money(p.advance)}</span>}
            </div>,
            <span key="m" className="text-xs">
              {methodLabel(p.method)}
              {p.reference && <div className="text-muted-foreground">{p.reference}</div>}
            </span>,
            <span key="a" className={`tabular-nums ${p.voidedAt ? "text-muted-foreground line-through" : "font-medium"}`}>
              {money(p.amount)}
            </span>,
            <span key="r" className="flex justify-end">
              {!p.voidedAt && (isAdmin ? <ReceiptEditDialog receipt={forEdit(p)} accounts={accounts} /> : <RequestChangeButton docType="receipt" docId={p.id} number={p.number} compact />)}
              <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={`/print/receipt/${p.id}`} target="_blank" />} aria-label={`Receipt ${p.number}`} title="Receipt voucher">
                <ReceiptText />
              </Button>
            </span>,
          ],
        }))}
      />
    </div>
  );
}
