import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { booksProblems } from "@/lib/ledger/opening-data";
import { projectShelfItems } from "@/lib/project-money";
import { money, round2 } from "@/lib/quotation";

/** At the top of the Accounts overview for the accountant: what is wrong with the books. Nothing shows when all is well. */
export async function BooksProblemsStrip({ orgId }: { orgId: number }) {
  const [{ missing, belowZero, stock }, shelf] = await Promise.all([booksProblems(orgId), projectShelfItems()]);
  const projects = [...new Map(shelf.map((i) => [i.dealId, i.number]))];
  const gap = round2(stock.ledger - stock.items);
  if (!missing.length && !belowZero.length && !gap && !projects.length) return null;
  return (
    <section className="mb-3 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
      <ul className="grid min-w-0 gap-0.5">
        {missing.length > 0 && (
          <li>
            {missing.length === 1 ? "1 document is" : `${missing.length} documents are`} not in the books: {missing.slice(0, 3).map((d) => d.number).join(", ")}
            {missing.length > 3 ? ` and ${missing.length - 3} more` : ""}.{" "}
            <Link href="/accounts/settings/opening" className="font-medium underline-offset-2 hover:underline">
              Check and post
            </Link>
          </li>
        )}
        {belowZero.map((a) => (
          <li key={a.id}>
            {a.name} is below zero: {money(a.balance)}.{" "}
            <Link href={`/accounts/reports?r=gl&account=${a.id}`} className="font-medium underline-offset-2 hover:underline">
              See its entries
            </Link>
          </li>
        ))}
        {gap !== 0 && (
          <li>
            Item stock is {money(stock.items)} on the stock list and {money(stock.ledger)} in the books.{" "}
            <Link href="/accounts/settings/opening" className="font-medium underline-offset-2 hover:underline">
              See the checks
            </Link>
          </li>
        )}
        {projects.map(([dealId, number]) => (
          <li key={number}>
            {number} was invoiced for items still in office stock: {shelf.filter((i) => i.dealId === dealId).map((i) => `${i.qty} x ${i.name}`).join(", ")}.{" "}
            <Link href={`/accounts/stock/adjustments/new?project=${dealId}`} className="font-medium underline-offset-2 hover:underline">
              Charge them to the project
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
