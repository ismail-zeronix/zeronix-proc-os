import { notFound } from "next/navigation";
import { Figure, Figures } from "@/components/app/figures";
import { Money } from "@/components/app/money";
import { Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { db } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { bankAccountOptions } from "@/lib/ledger/data";
import { companyCurrency, companyMoney, currentOrgId } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { statementAccount, statementSheet } from "@/lib/statement-data";
import type { Tx } from "@/lib/tx";
import { Earlier, StatementButtons, Worksheet } from "../../../statements-ui";

export const metadata = { title: "Bank statement" };

const whole = (v: string) => (/^\d{1,9}$/.test(v) ? Number(v) : 0);

/** One statement against the books: the sum on top, line by line below, until the difference is nothing. */
export default async function StatementPage({ params }: PageProps<"/bank/[id]/statements/[sid]">) {
  const access = await requirePage("bank.see");
  const p = await params;
  const on = db as unknown as Tx;
  const [account, s] = await Promise.all([statementAccount(on, whole(p.id)), statementSheet(on, whole(p.sid))]);
  if (!account || !s || s.bankAccountId !== account.id) notFound();
  const [currency, { money }, accounts] = await Promise.all([companyCurrency(), companyMoney(), currentOrgId().then(bankAccountOptions)]);
  const M = (n: number, className = "") => <Money value={n} currency={currency} className={className} />;
  const open = s.status === "open";
  const agree = s.difference === 0;
  const ready = !s.todo && agree;
  const why = s.todo ? `${s.todo} of the bank's lines are not matched yet` : `The bank and the books are ${money(Math.abs(s.difference))} apart`;
  const may = { work: can(access, "bank.make"), receipts: can(access, "receipts.make"), payouts: can(access, "payouts.make"), expenses: can(access, "expenses.make") };

  return (
    <Page>
      <PageHead
        title={
          <>
            {account.name} <StatusPill tone={open ? "warning" : "success"}>{open ? "Open" : "Agreed"}</StatusPill>
          </>
        }
        back={{ href: `/bank/${account.id}/statements`, label: "Bank statements" }}
        hint={`${longDay(s.fromOn)} to ${longDay(s.toOn)} · ${s.fileName}`}
      >
        <StatementButtons id={s.id} account={account.id} open={open} ready={ready} why={why} may={{ work: may.work, undo: can(access, "bank.cancel") }} latest={s.latest} />
      </PageHead>
      <Figures>
        <Figure label="In our books" hint={`on ${longDay(s.toOn)}`}>
          {M(s.books)}
        </Figure>
        <Figure label="Not at the bank yet" hint={s.outstanding.length === 1 ? "1 entry" : `${s.outstanding.length} entries`}>
          {M(s.outstandingSum)}
        </Figure>
        <Figure label="So the bank should have" hint={s.ahead ? `with ${money(s.ahead)} booked later` : "books less what is on its way"}>
          {M(s.atBank)}
        </Figure>
        <Figure label="The statement says" hint={`started at ${money(s.opening)}`}>
          {M(s.closing)}
        </Figure>
        <Figure label="Difference" hint={ready ? "the bank and the books agree" : s.todo ? `${s.todo} ${s.todo === 1 ? "line" : "lines"} to match` : "every line is matched"}>
          {M(s.difference, agree ? "text-success-fg" : "text-danger-fg")}
        </Figure>
      </Figures>
      {open && s.startGap !== 0 && (
        <div className="rounded-lg border border-warning/40 bg-warning-subtle px-3 py-2 text-sm text-warning-fg">
          On the evening before {longDay(s.fromOn)} the bank had {money(s.opening)} and the books {money(s.opening - s.startGap)}: {money(Math.abs(s.startGap))} apart before this statement starts. Matching its lines cannot put that right. Enter what is missing before that day, or correct the opening balance of this account.
          {may.work && <Earlier statement={s.id} rows={s.earlier} />}
        </div>
      )}
      <Worksheet statement={{ id: s.id, open, toOn: s.toOn }} lines={s.lines} outstanding={s.outstanding} waiting={s.waiting} accounts={accounts} account={account.id} may={may} />
    </Page>
  );
}
