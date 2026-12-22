import { PeekLink } from "@/components/peek-link";
import { ReceiptText, Wallet } from "lucide-react";
import Link from "next/link";
import { EditPaymentDialog } from "@/components/corrections-ui";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Button } from "@/components/ui/button";
import { listPayments, paymentTotals } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { methodLabel } from "@/lib/invoicing";
import { paymentsToEdit } from "@/lib/corrections-data";
import { bankAccountOptions } from "@/lib/ledger/data";
import { readList } from "@/lib/list-params";
import { longDay } from "@/lib/quotation";
import { companyMoney, currentOrgId } from "@/lib/org";

export const metadata = { title: "Payments received" };

const PATH = "/payments-in";

/** Every receipt, newest first. Voided ones stay on the list, crossed out. */
export default async function PaymentsPage({ searchParams }: PageProps<"/payments-in">) {
  const access = await requirePage("receipts.see");
  const { money } = await companyMoney();
  // a salesperson who sees only their own customers sees only their payments
  const v = viewerOf(access);
  const sp = await searchParams;
  const list = readList(sp, ["date", "amount", "number", "customer"], { sort: "date", dir: "desc" });
  const [rows, t] = await Promise.all([listPayments({ limit: list.size, offset: list.offset, q: list.q, sort: list.sort as "date", dir: list.dir, v }), paymentTotals(list.q, v)]);
  const [accounts, toEdit] = can(access, "receipts.edit") ? await Promise.all([currentOrgId().then(bankAccountOptions), paymentsToEdit("customer", rows.filter((p) => !p.voidedAt).map((p) => p.id))]) : [[], null];
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Payments received" meta={`${t.live} received · cash ${money(t.cash)} · bank ${money(t.bank)}${t.cheque ? ` · cheques ${money(t.cheque)}` : ""}`}>
        <ListSearch placeholder="Search receipt, customer, reference" />
        {can(access, "receipts.make") && (
          <Button size="sm" nativeButton={false} render={<Link href="/payments-in/new" />}>
            <Wallet /> New receipt
          </Button>
        )}
      </PageToolbar>
      <DataTable list="payments-in"
        noun="receipt"
        total={t.n}
        acrossPages={false}
        selectable={can(access, "receipts.export")}
        actions={<ExportActions list="receipts" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={t.n} />}
        empty="No payments yet. Press New receipt, or record one from an invoice."
        columns={[
          { name: "Receipt", label: head("Receipt", "date") },
          { name: "Customer", label: head("Customer", "customer") },
          { label: "Invoice", className: "hidden sm:table-cell" },
          { label: "Paid by", className: "hidden md:table-cell" },
          { name: "Amount", label: head("Amount", "amount", "right"), className: "text-right" },
          { label: <span className="sr-only">Actions</span>, className: "w-20 text-right" },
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
            <PeekLink kind="contact" id={p.companyId} key="c" href={`/customers/${p.companyId}`} title={p.customerName} className="block max-w-64 truncate font-medium hover:underline">
              {p.customerName}
            </PeekLink>,
            <div key="d">
              <span className="flex flex-wrap gap-x-2">
                {p.documents.map((d) => (
                  <PeekLink kind="invoice" id={d.id} key={d.id} href={`/invoices/${d.id}`} className="font-mono text-xs hover:underline" title={money(d.amount)}>
                    {d.number}
                  </PeekLink>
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
            <span key="r" className="whitespace-nowrap">
              {toEdit?.has(p.id) && <EditPaymentDialog party="customer" payment={toEdit.get(p.id)!} accounts={accounts} />}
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
