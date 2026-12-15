import { Plus, X } from "lucide-react";
import Link from "next/link";
import { Pager, PAGE_SIZE, pageParam } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { requireApp } from "@/lib/auth/session";
import { ago } from "@/lib/format";
import { listBrands, listCategories, listProducts, type ProductFilter } from "@/lib/website/catalog";
import { getStore } from "@/lib/website/store";
import { listBadges } from "@/lib/website/badges";
import { BadgeChip } from "../settings/badges/badges-form";
import { SaleCell } from "./sale-cell";
import { ProductBulkActions, ProductFilters } from "../bulk-actions";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "../status-badge";
import { pictureQueueStatus } from "@/lib/website/picture-queue";
import { ListingImport } from "./listing-import";
import { PictureProgress } from "./picture-progress";
import { ProductUpload } from "./product-upload";
import { LIST_PAGE } from "@/components/list-page";

export const metadata = { title: "Products · Zeronix Website" };

const STATUSES = ["draft", "published", "archived"] as const;

export default async function ProductsPage({ searchParams }: PageProps<"/website/products">) {
  const { user } = await requireApp("website");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const page = pageParam(sp.page);
  const category = one(sp.category);
  const filter: ProductFilter = {
    q: one(sp.q).trim().slice(0, 120) || undefined,
    status: STATUSES.find((s) => s === one(sp.status)),
    categoryId: category !== "" && Number.isInteger(Number(category)) && Number(category) >= 0 ? Number(category) : undefined,
    // from the Brands list's product counts
    brandId: Number.isInteger(Number(one(sp.brand))) && Number(one(sp.brand)) > 0 ? Number(one(sp.brand)) : undefined,
  };
  const [{ rows, total }, store, categories, pictures, brands, badges] = await Promise.all([listProducts({ ...filter, page, pageSize: PAGE_SIZE }), getStore(), listCategories(), pictureQueueStatus(), filter.brandId ? listBrands() : Promise.resolve([]), listBadges()]);
  // eslint-disable-next-line react-hooks/purity -- a server render: sale and badge states are judged once, at render time
  const now = Date.now();
  const brandName = brands.find((b) => b.id === filter.brandId)?.name;
  // the URL without the brand, for the chip's remove button
  const withoutBrand = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (k === "brand" || k === "page" || typeof v !== "string" ? [] : [[k, v]])));
  const categoryOptions = categories.map((c) => ({ id: c.id, name: c.name }));

  return (
    <div className={LIST_PAGE}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold">Products</h1>
        <span className="text-xs text-muted-foreground">Import a listing, upload a product .md, or add one by hand</span>
        <span className="ml-auto" />
        <ListingImport markup={store.markupPercent} />
        <ProductUpload />
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/website/products/new" />}>
          <Plus /> New product
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ProductFilters categories={categoryOptions} />
        {filter.brandId && (
          <Link href={`/website/products${withoutBrand.size ? `?${withoutBrand}` : ""}`} className="inline-flex items-center gap-1 rounded-md border bg-muted px-2 py-1 text-xs hover:bg-muted/70" title="Show every brand">
            Brand: {brandName ?? filter.brandId} <X className="size-3" aria-hidden />
          </Link>
        )}
      </div>
      <PictureProgress key={`${pictures.done}-${pictures.failed}-${pictures.waiting}-${pictures.failedAll}-${pictures.pausedUntil}`} initial={pictures} />
      <DataTable
        noun="product"
        total={total}
        empty={filter.q || filter.status || filter.categoryId !== undefined || filter.brandId ? "No products match these filters." : "No products yet. Import a listing or upload a product .md."}
        actions={<ProductBulkActions filter={filter} categories={categoryOptions} canDelete={user.role === "admin"} badges={badges.map((b) => ({ id: b.id, label: b.label }))} />}
        pager={<Pager path="/website/products" params={sp} page={page} total={total} showSingle />}
        columns={[
          { label: "Product" },
          { label: "Part number" },
          { label: "Brand" },
          { label: "Category" },
          { label: "Price", className: "text-right whitespace-nowrap" },
          { label: "Sale price", className: "text-right whitespace-nowrap" },
          { label: "Specs", className: "text-right" },
          { label: "Pictures", className: "text-right" },
          { label: "Industries", className: "text-right" },
          { label: "Status" },
          { label: "Updated", className: "whitespace-nowrap" },
        ]}
        rows={rows.map((r) => ({
          id: r.id,
          cells: [
            <span key="n" className="inline-flex flex-wrap items-center gap-1.5">
              <Link href={`/website/products/${r.id}`} className="font-medium hover:underline">
                {r.name}
              </Link>
              {r.badges.map((b) => {
                const def = badges.find((x) => x.id === b.id);
                const ended = !!b.until && new Date(b.until).getTime() < now;
                return def && !ended ? <BadgeChip key={b.id} label={def.label} color={def.color} className="h-4 px-1 text-[0.625rem]" /> : null;
              })}
            </span>,
            <span key="m" className="text-muted-foreground">
              {r.mpn}
            </span>,
            r.brand ?? "—",
            r.category ?? <span className="text-amber-700 dark:text-amber-500">Pick one</span>,
            <span key="p" className="tabular-nums">
              {r.priceMode === "public" && r.listPrice ? `AED ${Number(r.listPrice).toLocaleString("en-US")}` : <span className="text-muted-foreground">Quote</span>}
            </span>,
            <SaleCell key="sp" listPrice={r.priceMode === "public" ? r.listPrice : null} salePrice={r.salePrice} startsAt={r.saleStartsAt} endsAt={r.saleEndsAt} now={now} />,
            <span key="s" className="tabular-nums">
              {r.specs}
            </span>,
            r.images > 0 ? (
              <span key="i" className="tabular-nums">
                {r.images}
              </span>
            ) : r.pictureStatus === "fetching" ? (
              <span key="i" className="animate-pulse text-muted-foreground">
                Fetching…
              </span>
            ) : r.pictureStatus === "queued" ? (
              <span key="i" className="text-muted-foreground" title={r.pictureError || "Waiting its turn in the picture queue (see the bar above the list)"}>
                Queued
              </span>
            ) : r.pictureStatus === "failed" ? (
              <span key="i" className="text-red-700 dark:text-red-400" title={r.pictureError ?? ""}>
                Failed
              </span>
            ) : (
              <span key="i" className="text-amber-700 dark:text-amber-500">
                None
              </span>
            ),
            <span key="d" className="tabular-nums">
              {r.industries}
            </span>,
            <StatusBadge key="st" status={r.status} />,
            <span key="u" className="text-muted-foreground">
              {ago(r.updatedAt)}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
