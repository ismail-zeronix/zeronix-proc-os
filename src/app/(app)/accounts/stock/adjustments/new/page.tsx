import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { requireAccountant, requireStock } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { stockItemOptions, stockStartInfo } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { projectShelfItems } from "@/lib/project-money";
import { projectOptions } from "@/lib/purchases-data";
import { addDays } from "@/lib/quotation";
import { AdjustmentForm } from "../../stock-ui";

export const metadata = { title: "New stock adjustment · Zeronix Accounts" };

/** `?project=`: office stock used on that project, with the items its invoices name that are still in stock. */
export default async function NewAdjustmentPage({ searchParams }: PageProps<"/accounts/stock/adjustments/new">) {
  await Promise.all([requireStock(), requireAccountant()]);
  const orgId = await currentOrgId();
  const wanted = Number((await searchParams).project);
  const [start, items, projects] = await Promise.all([stockStartInfo(orgId), stockItemOptions(orgId), projectOptions()]);
  const projectId = projects.some((p) => p.id === wanted) ? wanted : null;
  const used = projectId ? await projectShelfItems(projectId) : [];
  const today = dubaiToday();
  const minDate = [start.stockStart, start.lockDate ? addDays(start.lockDate, 1) : null].filter((d): d is string => !!d).sort().pop() ?? today;
  return (
    <div className="grid max-w-4xl gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback="/accounts/stock/adjustments" />
        <h1 className="text-base font-semibold">New stock adjustment</h1>
      </div>
      {start.stockStart ? (
        <AdjustmentForm key={projectId ?? 0} today={today} minDate={minDate} items={items} projects={projects} projectId={projectId} used={used} />
      ) : (
        <p className="rounded-lg border p-4 text-sm">
          Stock has not started yet. Start it with the opening count in{" "}
          <Link href="/accounts/settings/stock" className="underline">
            Accounts › Settings › Stock
          </Link>
          .
        </p>
      )}
    </div>
  );
}
