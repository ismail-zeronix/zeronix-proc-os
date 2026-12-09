import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { CostStateChip } from "@/components/sale-cost-ui";
import { Button } from "@/components/ui/button";
import { NoBillButton } from "@/components/waiting-lines-ui";
import { openSales } from "@/lib/accounts-dashboard";
import { requireFinance } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { matching, pageOf, readList, sortRows } from "@/lib/list-params";
import { currentOrgId } from "@/lib/org";
import { longDay, money } from "@/lib/quotation";
import { param } from "@/lib/sales-base";
import { waitingLines, type WaitingLine } from "@/lib/waiting-lines";

export const metadata = { title: "Sold without a cost · Zeronix Accounts" };

const PATH = "/accounts/no-cost";
const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** Invoices whose goods have no final cost yet, with the lines that wait and a button to enter their supplier bill. */
export default async function NoCostPage({ searchParams }: PageProps<"/accounts/no-cost">) {
  await requireFinance();
  const sp = await searchParams;
  const from = day(param(sp.from));
  const to = day(param(sp.to));
  const list = readList(sp, ["date", "customer", "goods"], { sort: "date", dir: "asc" });
  const orgId = await currentOrgId();
  const [open, lines] = await Promise.all([openSales(orgId, from ?? "2000-01-01", to ?? dubaiToday()), waitingLines(orgId)]);
  const byInvoice = new Map<number, WaitingLine[]>();
  for (const l of lines) if (l.invoiceId) byInvoice.set(l.invoiceId, [...(byInvoice.get(l.invoiceId) ?? []), l]);
  const found = sortRows(
    matching(open.list, list.q, (s) => [s.number, s.customer, s.orderNumber, ...(byInvoice.get(s.id) ?? []).map((l) => l.description)]),
    { date: (s) => s.date, customer: (s) => s.customer, goods: (s) => s.openGoods },
    list,
  );
  const goods = found.reduce((n, s) => n + s.openGoods, 0);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Sold without a cost" meta={found.length ? `${found.length} invoice${found.length === 1 ? "" : "s"} · ${money(goods)} of goods whose supplier bill is not in yet` : "Every sale has its final cost"} />
      <div className="flex flex-wrap items-center gap-2">
        <form action={PATH} className="flex flex-wrap items-center gap-1.5 text-xs">
          {list.q && <input type="hidden" name="q" value={list.q} />}
          <input key={`f${from}`} type="date" name="from" defaultValue={from} aria-label="Invoiced from" className="h-8 rounded-md border bg-transparent px-2" />
          to
          <input key={`t${to}`} type="date" name="to" defaultValue={to} aria-label="Invoiced to" className="h-8 rounded-md border bg-transparent px-2" />
          <Button type="submit" variant="outline" size="sm">
            Show
          </Button>
          {(from || to) && (
            <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={list.q ? `${PATH}?q=${encodeURIComponent(list.q)}` : PATH} />}>
              All dates
            </Button>
          )}
        </form>
        <div className="ml-auto">
          <ListSearch placeholder="Customer, invoice or product…" />
        </div>
      </div>
      <DataTable
        noun="invoice"
        total={found.length}
        acrossPages={false}
        selectable={false}
        pager={<ListPager path={PATH} sp={sp} list={list} total={found.length} />}
        empty={open.list.length ? "Nothing matches." : "Every sale has its final cost. An invoice shows here from the day it is issued until its supplier bill is in."}
        columns={[
          { label: head("Invoice", "date") },
          { label: head("Customer", "customer"), className: "hidden sm:table-cell" },
          { label: "Waiting for a bill" },
          { label: head("Goods sold", "goods", "right"), className: "hidden text-right md:table-cell" },
          { label: "Estimated cost", className: "hidden text-right lg:table-cell" },
          { label: <span className="sr-only">Add bill</span>, className: "text-right" },
        ]}
        rows={pageOf(found, list).map((s) => {
          const waits = byInvoice.get(s.id) ?? [];
          return {
            id: s.id,
            href: `/accounts/invoices/${s.id}`,
            cells: [
              <div key="n" className="grid justify-items-start gap-1">
                <Link href={`/accounts/invoices/${s.id}`} className="font-mono text-sm font-medium hover:underline">
                  {s.number}
                </Link>
                <span className="text-xs text-muted-foreground">{longDay(s.date)}</span>
                <CostStateChip state={s.state} />
              </div>,
              <Link key="c" href={`/accounts/customers/${s.companyId}`} className="block max-w-56 truncate hover:underline">
                {s.customer}
              </Link>,
              <ul key="w" className="grid gap-1 text-sm whitespace-normal">
                {waits.map((l) => (
                  <li key={l.key} className="flex items-baseline gap-x-2">
                    <span className="line-clamp-2 min-w-0" title={l.description}>
                      <span className="tabular-nums">{l.qty} ×</span> {l.description}
                    </span>
                    {l.sku ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{l.sku}</span> : <NoBillButton invoiceId={s.id} lineId={l.invoiceLineId!} description={l.description} />}
                  </li>
                ))}
                {!waits.length && <li className="text-xs text-muted-foreground">{s.mismatch ?? "Its goods came in at cost 0. Check the supplier bill."}</li>}
              </ul>,
              <span key="g" className="tabular-nums">
                {money(s.openGoods)}
              </span>,
              <span key="e" className="text-muted-foreground tabular-nums">
                {s.cost != null ? money(s.cost) : "-"}
              </span>,
              <Button key="b" size="sm" variant="outline" nativeButton={false} render={<Link href={s.orderId ? `/accounts/bills/new?order=${s.orderId}` : `/accounts/bills/new?invoice=${s.id}`} />}>
                <Plus /> Add bill
              </Button>,
            ],
          };
        })}
      />
    </div>
  );
}
