import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { LIST_PAGE } from "@/components/list-page";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireApp } from "@/lib/auth/session";
import { listCollections } from "@/lib/website/collections";
import { CollectionBulkActions } from "../bulk-actions";
import { StatusBadge } from "../status-badge";

export const metadata = { title: "Collections · Zeronix Website" };

/**
 * Reusable product sets with their own page at /collections/slug ("AI laptops in the UAE", "Laptops under AED 3,000"):
 * evergreen pages for search and AI assistants, and the product source of campaign pages.
 */
export default async function CollectionsPage({ searchParams }: PageProps<"/website/collections">) {
  const { user } = await requireApp("website");
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const all = await listCollections();
  const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const isAdmin = user.role === "admin";
  return (
    <div className={LIST_PAGE}>
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold">Collections</h1>
        <span className="hidden text-xs text-muted-foreground sm:inline">Product sets with their own page at /collections/slug, for search and campaigns</span>
        <span className="ml-auto" />
        <Button size="sm" nativeButton={false} render={<Link href="/website/collections/new" />}>
          <Plus /> New collection
        </Button>
      </div>
      <DataTable
        noun="collection"
        total={all.length}
        empty="No collections yet. Make one for a buyer's question a category cannot answer, such as AI laptops or laptops under AED 3,000."
        selectable={isAdmin}
        actions={isAdmin ? <CollectionBulkActions /> : undefined}
        pager={<Pager path="/website/collections" params={sp} page={page} total={all.length} showSingle />}
        columns={[{ label: "Name" }, { label: "Web address" }, { label: "Products", className: "text-right" }, { label: "In search" }, { label: "Status" }]}
        rows={rows.map((r) => ({
          id: r.id,
          href: `/website/collections/${r.id}`,
          cells: [
            <Link key="n" href={`/website/collections/${r.id}`} className="font-medium hover:underline">
              {r.name}
            </Link>,
            <span key="a" className="text-muted-foreground">
              /collections/{r.slug}
            </span>,
            <span key="p" className="tabular-nums">
              {r.products ?? "–"}
            </span>,
            r.status !== "published" ? (
              <span key="i" className="text-xs text-muted-foreground">
                –
              </span>
            ) : r.indexable ? (
              <Badge key="i" className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">
                Yes
              </Badge>
            ) : (
              <Badge key="i" variant="outline" title="Published but noindex until the checks in the editor pass">
                Not yet
              </Badge>
            ),
            <StatusBadge key="s" status={r.status} />,
          ],
        }))}
      />
    </div>
  );
}
