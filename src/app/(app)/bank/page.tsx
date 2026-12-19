import { Banknote, CreditCard, Landmark, Settings2, Wallet } from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/app/money";
import { Block, DENSE, Page, PageHead } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { heldCheques, moneyAccounts } from "@/lib/bank-data";
import { param } from "@/lib/list-params";
import { bankAccountOptions } from "@/lib/ledger/data";
import { BANK_KIND_LABELS } from "@/lib/ledger/settings-rules";
import { exact } from "@/lib/money";
import { companyCurrency, currentOrgId } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { NewMoveDialog } from "./bank-ui";

export const metadata = { title: "Bank and cash" };

const ICON = { bank: Landmark, card: CreditCard, cash: Banknote, petty: Wallet } as const;

/** Where the company's money is: every bank account and cash box with its balance in the books, and the cheques still held. */
export default async function BankPage({ searchParams }: PageProps<"/bank">) {
  const access = await requirePage("bank.see");
  const orgId = await currentOrgId();
  const options = await bankAccountOptions(orgId); // also makes sure the first accounts exist
  const [accounts, cheques, currency, sp] = await Promise.all([moneyAccounts(), heldCheques(), companyCurrency(), searchParams]);
  const total = exact(accounts.reduce((s, a) => s + a.balance, 0));
  const M = (n: number) => <Money value={n} currency={currency} className={n < 0 ? "text-danger-fg" : ""} />;

  return (
    <Page>
      <PageHead title="Bank and cash" hint="balances from the books">
        {can(access, "books.edit") && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/settings/accounting" />}>
            <Settings2 /> Accounts
          </Button>
        )}
        {can(access, "bank.make") && <NewMoveDialog accounts={options} charges={can(access, "expenses.make")} defaultOpen={param(sp.new) === "1"} />}
      </PageHead>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Block title="Accounts" flush>
          <Table className={DENSE}>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Account</TableHead>
                <TableHead className="hidden text-right xl:table-cell">In this month</TableHead>
                <TableHead className="hidden text-right xl:table-cell">Out this month</TableHead>
                <TableHead className="hidden sm:table-cell">Agrees with the bank</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((a) => {
                const Icon = ICON[a.kind];
                return (
                  <TableRow key={a.id}>
                    <TableCell className="w-full max-w-0">
                      <Link href={`/bank/${a.id}`} className="group flex items-center gap-2.5">
                        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-medium group-hover:underline">{a.name}</span>
                            {a.isDefault && accounts.length > 2 && <Badge variant="outline">Usual</Badge>}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">{[BANK_KIND_LABELS[a.kind], a.bankName, a.iban || a.accountNumber].filter(Boolean).join(" · ")}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-right text-muted-foreground xl:table-cell">{a.monthIn ? M(a.monthIn) : "-"}</TableCell>
                    <TableCell className="hidden text-right text-muted-foreground xl:table-cell">{a.monthOut ? M(a.monthOut) : "-"}</TableCell>
                    <TableCell className="hidden text-xs whitespace-nowrap text-muted-foreground sm:table-cell">
                      {(a.kind === "bank" || a.kind === "card") && (
                        <Link href={`/bank/${a.id}/statements${a.openStatement ? `/${a.openStatement}` : ""}`} className="hover:underline">
                          {a.openStatement ? <span className="text-warning-fg">being checked</span> : a.agreedTo ? `up to ${longDay(a.agreedTo)}` : "not checked yet"}
                        </Link>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">{M(a.balance)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-medium">All together</TableCell>
                <TableCell className="hidden xl:table-cell" />
                <TableCell className="hidden xl:table-cell" />
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right font-semibold">{M(total)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </Block>

        <Block
          title="Cheques"
          hint="not in the bank yet"
          flush
          action={
            <Link href="/cheques" className="text-xs font-medium text-primary hover:underline">
              Open
            </Link>
          }
        >
          <ul className="divide-y">
            {cheques.map((c) => (
              <li key={c.direction}>
                <Link href={c.direction === "in" ? "/cheques" : "/cheques?view=out"} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-surface-sunken">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-heading">{c.direction === "in" ? "From customers, in hand" : "Given to suppliers"}</span>
                    <span className={`block text-xs ${c.due ? "text-danger-fg" : "text-muted-foreground"}`}>
                      {!c.n ? "none" : c.due ? `${c.due} of ${c.n} ${c.direction === "in" ? "to deposit now" : "due now"}` : `${c.n} ${c.n === 1 ? "cheque" : "cheques"}, none due yet`}
                    </span>
                  </span>
                  <span className="text-sm font-medium">{M(c.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      </div>
    </Page>
  );
}
