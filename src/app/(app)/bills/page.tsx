import { PeekLink } from "@/components/peek-link";
import { FilePlus2, History } from "lucide-react";
import { DraftsMenu } from "@/components/documents/drafts-menu";
import { listDrafts } from "@/lib/drafts";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { readList } from "@/lib/list-params";
import { categoryLabel } from "@/lib/purchases";
import { BILL_SORT_KEYS, billPage } from "@/lib/purchases-data";
import { longDay } from "@/lib/quotation";
import { can } from "@/lib/auth/session";
import { LinkTiles } from "@/components/app/page";
import { Money } from "@/components/app/money";
import { companyCurrency } from "@/lib/org";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Bills" };

const VIEWS = [
  { key: "topay", label: "To pay" },
  { key: "overdue", label: "Overdue" },
  { key: "paid", label: "Paid" },
  { key: "void", label: "Void" },
  { key: "all", label: "All" },
] as const;

const PATH = "/bills";

/** Supplier bills (and unpaid ones from before the company started here): what we owe, what is late, what is paid. */
export default async function BillsPage({ searchParams }: PageProps<"/bills">) {
  const access = await requirePage("bills.see");
  const { money } = await companyMoney();
  const sp = await searchParams;
  const view = VIEWS.find((x) => x.key === sp.view) ?? VIEWS[0];
  // what is to pay reads best by what falls due first
  const list = readList(sp, BILL_SORT_KEYS, view.key === "topay" || view.key === "overdue" ? { sort: "due", dir: "asc" } : { sort: "date", dir: "desc" });
  const [{ rows, total, counts, owed, amounts }, currency] = await Promise.all([billPage(view.key, list), companyCurrency()]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Bills" meta={`${money(owed)} to pay`}>
        <ListSearch placeholder="Search number, supplier, their no." />
        <Segmented
          items={[
            { href: PATH, label: "Bills", title: "Bills", active: true },
            { href: "/debit-notes", label: "Debit notes", title: "Debit notes", active: false },
          ]}
        />
        {can(access, "bills.make") && can(access, "books.edit") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/bills/new?kind=opening" />} title="A supplier bill still unpaid in your old system when you started here">
            <History /> Opening balance
          </Button>
        )}
        {can(access, "bills.make") && <DraftsMenu kind="bill" rows={await listDrafts(access.user.id, "bill")} />}
        {can(access, "bills.make") && (
          <Button size="sm" nativeButton={false} render={<Link href="/bills/new" />}>
            <FilePlus2 /> New bill
          </Button>
        )}
      </PageToolbar>
      <LinkTiles
        label="Bills by state"
        value={view.key}
        options={VIEWS.map((x) => ({
          key: x.key,
          label: x.label,
          href: x.key === "topay" ? PATH : `${PATH}?view=${x.key}`,
          count: counts[x.key] ?? 0,
          alert: x.key === "overdue",
          amount: x.key in amounts ? <Money value={amounts[x.key]} currency={currency} /> : undefined,
        }))}
      />
      <DataTable list="bills"
        noun="bill"
        total={total}
        acrossPages={false}
        selectable={can(access, "bills.export")}
        actions={<ExportActions list="bills" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={total} />}
        empty={counts.all ? "Nothing in this view." : "No bills yet. Press New bill when a supplier invoice arrives."}
        columns={[
          { name: "Bill", label: head("Bill", "date") },
          { name: "Supplier", label: head("Supplier", "supplier") },
          { label: "For", className: "hidden md:table-cell" },
          { name: "Due", label: head("Due", "due"), className: "hidden sm:table-cell" },
          { name: "Total", label: head("Total", "total", "right"), className: "text-right" },
          { name: "To pay", label: head("To pay", "owed", "right"), className: "text-right" },
          { label: "Status" },
        ]}
        rows={rows.map((b) => ({
          id: b.id,
          href: `/bills/${b.id}`,
          cells: [
            <>
              <PeekLink kind="bill" id={b.id} href={`/bills/${b.id}`} className={`font-mono text-sm font-medium hover:underline ${b.status === "void" ? "line-through" : ""}`}>
                {b.number}
              </PeekLink>
              <div className="text-xs text-muted-foreground">{longDay(b.billDate)}</div>
            </>,
            <div key="s" className="max-w-64">
              {b.supplierId ? (
                <PeekLink kind="contact" id={b.supplierId} href={`/suppliers/${b.supplierId}`} title={b.payee} className="block truncate font-medium hover:underline">
                  {b.payee}
                </PeekLink>
              ) : (
                <span className="block truncate font-medium" title={b.payee}>{b.payee}</span>
              )}
              <div className="truncate text-xs text-muted-foreground">{b.kind === "opening" ? "Opening balance" : b.supplierRef ? `Their no. ${b.supplierRef}` : ""}</div>
            </div>,
            <span key="f" className="text-xs">
              {b.orderId ? (
                <Link href={`/orders/${b.orderId}`} className="font-mono hover:underline">
                  {b.orderNumber}
                </Link>
              ) : (
                <span className="text-muted-foreground">{categoryLabel(b.category)}</span>
              )}
            </span>,
            <span key="d" className="text-xs whitespace-nowrap">
              {longDay(b.dueDate)}
            </span>,
            <span key="t" className="tabular-nums">
              {money(b.total)}
            </span>,
            <span key="o" className="font-medium tabular-nums">
              {b.state.balance > 0 ? money(b.state.balance) : "-"}
            </span>,
            <InvoiceStateBadge key="b" state={b.state} />,
          ],
        }))}
      />
    </div>
  );
}
