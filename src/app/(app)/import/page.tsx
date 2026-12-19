import { CheckCircle2, Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Block, Page, PageHead } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { openingState } from "@/lib/import-center/agreement";
import { KINDS, type ImportKind } from "@/lib/import-center/kinds";
import { importState } from "@/lib/import-center/load";
import { resultWords } from "@/lib/import-center/words";
import { companyMoney, withOrg } from "@/lib/org";
import { addDays, longDay } from "@/lib/quotation";
import { eq } from "drizzle-orm";
import { PostOpening, TakeBack, Upload } from "./import-ui";

export const metadata = { title: "Bring in your data" };

/** What the opening entry holds: fixed once that entry is booked. */
const IN_ENTRY = new Set<ImportKind>(["receivables", "payables", "trial_balance"]);

/**
 * Moving from another system: one file after the other, then the check that the old balances agree with what came in.
 * Customers, suppliers and items can be brought in at any time.
 */
export default async function ImportPage() {
  const access = await requirePage("books.edit", "customers.make", "suppliers.make", "items.make");
  const books = can(access, "books.edit");
  const { money, amount } = await companyMoney();
  const { kinds, opening, stockStart } = await withOrg(access.orgId, async (tx) => {
    const S = schema.accountingSettings;
    const kinds = await importState(tx, access);
    const opening = await openingState(tx, access);
    const [s] = await tx.select({ start: S.stockStart }).from(S).where(eq(S.organizationId, access.orgId));
    return { kinds, opening, stockStart: s?.start ?? null };
  });
  if (!kinds.length) notFound();

  /** Why a list cannot be brought in now. */
  const closed = (kind: ImportKind): React.ReactNode => {
    if (!KINDS[kind].books) return null;
    if (!opening.start) return "First choose the day your books start";
    if (kind === "stock") return stockStart ? `Stock started on ${longDay(stockStart)}` : null;
    return opening.posted ? `Booked in ${opening.posted.number}` : null;
  };
  const off = opening.agreements.filter((a) => a.difference !== 0);

  return (
    <Page narrow>
      <PageHead title="Bring in your data" hint="Excel or CSV, as your old system gives it. Nothing is saved before you have seen it." />

      {books && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm">
          {opening.start ? (
            <span>
              Your books start on <strong className="font-medium text-heading">{longDay(opening.start)}</strong>. Balances are those of the evening before, {longDay(addDays(opening.start, -1))}.
            </span>
          ) : (
            <span>Choose the day your books start before you bring in balances. The first day of a month or of a VAT period is easiest.</span>
          )}
          <Link href="/journals/opening" className="text-primary hover:underline">
            {opening.start ? "Look" : "Choose the day"}
          </Link>
        </div>
      )}

      <Block title="Your files" hint="Old invoices stay in your old system; only what is still open comes over." flush>
        <ol className="divide-y">
          {kinds.map(({ kind, open, done }, i) => {
            const why = closed(kind);
            return (
              <li key={kind} id={kind} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 target:bg-selected">
                <span className={`grid size-5 shrink-0 place-items-center rounded-full text-xs ${done.length ? "bg-success text-white" : "bg-muted text-muted-foreground"}`}>{done.length ? "✓" : i + 1}</span>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="text-sm font-medium text-heading">{KINDS[kind].label}</div>
                  <div className="text-xs text-muted-foreground">{KINDS[kind].hint}</div>
                  {done.slice(0, 3).map((d) => (
                    <div key={d.id} className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="text-success-fg">{resultWords(kind, d.result, money).join(" · ")}</span>
                      <span className="text-muted-foreground">
                        {d.fileName}
                        {d.by && `, ${d.by}`}
                      </span>
                      {!(opening.posted && IN_ENTRY.has(kind)) && <TakeBack id={d.id} label={KINDS[kind].label} />}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                  {why && !open ? (
                    <span className="text-xs text-muted-foreground">{why}</span>
                  ) : (
                    <>
                      <Button variant="ghost" size="sm" nativeButton={false} render={<a href={`/api/import/template?kind=${kind}`} download />}>
                        <Download /> Template
                      </Button>
                      {open && (
                        <Button size="sm" nativeButton={false} render={<Link href={`/import/${open.id}`} />}>
                          Go on with {open.fileName.length > 24 ? `${open.fileName.slice(0, 22)}…` : open.fileName}
                        </Button>
                      )}
                      {!why && <Upload kind={kind} again={!!open} />}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Block>

      {books && opening.start && (
        <Block title="Does it all agree?" hint={opening.posted ? undefined : opening.batchId ? `On ${longDay(addDays(opening.start, -1))}` : undefined} flush>
          {opening.posted ? (
            <p className="flex flex-wrap items-center gap-x-1.5 px-3 py-2 text-sm">
              <CheckCircle2 className="size-4 text-success-fg" /> Your opening balances are booked in{" "}
              <Link href={`/journals/${opening.posted.id}`} className="font-mono font-medium hover:underline">
                {opening.posted.number}
              </Link>{" "}
              ({amount(opening.posted.total)} each side). To change them, reverse that entry from its page.
            </p>
          ) : opening.batchId ? (
            <>
              <div className="divide-y">
                {opening.agreements.map((a) => (
                  <div key={a.key} className="grid grid-cols-2 items-baseline gap-x-4 gap-y-0.5 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1.3fr)_1fr_1fr_1fr]">
                    <span className="font-medium text-heading max-sm:col-span-2">{a.label}</span>
                    <span className="tabular-nums">
                      <span className="block text-xs text-muted-foreground">{a.leftLabel}</span>
                      {amount(a.left)}
                    </span>
                    <span className="tabular-nums">
                      <span className="block text-xs text-muted-foreground">{a.rightLabel}</span>
                      {a.waiting ? "-" : amount(a.right)}
                    </span>
                    <span className={`max-sm:col-span-2 sm:text-end ${a.waiting ? "text-warning-fg" : a.difference ? "font-medium text-danger-fg" : "text-success-fg"}`}>{a.waiting ?? (a.difference ? `Off by ${amount(Math.abs(a.difference))}` : "Agrees")}</span>
                  </div>
                ))}
              </div>
              <PostOpening off={off.length} />
            </>
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">Once your trial balance is in, it is compared here with your open invoices, bills and stock. Then your opening balances are booked.</p>
          )}
          {opening.equity !== 0 && (opening.posted || stockStart === null) && (
            <p className="border-t bg-warning-subtle px-3 py-2 text-sm text-warning-fg">
              Opening balance equity still holds {money(Math.abs(opening.equity))}. That is what did not agree. When you know what it is, clear it with a journal.
            </p>
          )}
        </Block>
      )}
    </Page>
  );
}
