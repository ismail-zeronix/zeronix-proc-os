import { FileSpreadsheet, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Figure, Figures } from "@/components/app/figures";
import { Money } from "@/components/app/money";
import { LinkTabs, PageHead } from "@/components/app/page";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { accountMovements, moneyAccounts, MOVEMENT_SORTS } from "@/lib/bank-data";
import { dubaiToday } from "@/lib/dates";
import { bankAccountOptions } from "@/lib/ledger/data";
import { sourceHref, sourceLabel } from "@/lib/ledger/journal";
import { BANK_KIND_LABELS } from "@/lib/ledger/settings-rules";
import { param, readList } from "@/lib/list-params";
import { exact } from "@/lib/money";
import { companyCurrency, companyMoney, currentOrgId } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { periodRange } from "@/lib/reports";
import { CancelMove, NewMoveDialog } from "../bank-ui";

export const metadata = { title: "Account" };

const PERIODS = [
  { key: "all", label: "All" },
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
] as const;

/** One bank account or cash box: every line of it in the books, newest first, with what was left after each. */
export default async function AccountPage({ params, searchParams }: PageProps<"/bank/[id]">) {
  const access = await requirePage("bank.see");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const [a] = await moneyAccounts(id);
  if (!a) notFound();
  const sp = await searchParams;
  const list = readList(sp, MOVEMENT_SORTS, { sort: "date", dir: "desc" });
  const period = PERIODS.find((p) => p.key === param(sp.period)) ?? PERIODS[0];
  const range = period.key === "all" ? null : periodRange(period.key, dubaiToday(), null, null);
  const [{ amount }, currency, options, moves] = await Promise.all([companyMoney(), companyCurrency(), currentOrgId().then(bankAccountOptions), accountMovements(a.accountId, list, range?.from, range?.to)]);
  const path = `/bank/${a.id}`;
  const M = (n: number) => <Money value={n} currency={currency} className={n < 0 ? "text-danger-fg" : ""} />;
  const filtered = !!range || !!list.q;

  return (
    <div className={LIST_PAGE}>
      <PageHead title={a.name} back={{ href: "/bank", label: "Bank and cash" }} hint={[BANK_KIND_LABELS[a.kind], a.bankName, a.iban || a.accountNumber, a.isActive ? "" : "switched off"].filter(Boolean).join(" · ")}>
        <LinkTabs label="Period" value={period.key} options={PERIODS.map((p) => ({ key: p.key, label: p.label, href: p.key === "all" ? path : `${path}?period=${p.key}` }))} />
        <ListSearch placeholder="Search name, number, amount" />
        {can(access, "reports.see") && (
          <Button variant="outline" size="sm" nativeButton={false} title="Print it or take it out as Excel" render={<Link href={`/reports?r=gl&account=${a.accountId}${range ? `&from=${range.from}&to=${range.to}` : "&period=this-year"}`} />}>
            <FileSpreadsheet /> Report
          </Button>
        )}
        {(a.kind === "bank" || a.kind === "card") && (
          <Button variant="outline" size="sm" nativeButton={false} title="Check it with the bank's statement" render={<Link href={`${path}/statements`} />}>
            <ListChecks /> Statements
          </Button>
        )}
        {can(access, "bank.make") && a.isActive && <NewMoveDialog accounts={options} here={a.id} charges={can(access, "expenses.make")} />}
      </PageHead>
      <Figures>
        <Figure label="Balance now" hint={a.lastOn ? `last entry ${longDay(a.lastOn)}` : "nothing yet"}>
          {M(a.balance)}
        </Figure>
        <Figure label={filtered ? "In, of these" : "In, all together"}>{M(moves.in)}</Figure>
        <Figure label={filtered ? "Out, of these" : "Out, all together"}>{M(moves.out)}</Figure>
        <Figure label="Change this month" hint={`${amount(a.monthIn)} in · ${amount(a.monthOut)} out`}>
          {M(exact(a.monthIn - a.monthOut))}
        </Figure>
      </Figures>
      <DataTable list="bank-lines"
        noun="entry"
        total={moves.total}
        acrossPages={false}
        selectable={false}
        pager={<ListPager path={path} sp={sp} list={list} total={moves.total} />}
        empty={filtered ? "Nothing in this view." : "Nothing has gone through this account yet."}
        columns={[
          { name: "Date", label: <SortHead label="Date" col="date" path={path} sp={sp} list={list} /> },
          { label: "What" },
          { label: "Kind", className: "hidden lg:table-cell" },
          { label: "In", className: "text-right" },
          { label: "Out", className: "text-right" },
          { label: "Balance", className: "hidden text-right sm:table-cell" },
          { label: <span className="sr-only">Actions</span>, className: "w-10" },
        ]}
        rows={moves.rows.map((m) => {
          const href = (m.sourceType !== "cheque" && sourceHref(m.sourceType, m.sourceId)) || `/journals/${m.entryId}`;
          const dim = m.undone ? "text-muted-foreground" : "";
          return {
            id: m.id,
            href,
            cells: [
              <>
                <span className={`whitespace-nowrap ${dim}`}>{longDay(m.date)}</span>
                <div className="font-mono text-xs text-muted-foreground">{m.entryNumber}</div>
              </>,
              <div key="w" className={`max-w-[28rem] min-w-40 ${dim}`}>
                <Link href={href} className="block truncate font-medium hover:underline" title={m.memo}>
                  {m.who ?? m.memo}
                </Link>
                {(m.who || m.undone) && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {m.undone && <Badge variant="outline">Undone</Badge>}
                    {m.who && <span className="truncate">{m.memo}</span>}
                  </div>
                )}
              </div>,
              <span key="k" className="text-xs whitespace-nowrap text-muted-foreground">
                {sourceLabel(m.sourceType)}
              </span>,
              <span key="i" className={`whitespace-nowrap tabular-nums ${m.undone ? dim : "text-success-fg"}`}>
                {m.in ? amount(m.in) : ""}
              </span>,
              <span key="o" className={`whitespace-nowrap tabular-nums ${dim}`}>
                {m.out ? amount(m.out) : ""}
              </span>,
              <span key="b" className={`font-medium whitespace-nowrap tabular-nums ${m.balance < 0 ? "text-danger-fg" : ""}`}>
                {amount(m.balance)}
              </span>,
              m.sourceType === "bank_move" && !m.undone && m.sourceId && can(access, "bank.cancel") ? <CancelMove key="c" id={m.sourceId} number={m.memo.split(" ")[0]} /> : null,
            ],
          };
        })}
      />
    </div>
  );
}
