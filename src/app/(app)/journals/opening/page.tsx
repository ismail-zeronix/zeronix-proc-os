import { eq } from "drizzle-orm";
import Link from "next/link";
import { schema } from "@/db";
import { Block, Page, PageHead } from "@/components/app/page";
import { BackfillCard, CutoverForm, TrialBalanceImport } from "@/components/opening-ledger-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePage } from "@/lib/access/guard";
import { postableAccounts } from "@/lib/ledger/data";
import { ledgerInUse, ledgerStart } from "@/lib/ledger/documents";

import { ledgerChecks, openingEntry } from "@/lib/ledger/opening-data";
import { ensureLedger } from "@/lib/ledger/setup";
import { withOrg } from "@/lib/org";
import { addDays, longDay } from "@/lib/quotation";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Start of the books" };

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <Block
      title={
        <span className="flex items-center gap-2">
          <span className={`grid size-5 place-items-center rounded-full text-xs ${done ? "bg-success text-white" : "bg-muted text-muted-foreground"}`}>{done ? "✓" : n}</span>
          {title}
        </span>
      }
    >
      <div className="grid gap-2">{children}</div>
    </Block>
  );
}

/**
 * Where the books begin: the day, what was owed and owned the evening before (the old system's trial balance), the papers
 * since then, and the checks that the books agree with the papers.
 */
export default async function OpeningPage() {
  const { orgId } = await requirePage("books.edit");
  const { amount } = await companyMoney();
  const { start, opening, posted, keys } = await withOrg(orgId, async (tx) => {
    await ensureLedger(tx, orgId);
    const keys = await tx
      .select({ id: schema.ledgerAccounts.id, key: schema.ledgerAccounts.systemKey })
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.organizationId, orgId));
    return { start: await ledgerStart(tx, orgId), opening: await openingEntry(tx, orgId), posted: await ledgerInUse(tx, orgId), keys };
  });
  const [accounts, { checks }] = await Promise.all([postableAccounts(orgId), ledgerChecks(orgId)]);
  const idOf = (k: string) => keys.find((x) => x.key === k)?.id ?? 0;

  return (
    <Page narrow>
      <PageHead title="Start of the books" hint={start ? `From ${longDay(start)}` : "Not set yet"} back={{ href: "/settings/accounting", label: "Settings" }} />

      <Step n={1} title="The day they start" done={!!start}>
        <p className="text-sm text-muted-foreground">
          Invoices, payments, bills and expenses from this day on go into the books by themselves. What was there before comes in as one opening entry. The first
          day of a VAT period is the easiest choice.
        </p>
        <CutoverForm value={start} locked={posted} />
        {posted && <p className="text-xs text-muted-foreground">Fixed: the books already hold entries.</p>}
      </Step>

      <Step n={2} title="Balances from your old system" done={!!opening}>
        {!start ? (
          <p className="text-sm text-muted-foreground">Choose the day first.</p>
        ) : opening ? (
          <p className="text-sm">
            Posted as{" "}
            <Link href={`/journals/${opening.id}`} className="font-mono font-medium hover:underline">
              {opening.number}
            </Link>{" "}
            on {longDay(opening.date)} ({amount(opening.total)} each side). To change it, reverse that entry from its page and import again.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              What you owned and owed on {longDay(addDays(start, -1))}. A new company has none: skip this. What customers owe and what you owe suppliers is split by
              name from the open invoices and bills here, so statements are right from the first day.
            </p>
            <TrialBalanceImport accounts={accounts} arId={idOf("ar")} apId={idOf("ap")} />
          </>
        )}
      </Step>

      <Step n={3} title="Papers since then">
        {start ? (
          <>
            <p className="text-sm text-muted-foreground">
              New papers go into the books when you save them. Press this once for papers made here before the books were started: from {longDay(start)} on, oldest
              first. Anything already booked is left out, so it is safe to press again.
            </p>
            <BackfillCard />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Choose the day first.</p>
        )}
      </Step>

      {checks.length > 0 && (
        <Step n={4} title="Do the books agree with the papers?" done={checks.every((c) => c.difference === 0)}>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>Check</TableHead>
                  <TableHead className="text-right">Papers</TableHead>
                  <TableHead className="text-right">Books</TableHead>
                  <TableHead className="text-right">Difference</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checks.map((c) => (
                  <TableRow key={c.label}>
                    <TableCell className="py-1.5">
                      {c.label}
                      <div className="text-xs text-muted-foreground">{c.hint}</div>
                    </TableCell>
                    <TableCell className="py-1.5 text-right tabular-nums">{amount(c.documents)}</TableCell>
                    <TableCell className="py-1.5 text-right tabular-nums">{amount(c.ledger)}</TableCell>
                    <TableCell className={`py-1.5 text-right font-medium tabular-nums ${c.difference ? "text-warning-fg" : "text-success-fg"}`}>
                      {c.difference ? amount(c.difference) : "Matches"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">
            A difference on what customers or suppliers owe is usually an old balance with no open invoice or bill here, or the other way round.
          </p>
        </Step>
      )}
    </Page>
  );
}
