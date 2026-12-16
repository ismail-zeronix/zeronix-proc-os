import { FilePlus2, HandCoins, PackageMinus, ReceiptText, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { ProjectMoneyPanel } from "@/components/project-money-panel";
import { EditCustomerButton } from "@/components/party-pickers";
import { Button } from "@/components/ui/button";
import { UrlTabs } from "@/components/url-tabs";
import { requireFinance } from "@/lib/auth/session";
import { projectBudget, projectDocs, projectMoney, projectShelfItems } from "@/lib/project-money";
import { projectStatusLabel } from "@/lib/projects";
import { projectOfDeal } from "@/lib/projects-data";
import { categoryLabel } from "@/lib/purchases";
import { longDay, money } from "@/lib/quotation";

export const metadata = { title: "Project · Zeronix Accounts" };

/** One project from the money side: what was agreed, invoiced and received, every bill and expense booked to it, and profit. */
export default async function AccountsProjectPage({ params, searchParams }: PageProps<"/accounts/projects/[id]">) {
  const access = await requireFinance();
  const dealId = Number((await params).id);
  if (!Number.isInteger(dealId) || dealId < 1) notFound();
  const [[p], docs, project, budget, shelf] = await Promise.all([
    projectMoney(dealId),
    projectDocs(dealId),
    projectOfDeal(dealId),
    projectBudget(dealId),
    projectShelfItems(dealId),
  ]);
  if (!p) notFound();
  const empty = (what: string) => <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{what}</p>;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback="/accounts/projects" />
        <div className="grid min-w-52 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">
            {p.number} · {p.title}
          </h1>
          <span className="truncate text-xs text-muted-foreground">
            <Link href={`/accounts/customers/${p.companyId}`} className="hover:underline">
              {p.companyName}
            </Link>
            <EditCustomerButton id={p.companyId} className="-my-1 mx-0.5 align-middle" />
            · {p.stage === "lost" ? "Lost" : projectStatusLabel(p.status)}
            {project && (
              <>
                {" · "}
                <AppLink href={`/projects/list/${project.id}`} className="hover:underline">
                  Open in Projects
                </AppLink>
              </>
            )}
          </span>
        </div>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/accounts/bills/new?project=${dealId}`} />}>
          <ReceiptText /> Bill
        </Button>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/accounts/expenses?new=1&project=${dealId}`} />}>
          <HandCoins /> Expense
        </Button>
        {access.accountant && (
          <Button size="sm" variant="outline" title="Charge office stock used on this project, such as cable and connectors" nativeButton={false} render={<Link href={`/accounts/stock/adjustments/new?project=${dealId}`} />}>
            <PackageMinus /> Stock used
          </Button>
        )}
        <Button size="sm" nativeButton={false} render={<Link href={`/accounts/invoices/new?project=${dealId}`} />}>
          <FilePlus2 /> Invoice
        </Button>
      </div>

      {shelf.length > 0 && (
        <p className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>
            Invoiced here but still in office stock: {shelf.map((i) => `${i.qty} x ${i.name}`).join(", ")}. If they went to this project, charge them{access.accountant ? " with Stock used" : ": ask the accountant"}.
          </span>
        </p>
      )}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[27rem_minmax(0,1fr)]">
        <ProjectMoneyPanel p={p} budget={budget} />
        <UrlTabs
          initial={(await searchParams).tab}
          tabs={[
            {
              key: "invoices",
              label: `Invoices (${docs.invoices.length})`,
              content: docs.invoices.length ? (
                <ul className="divide-y rounded-lg border bg-card">
                  {docs.invoices.map((i) => (
                    <li key={i.id} className={i.status === "cancelled" ? "opacity-60" : ""}>
                      <Link href={`/accounts/invoices/${i.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted">
                        <span className="font-mono font-medium">{i.number}</span>
                        <span className="text-xs text-muted-foreground">{longDay(i.issueDate)}</span>
                        {i.status === "cancelled" && <span className="text-xs text-red-700 dark:text-red-400">cancelled</span>}
                        <span className="ml-auto tabular-nums">{money(i.subtotal)}</span>
                        <span className="w-28 text-right text-xs text-muted-foreground tabular-nums">{i.status === "cancelled" ? "" : i.total - i.paid > 0 ? `${money(i.total - i.paid)} owed` : "paid"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                empty("No invoice yet. Press Invoice to bill this project.")
              ),
            },
            {
              key: "bills",
              label: `Bills (${docs.bills.length})`,
              content: docs.bills.length ? <CostList rows={docs.bills} /> : empty("No supplier bill booked to this project yet."),
            },
            {
              key: "expenses",
              label: `Expenses (${docs.expenses.length})`,
              content: docs.expenses.length ? <CostList rows={docs.expenses} /> : empty("No expense booked to this project yet."),
            },
          ]}
        />
      </div>
    </div>
  );
}

function CostList({ rows }: { rows: { id: number; number: string; billDate: string; payee: string; category: string; subtotal: number; status: string; description: string }[] }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((b) => (
        <li key={b.id} className={b.status === "void" ? "opacity-60" : ""}>
          <Link href={`/accounts/bills/${b.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm hover:bg-muted">
            <span className="font-mono font-medium">{b.number}</span>
            <span className="text-xs text-muted-foreground">{longDay(b.billDate)}</span>
            <span className="min-w-0 flex-1 truncate">
              {b.payee}
              <span className="text-muted-foreground"> · {b.description || categoryLabel(b.category)}</span>
            </span>
            {b.status === "void" && <span className="text-xs text-red-700 dark:text-red-400">void</span>}
            <span className="tabular-nums">{money(b.subtotal)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
