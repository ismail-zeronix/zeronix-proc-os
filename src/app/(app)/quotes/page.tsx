import { PeekLink } from "@/components/peek-link";
import { FilePlus2 } from "lucide-react";
import { DraftsMenu } from "@/components/documents/drafts-menu";
import { listDrafts } from "@/lib/drafts";
import Link from "next/link";
import { AppLink } from "@/components/app-link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { QuoteStatusBadge } from "@/components/quote-bits";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { dayLabel } from "@/lib/dates";
import { pageOf, readList, sortRows, param } from "@/lib/list-params";
import { QUOTE_STATUSES } from "@/lib/quotation";
import { listQuotes } from "@/lib/quotes-data";

import { PageToolbar } from "@/components/page-toolbar";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Quotes" };

const FILTERS = [{ key: "all", label: "All" }, ...QUOTE_STATUSES.map((s) => ({ key: s.key as string, label: s.label }))];

export default async function QuotesPage({ searchParams: sp }: PageProps<"/quotes">) {
  const access = await requirePage("quotes.see");
  const { money, short: aedShort } = await companyMoney();
  const searchParams = await sp;
  const crm = can(access, "leads.see");
  const customers = can(access, "customers.see");
  const asked = String(param(searchParams.status) ?? "all");
  const status = FILTERS.some((f) => f.key === asked) ? asked : "all";
  const all = await listQuotes(viewerOf(access));
  const count = (k: string) => (k === "all" ? all.length : all.filter((q) => q.shownStatus === k).length);
  const rows = status === "all" ? all : all.filter((q) => q.shownStatus === status);
  const path = `/quotes`;
  const list = readList(searchParams, ["date", "customer", "total", "valid"], { sort: "date", dir: "desc" });
  const shown = pageOf(list.sort === "date" && list.dir === "desc" ? rows : sortRows(rows, { date: (q) => q.id, customer: (q) => q.companyName, total: (q) => q.total, valid: (q) => q.validUntil }, list), list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={path} sp={searchParams} list={list} align={align} />;
  const waiting = all.filter((q) => q.shownStatus === "sent");
  const waitingValue = waiting.reduce((s, q) => s + q.subtotal, 0);

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Quotes" meta={waiting.length ? `${waiting.length} waiting for an answer · ${aedShort(waitingValue)}${access.vat ? " before VAT" : ""}` : "Nothing waiting for an answer"}>
        <Segmented
          items={FILTERS.map((f) => ({
            href: f.key === "all" ? `/quotes` : `/quotes?status=${f.key}`,
            label: `${f.label} ${count(f.key)}`,
            title: `Show ${f.label.toLowerCase()} quotes`,
            active: status === f.key,
          }))}
        />
        {can(access, "quotes.make") && <DraftsMenu kind="quote" rows={await listDrafts(access.user.id, "quote")} />}
        {can(access, "quotes.make") && (
          <Button size="sm" nativeButton={false} render={<Link href="/quotes/new" />}>
            <FilePlus2 /> New quote
          </Button>
        )}
      </PageToolbar>

      <DataTable list="quotes"
        noun="quote"
        total={rows.length}
        acrossPages={false}
        selectable={can(access, "quotes.export")}
        actions={<ExportActions list="quotes" />}
        pager={<ListPager path={path} sp={searchParams} list={list} total={rows.length} />}
        empty={all.length ? "No quotes with this status." : "No quotes yet. Press New quote, pick the customer, add the lines and press Make quote."}
        columns={[
          { name: "Quote", label: head("Quote", "date") },
          { label: head(access.features.has("crm") ? "Customer and deal" : "Customer", "customer") },
          { label: "Status" },
          { name: "Total", label: head("Total", "total", "right"), className: "text-right" },
          { name: "Valid until", label: head("Valid until", "valid"), className: "hidden sm:table-cell" },
          { label: "Salesperson", className: "hidden md:table-cell" },
        ]}
        rows={shown.map((q) => ({
          id: q.id,
          cells: [
            <Link key="n" href={`/quotes/${q.id}`} className="font-mono font-medium hover:underline">
              {q.number}
            </Link>,
            <div key="c" className="max-w-72">
              <PeekLink kind="contact" id={q.companyId} can={customers} href={`/customers/${q.companyId}`} className="font-medium hover:underline">
                {q.companyName}
              </PeekLink>
              {q.dealId && crm ? (
                <AppLink href={`/crm/deals/${q.dealId}`} className="block truncate text-xs text-muted-foreground hover:underline">
                  {q.dealTitle}
                </AppLink>
              ) : (
                <span className="block truncate text-xs text-muted-foreground">{q.dealTitle || "Instant quote"}</span>
              )}
            </div>,
            <QuoteStatusBadge key="s" status={q.shownStatus} />,
            <span key="t" className="tabular-nums">
              {money(q.total)}
            </span>,
            dayLabel(q.validUntil),
            q.createdByName ? (
              <span key="u" className="inline-flex items-center gap-1.5">
                <UserAvatar name={q.createdByName} size={22} />
                <span className="hidden truncate lg:inline">{q.createdByName}</span>
              </span>
            ) : (
              "-"
            ),
          ],
        }))}
      />
    </div>
  );
}
