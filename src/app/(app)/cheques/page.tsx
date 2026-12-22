import Link from "next/link";
import { Money } from "@/components/app/money";
import { LinkTiles } from "@/components/app/page";
import { StatusPill, type Tone } from "@/components/app/status-pill";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { chequePage, CHEQUE_SORTS, CHEQUE_VIEWS } from "@/lib/bank-data";
import { chequeState } from "@/lib/bank-moves";
import { dubaiToday } from "@/lib/dates";
import { bankAccountOptions } from "@/lib/ledger/data";
import { param, readList } from "@/lib/list-params";
import { companyCurrency, currentOrgId } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { ClearCheque, ReturnCheque, UnclearCheque, type ChequeAction } from "../bank/bank-ui";

export const metadata = { title: "Cheques" };

const PATH = "/cheques";
const TONE: Record<ReturnType<typeof chequeState>["key"], Tone> = { wait: "info", due: "warning", done: "success", returned: "danger", cancelled: "neutral" };

/** Cheques from customers and cheques we gave: what to deposit, what the bank will pay, what came back. */
export default async function ChequesPage({ searchParams }: PageProps<"/cheques">) {
  const access = await requirePage("bank.see");
  const sp = await searchParams;
  const view = CHEQUE_VIEWS.find((v) => v.key === param(sp.view)) ?? CHEQUE_VIEWS[0];
  // what still waits reads best by its day, the rest newest first
  const waiting = view.key === "in" || view.key === "out";
  const list = readList(sp, CHEQUE_SORTS, { sort: "due", dir: waiting ? "asc" : "desc" });
  const [{ rows, total, tiles, due }, currency, accounts] = await Promise.all([chequePage(view.key, list), companyCurrency(), currentOrgId().then(bankAccountOptions)]);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  const today = dubaiToday();
  const [make, undo] = [can(access, "bank.make"), can(access, "bank.cancel")];
  const meta = [due.in && `${due.in} to deposit now`, due.out && `${due.out} of ours due now`].filter(Boolean).join(" · ") || "nothing to do today";

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Cheques" meta={meta}>
        <ListSearch placeholder="Search number, name, amount" />
      </PageToolbar>
      <LinkTiles
        label="Cheques by where they are"
        value={view.key}
        options={CHEQUE_VIEWS.map((v) => ({
          key: v.key,
          label: v.label,
          href: v.key === "in" ? PATH : `${PATH}?view=${v.key}`,
          count: tiles[v.key].n,
          alert: v.key === "in" ? due.in > 0 : v.key === "out" ? due.out > 0 : false,
          amount: v.key === "all" ? undefined : <Money value={tiles[v.key].amount} currency={currency} />,
        }))}
      />
      <DataTable list="cheques"
        noun="cheque"
        total={total}
        acrossPages={false}
        selectable={false}
        pager={<ListPager path={PATH} sp={sp} list={list} total={total} />}
        empty={list.q ? "No cheque like that." : tiles.all.n ? "Nothing in this view." : "No cheques yet. Choose Cheque under Paid by when you record a payment, and it waits here until the bank has it."}
        columns={[
          { name: "Cheque", label: head("Cheque", "number") },
          { name: "From or to", label: head("From or to", "who") },
          { label: "Payment", className: "hidden md:table-cell" },
          { name: "Date on it", label: head("Date on it", "due") },
          { name: "Amount", label: head("Amount", "amount", "right"), className: "text-right" },
          { label: "Status" },
          { label: <span className="sr-only">Actions</span>, className: "text-right" },
        ]}
        rows={rows.map((c) => {
          const s = chequeState(c, today);
          const paper = c.direction === "in" ? `/print/receipt/${c.paymentId}` : `/print/payment-voucher/${c.paymentId}`;
          const act: ChequeAction = { id: c.id, direction: c.direction, number: c.number, who: c.who, amount: c.amount, dueOn: c.dueOn, clearedOn: c.clearedOn, account: c.account };
          const off = c.status === "cancelled" || c.status === "returned";
          return {
            id: c.id,
            cells: [
              <>
                <span className={`font-mono text-sm font-medium ${off ? "text-muted-foreground line-through" : ""}`}>{c.number}</span>
                <div className="truncate text-xs text-muted-foreground">{c.direction === "in" ? c.bank || "from a customer" : `from our ${c.account ?? "bank"}`}</div>
              </>,
              <Link key="w" href={c.direction === "in" ? `/customers/${c.contactId}` : `/suppliers/${c.contactId}`} title={c.who} className="block max-w-56 truncate font-medium hover:underline">
                {c.who}
              </Link>,
              <span key="p" className="text-xs">
                <Link href={paper} target="_blank" className="font-mono hover:underline">
                  {c.payment}
                </Link>
                <div className="text-muted-foreground">{longDay(c.paidOn)}</div>
              </span>,
              <span key="d" className={`text-xs whitespace-nowrap ${s.key === "due" ? "font-medium text-warning-fg" : ""}`}>
                {longDay(c.dueOn)}
              </span>,
              <Money key="a" value={c.amount} currency={currency} className={off ? "text-muted-foreground line-through" : "font-medium"} />,
              <div key="s">
                <StatusPill tone={TONE[s.key]}>{s.label}</StatusPill>
                {(c.status === "cleared" || c.status === "returned") && (
                  <div className="mt-0.5 max-w-52 truncate text-xs text-muted-foreground" title={c.returnReason}>
                    {c.status === "returned" ? `${longDay(c.returnedOn as string)}: ${c.returnReason}` : `${longDay(c.clearedOn as string)}${c.direction === "in" && c.account ? `, ${c.account}` : ""}`}
                  </div>
                )}
              </div>,
              <span key="x" className="inline-flex items-center justify-end gap-1">
                {c.status === "held" && make && <ClearCheque cheque={act} accounts={accounts} />}
                {c.status === "cleared" && undo && (
                  <>
                    <ReturnCheque cheque={act} />
                    <UnclearCheque id={c.id} number={c.number} />
                  </>
                )}
              </span>,
            ],
          };
        })}
      />
    </div>
  );
}
