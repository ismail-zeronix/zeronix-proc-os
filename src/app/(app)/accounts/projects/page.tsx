import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { matching, pageOf, readList, sortRows } from "@/lib/list-params";
import { projectMoney, type ProjectMoney } from "@/lib/project-money";
import { projectStatusLabel } from "@/lib/projects";
import { money, round2 } from "@/lib/quotation";
import { NewProjectDialog } from "./projects-ui";

export const metadata = { title: "Projects · Zeronix Accounts" };

const PATH = "/accounts/projects";

/** What the books charged to it: goods, services and expenses. */
const costs = (p: ProjectMoney) => round2(p.books.materials + p.books.services + p.books.other);

/** The Projects app's projects from the money side: agreed, invoiced, received, costs and profit of each, from the books. */
export default async function AccountsProjectsPage({ searchParams }: PageProps<"/accounts/projects">) {
  await requireFinance();
  const sp = await searchParams;
  const list = readList(sp, ["number", "contract", "invoiced", "costs", "profit"], { sort: "number", dir: "desc" });
  const [everyone, types] = await Promise.all([
    projectMoney(),
    db.select({ key: schema.projectTypes.key, label: schema.projectTypes.label }).from(schema.projectTypes).where(eq(schema.projectTypes.isActive, true)).orderBy(asc(schema.projectTypes.position)),
  ]);
  const all = matching(everyone, list.q, (p) => [p.number, p.title, p.companyName]);
  const sorted = list.sort === "number" && list.dir === "desc" ? all : sortRows(all, { number: (p) => p.number, contract: (p) => p.contract, invoiced: (p) => p.invoiced, costs: (p) => costs(p), profit: (p) => p.profit }, list);
  const rows = pageOf(sorted, list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  const sum = (f: (p: (typeof everyone)[number]) => number) => money(everyone.reduce((s, p) => s + f(p), 0));
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Projects" meta={`${everyone.length} projects · invoiced ${sum((p) => p.invoiced)} · costs ${sum(costs)}`}>
        <ListSearch placeholder="Search ZPJ, name or customer" />
        <NewProjectDialog types={types} defaultOpen={sp.new === "1"} />
      </PageToolbar>
      <DataTable
        noun="project"
        total={all.length}
        acrossPages={false}
        pager={<ListPager path={PATH} sp={sp} list={list} total={all.length} />}
        empty="No projects yet. Press New project, or open one in the Projects app."
        columns={[
          { label: head("Project", "number") },
          { label: head("Agreed", "contract", "right"), className: "hidden text-right md:table-cell" },
          { label: head("Invoiced", "invoiced", "right"), className: "text-right" },
          { label: "Received", className: "hidden text-right lg:table-cell" },
          { label: head("Costs", "costs", "right"), className: "text-right" },
          { label: head("Profit", "profit", "right"), className: "text-right" },
        ]}
        rows={rows.map((p) => ({
          id: p.dealId,
          href: `${PATH}/${p.dealId}`,
          cells: [
            <div key="n" className="max-w-80">
              <Link href={`${PATH}/${p.dealId}`} title={p.title} className="block truncate font-medium hover:underline">
                {p.number} · {p.title}
              </Link>
              <div className="truncate text-xs text-muted-foreground">
                {p.companyName} · {p.stage === "lost" ? "Lost" : projectStatusLabel(p.status)}
              </div>
            </div>,
            <span key="c" className="tabular-nums">
              {p.contract ? money(p.contract) : "-"}
            </span>,
            <span key="i" className="tabular-nums">
              {p.invoiced ? money(p.invoiced) : "-"}
            </span>,
            <span key="r" className="tabular-nums">
              {p.received ? money(p.received) : "-"}
            </span>,
            <div key="k" className="tabular-nums">
              {costs(p) ? money(costs(p)) : "-"}
              {p.books.waiting > 0 && <div className="text-xs text-muted-foreground">{money(p.books.waiting)} not charged yet</div>}
            </div>,
            <span key="p" className={`font-medium tabular-nums ${p.profit < 0 ? "text-red-700 dark:text-red-400" : ""}`}>
              {p.profit || p.invoiced ? money(p.profit) : "-"}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
