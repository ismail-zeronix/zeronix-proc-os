import { eq, sql } from "drizzle-orm";
import { FilePlus2, HandCoins, ReceiptText } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { UrlTabs } from "@/components/url-tabs";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { projectDocs, projectMoney } from "@/lib/project-money";
import { projectStatusLabel } from "@/lib/projects";
import { projectOfDeal } from "@/lib/projects-data";
import { categoryLabel } from "@/lib/purchases";
import { longDay, money, round2 } from "@/lib/quotation";

export const metadata = { title: "Project · Zeronix Accounts" };

/** One project from the money side: what was agreed, invoiced and received, every bill and expense booked to it, and profit. */
export default async function AccountsProjectPage({ params, searchParams }: PageProps<"/accounts/projects/[id]">) {
  await requireFinance();
  const dealId = Number((await params).id);
  if (!Number.isInteger(dealId) || dealId < 1) notFound();
  const [[p], docs, project, [boq]] = await Promise.all([
    projectMoney(dealId),
    projectDocs(dealId),
    projectOfDeal(dealId),
    db
      .select({
        lines: sql<number>`count(*)::int`,
        cost: sql<number>`coalesce(sum(${schema.dealItems.qty} * ${schema.dealItems.costAed}), 0)::float`,
        price: sql<number>`coalesce(sum(${schema.dealItems.qty} * ${schema.dealItems.unitPriceAed}), 0)::float`,
      })
      .from(schema.dealItems)
      .where(eq(schema.dealItems.dealId, dealId)),
  ]);
  if (!p) notFound();
  const costs = round2(p.bills + p.expenses);
  const owed = round2(docs.invoices.filter((i) => i.status !== "cancelled").reduce((s, i) => s + i.total - i.paid, 0));
  const empty = (what: string) => <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{what}</p>;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <BackButton fallback="/accounts/projects" />
        <div className="grid min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">
            {p.number} · {p.title}
          </h1>
          <span className="truncate text-xs text-muted-foreground">
            <Link href={`/accounts/customers/${p.companyId}`} className="hover:underline">
              {p.companyName}
            </Link>{" "}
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
        <Button size="sm" nativeButton={false} render={<Link href={`/accounts/invoices/new?project=${dealId}`} />}>
          <FilePlus2 /> Invoice
        </Button>
      </div>

      <StatStrip
        items={[
          { label: "Agreed", value: p.contract ? money(p.contract) : "-", hint: "Before VAT" },
          { label: "Invoiced", value: money(p.invoiced), hint: `${money(p.received)} received${owed > 0 ? ` · ${money(owed)} owed` : ""}` },
          { label: "Bills + expenses", value: money(costs), hint: `${money(p.bills)} bills · ${money(p.expenses)} expenses` },
          { label: "Profit", value: money(p.profit), hint: "From the ledger" },
        ]}
      />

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
          {
            key: "summary",
            label: "Budget",
            content: (
              <div className="grid gap-2 rounded-lg border bg-card p-3 text-sm sm:grid-cols-2">
                {boq?.lines ? (
                  <>
                    <Row label="BOQ selling price" value={money(boq.price)} />
                    <Row label="Invoiced so far" value={money(p.invoiced)} />
                    <Row label="BOQ cost budget" value={money(boq.cost)} />
                    <Row label="Spent so far (bills + expenses)" value={money(costs)} warn={costs > boq.cost && boq.cost > 0} />
                    <Row label="Budget left" value={money(round2(boq.cost - costs))} warn={boq.cost - costs < 0} />
                    <Row label="Profit in the BOQ" value={money(round2(boq.price - boq.cost))} />
                  </>
                ) : (
                  <p className="text-muted-foreground sm:col-span-2">No BOQ for this project. A BOQ made in the Projects app shows its budget here against what is spent.</p>
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

function Row({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b py-1 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular-nums ${warn ? "font-medium text-red-700 dark:text-red-400" : ""}`}>{value}</span>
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
