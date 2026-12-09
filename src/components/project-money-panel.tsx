import type { ProjectBudget, ProjectMoney } from "@/lib/project-money";
import { money, round2 } from "@/lib/quotation";

/** One project's money: the BOQ budget beside what the books hold. The same figures as the "Profit per project" report. */
export function ProjectMoneyPanel({ p, budget }: { p: ProjectMoney; budget: ProjectBudget }) {
  const b = p.books;
  const left = round2(p.contract - p.invoiced);
  const planned = budget.lines > 0;
  const plan = (n: number) => (planned && n ? money(n) : "-");
  const rows: { label: string; hint?: string; budget: string; actual: string; over?: boolean }[] = [
    { label: "Sales", hint: [p.contract > 0 && (left < 0 ? `${money(-left)} more than agreed` : left > 0 ? `${money(left)} left to invoice` : "All invoiced"), `${money(p.received)} received with VAT`].filter(Boolean).join(" · "), budget: p.contract ? money(p.contract) : "-", actual: money(b.sales), over: p.contract > 0 && left < 0 },
    { label: "Materials", hint: b.waiting > 0 ? `${money(b.waiting)} more bought, not charged until the first invoice` : "Goods bought and office stock used", budget: plan(budget.materials), actual: money(b.materials), over: planned && round2(b.materials + b.waiting) > budget.materials },
    { label: "Services", hint: "Subcontractors", budget: plan(budget.services), actual: money(b.services), over: planned && b.services > budget.services },
    { label: "Expenses", hint: "Transport, permits and others", budget: "-", actual: money(b.other) },
    ...(planned && budget.labour > 0 ? [{ label: "Own labour", hint: "In Salaries, not charged here", budget: money(budget.labour), actual: "-" }] : []),
  ];
  const budgetProfit = round2(p.contract - budget.materials - budget.services - budget.labour);
  return (
    <section className="overflow-hidden rounded-xl border bg-card text-sm" aria-label="Project money">
      <table className="w-full">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-1.5 text-left font-medium">Before VAT</th>
            <th className="px-3 py-1.5 text-right font-medium whitespace-nowrap">{planned ? "Agreed / BOQ" : "Agreed"}</th>
            <th className="px-3 py-1.5 text-right font-medium">Actual</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t align-top">
              <td className="px-3 py-1.5">
                {r.label}
                {r.hint && <span className="block text-xs text-muted-foreground">{r.hint}</span>}
              </td>
              <td className="px-3 py-1.5 text-right whitespace-nowrap text-muted-foreground tabular-nums">{r.budget}</td>
              <td className={`px-3 py-1.5 text-right whitespace-nowrap tabular-nums ${r.over ? "text-red-700 dark:text-red-400" : ""}`}>{r.actual}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t bg-muted/20 align-top font-semibold">
            <td className="px-3 py-2">
              Profit
              {b.waiting > 0 && <span className="block text-xs font-normal text-muted-foreground">{money(round2(b.profit - b.waiting))} with the goods not charged yet</span>}
            </td>
            <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{budget.materials + budget.services + budget.labour > 0 && p.contract ? money(budgetProfit) : "-"}</td>
            <td className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${b.profit < 0 ? "text-red-700 dark:text-red-400" : ""}`}>{money(b.profit)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
