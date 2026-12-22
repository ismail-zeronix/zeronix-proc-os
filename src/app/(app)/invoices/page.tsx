import { PeekLink } from "@/components/peek-link";
import { ReceiptText } from "lucide-react";
import { DraftsMenu } from "@/components/documents/drafts-menu";
import { listDrafts } from "@/lib/drafts";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { OpeningInvoiceDialog } from "@/components/opening-ui";
import { InvoiceStateBadge } from "@/components/order-bits";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { INVOICE_SORT_KEYS, invoicePage } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { readList } from "@/lib/list-params";
import { longDay } from "@/lib/quotation";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { LinkTiles } from "@/components/app/page";
import { Money } from "@/components/app/money";
import { companyCurrency } from "@/lib/org";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Invoices" };

const VIEWS = [
  { key: "open", label: "Not paid" },
  { key: "overdue", label: "Overdue" },
  { key: "paid", label: "Paid" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
] as const;

const PATH = "/invoices";

/** The invoices this person may see, filtered by where they stand today. */
export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const access = await requirePage("invoices.see");
  const { money } = await companyMoney();
  const sp = await searchParams;
  const view = VIEWS.find((x) => x.key === sp.view) ?? VIEWS[0];
  const list = readList(sp, INVOICE_SORT_KEYS, { sort: "date", dir: "desc" });
  const [{ rows, total, counts, amounts }, currency] = await Promise.all([invoicePage(view.key, list, viewerOf(access)), companyCurrency()]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Invoices" meta={`${total} shown`}>
        <ListSearch placeholder="Search number, customer, PO" />
        <Segmented
          items={[
            { href: PATH, label: "Invoices", title: "Invoices", active: true },
            { href: "/credit-notes", label: "Credit notes", title: "Credit notes", active: false },
          ]}
        />
        {can(access, "books.edit") && <OpeningInvoiceDialog />}
        {can(access, "invoices.make") && <DraftsMenu kind="invoice" rows={await listDrafts(access.user.id, "invoice")} />}
        {can(access, "invoices.make") && (
          <Button size="sm" nativeButton={false} render={<Link href="/invoices/new" />}>
            <ReceiptText /> New invoice
          </Button>
        )}
      </PageToolbar>
      <LinkTiles
        label="Invoices by state"
        value={view.key}
        options={VIEWS.map((x) => ({
          key: x.key,
          label: x.label,
          href: x.key === "open" ? PATH : `${PATH}?view=${x.key}`,
          count: counts[x.key] ?? 0,
          alert: x.key === "overdue",
          amount: x.key in amounts ? <Money value={amounts[x.key]} currency={currency} /> : undefined,
        }))}
      />
      <DataTable list="invoices"
        noun="invoice"
        total={total}
        acrossPages={false}
        selectable={can(access, "invoices.export")}
        actions={<ExportActions list="invoices" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={total} />}
        empty={counts.all ? "Nothing in this view." : "No invoices yet. Press New invoice, or make one from a quote or an order."}
        columns={[
          { name: "Invoice", label: head("Invoice", "date") },
          { name: "Customer", label: head("Customer", "customer") },
          { name: "Due", label: head("Due", "due"), className: "hidden md:table-cell" },
          { name: "Total", label: head("Total", "total", "right"), className: "text-right" },
          { name: "Owed", label: head("Owed", "owed", "right"), className: "text-right" },
          { label: "Status" },
          { label: "Owner", className: "hidden lg:table-cell" },
        ]}
        rows={rows.map((i) => ({
          id: i.id,
          href: `/invoices/${i.id}`,
          cells: [
            <>
              <PeekLink kind="invoice" id={i.id} href={`/invoices/${i.id}`} className="font-mono text-sm font-medium hover:underline">
                {i.number}
              </PeekLink>
              <div className="text-xs text-muted-foreground">{longDay(i.issueDate)}</div>
            </>,
            <PeekLink kind="contact" id={i.companyId} key="c" can={can(access, "customers.see")} href={`/customers/${i.companyId}`} title={i.customerName} className="block max-w-64 truncate font-medium hover:underline">
              {i.customerName}
            </PeekLink>,
            <span key="d" className="text-xs whitespace-nowrap">
              {longDay(i.dueDate)}
            </span>,
            <span key="t" className="tabular-nums">
              {money(i.total)}
            </span>,
            <span key="o" className="font-medium tabular-nums">
              {i.state.balance > 0 ? money(i.state.balance) : "-"}
            </span>,
            <InvoiceStateBadge key="s" state={i.state} />,
            i.ownerName ? <UserAvatar key="u" name={i.ownerName} size={24} /> : "-",
          ],
        }))}
      />
    </div>
  );
}
