import Link from "next/link";
import { documentEntries } from "@/lib/ledger/documents";
import { bookedAs } from "@/lib/ledger/journal";
import { companyMoney, currentOrgId, withOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";

/**
 * How a document was booked: each journal entry it posted (and its payments, credit notes...), said in one sentence,
 * with the accounts debited and credited. Two entries that undo each other are shown pale,
 * and folded away when others stand in their place.
 */
export async function LedgerEntries({ refs }: { refs: { sourceType: string; sourceId: number }[] }) {
  const orgId = await currentOrgId();
  const [rows, { amount }] = await Promise.all([withOrg(orgId, (tx) => documentEntries(tx, orgId, refs)), companyMoney()]);
  const undone = rows.filter((r) => r.reversedBy || r.isReversal);
  const standing = rows.filter((r) => !r.reversedBy && !r.isReversal);
  const entry = (r: (typeof rows)[number]) => (
    <li key={r.id} className={`grid gap-1 px-3 py-2 text-xs ${r.reversedBy || r.isReversal ? "opacity-60" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span>
          {r.isReversal ? "Undone: the same amounts the other way." : bookedAs(r.sourceType, r.purpose)}
          {r.reversedBy ? ` Undone by ${r.reversedBy}.` : ""}
        </span>
        <Link href={`/journals/${r.id}`} title={longDay(r.date)} className="shrink-0 font-mono text-muted-foreground hover:underline">
          {r.number}
        </Link>
      </div>
      <table className="w-full">
        <thead className="sr-only">
          <tr>
            <th>Account</th>
            <th>Debit</th>
            <th>Credit</th>
          </tr>
        </thead>
        <tbody>
          {r.lines.map((l, i) => (
            <tr key={i} className="align-top">
              <td className={`py-0.5 ${l.credit ? "ps-4 text-muted-foreground" : ""}`}>{l.account}</td>
              <td className="w-20 py-0.5 text-end tabular-nums">{l.debit ? amount(l.debit) : ""}</td>
              <td className="w-20 py-0.5 text-end tabular-nums">{l.credit ? amount(l.credit) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
  return (
    <section className="overflow-hidden rounded-xl border bg-card text-sm">
      <h2 className="border-b px-3 py-1.5 text-sm font-medium">How this was booked</h2>
      {rows.length ? (
        <>
          {standing.length > 0 && <ul className="divide-y">{standing.map(entry)}</ul>}
          {standing.length > 0 && undone.length > 0 ? (
            <details className="border-t">
              <summary className="cursor-pointer px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">Undone entries ({undone.length})</summary>
              <ul className="divide-y border-t">{undone.map(entry)}</ul>
            </details>
          ) : (
            undone.length > 0 && <ul className="divide-y">{undone.map(entry)}</ul>
          )}
        </>
      ) : (
        <p className="px-3 py-2 text-xs text-muted-foreground">Not in the books: it is from before they started.</p>
      )}
    </section>
  );
}
