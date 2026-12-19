import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import { Block } from "@/components/app/page";
import type { CurrencyFormat } from "@/lib/currency";
import type { BookCheck } from "@/lib/ledger/checks";
import { printersOf } from "@/lib/money";

/** "Books health": every check of the books against the papers, one line each, the ones that are off first. */
export function BooksHealth({ checks, currency, hint, action }: { checks: readonly BookCheck[]; currency: CurrencyFormat; hint?: string; action?: React.ReactNode }) {
  const p = printersOf(currency);
  // an advance nobody holds is not news
  const shown = checks.filter((c) => c.difference || c.ledger || c.key === "balance" || c.key === "ar" || c.key === "ap");
  const rank = (c: BookCheck) => (c.difference && !c.waits ? 0 : c.waits ? 2 : 1);
  return (
    <Block title="Books health" hint={hint} action={action} flush={checks.length > 0}>
      {checks.length ? (
        <ul className="divide-y">
          {[...shown]
            .sort((a, b) => rank(a) - rank(b))
            .map((c) => {
              const off = c.difference !== 0;
              return (
                <li key={c.key} className="flex items-center gap-2.5 px-3 py-[0.4375rem]">
                  {!off ? (
                    <CircleCheck className="size-4 shrink-0 text-success-fg" aria-label="Agrees" />
                  ) : c.waits ? (
                    <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-label="Waits" />
                  ) : (
                    <CircleAlert className="size-4 shrink-0 text-danger-fg" aria-label="Does not agree" />
                  )}
                  <span className="min-w-0 flex-1" title={c.hint}>
                    <span className="block text-sm text-heading">{c.label}</span>
                    {off && <span className="block text-xs text-muted-foreground">{c.waits ? "still to be cleared with a journal" : `papers ${p.amount(c.documents)}, books ${p.amount(c.ledger)}`}</span>}
                  </span>
                  <span className={`shrink-0 text-sm tabular-nums ${off && !c.waits ? "font-medium text-danger-fg" : "text-muted-foreground"}`}>
                    {off && !c.waits ? `off by ${p.amount(Math.abs(c.difference))}` : c.key === "vat" && c.ledger < 0 ? `${p.amount(-c.ledger)} to reclaim` : p.amount(c.ledger)}
                  </span>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">The books have not started yet.</p>
      )}
    </Block>
  );
}
