import Link from "next/link";
import { notFound } from "next/navigation";
import { Money } from "@/components/app/money";
import { Block, DENSE, Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { companyCurrency } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { statementAccount, statementList } from "@/lib/statement-data";
import type { Tx } from "@/lib/tx";
import { UploadStatement } from "../../statements-ui";

export const metadata = { title: "Bank statements" };

const STEPS = ["Download the statement from your bank's website as Excel or CSV, and add it here.", "Each line of the bank is matched to an entry in your books. Most are found for you; what is missing you enter from the line itself.", "When nothing is left between the two, press Finish. From then on you know the books are right up to that day."];

/** The statements of one bank account: up to which day the books and the bank agree. */
export default async function StatementsPage({ params }: PageProps<"/bank/[id]/statements">) {
  const access = await requirePage("bank.see");
  const id = Number((await params).id);
  const account = Number.isInteger(id) && id > 0 ? await statementAccount(db as unknown as Tx, id) : null;
  if (!account) notFound();
  const [list, currency] = await Promise.all([statementList(id), companyCurrency()]);
  const open = list.find((s) => s.status === "open");
  const agreed = list.find((s) => s.status === "done");
  const add = can(access, "bank.make") && account.isActive && !open;

  return (
    <Page>
      <PageHead title="Bank statements" back={{ href: `/bank/${id}`, label: account.name }} hint={agreed ? `${account.name} agrees with the bank up to ${longDay(agreed.toOn)}` : `${account.name}, not checked with the bank yet`}>
        {add && <UploadStatement account={id} name={account.name} />}
      </PageHead>
      {list.length ? (
        <Block flush>
          <Table className={DENSE}>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Days</TableHead>
                <TableHead className="hidden md:table-cell">File</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Matched</TableHead>
                <TableHead className="text-right">Ends at</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link href={`/bank/${id}/statements/${s.id}`} className="font-medium hover:underline">
                      {longDay(s.fromOn)} to {longDay(s.toOn)}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden w-full max-w-0 truncate text-xs text-muted-foreground md:table-cell" title={s.fileName}>
                    {s.fileName}
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                    {s.matched} of {s.lines}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    <Money value={s.closing} currency={currency} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <StatusPill tone={s.status === "done" ? "success" : "warning"}>{s.status === "done" ? "Agreed" : "Open"}</StatusPill>
                    {s.doneBy && <span className="ms-2 text-xs text-muted-foreground max-lg:hidden">{s.doneBy}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Block>
      ) : (
        <Block title="Check the books with the bank">
          <ol className="grid max-w-2xl gap-2 text-sm">
            {STEPS.map((s, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium tabular-nums">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </Block>
      )}
    </Page>
  );
}
