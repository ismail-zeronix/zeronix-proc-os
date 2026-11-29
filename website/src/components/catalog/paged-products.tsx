import type { SiteProductSummary } from "@/lib/contract";
import { ProductGrid } from "./page-parts";
import { Pagination } from "./pagination";

/**
 * At most PRODUCTS_PER_PAGE product cards on any list page (owner 2026-11-29: never more than 15 at once), with the
 * shared page numbers under them. Pages are real addresses (?page=2), so search engines and the back button follow.
 */
export const PRODUCTS_PER_PAGE = 15;

/** The 1-based ?page= value, never below 1. */
export function pageParam(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 1 ? n : 1;
}

export function PagedProducts({
  products,
  page,
  href,
  labels,
  label = "Product pages",
}: {
  products: SiteProductSummary[];
  page: number;
  /** The address of page n (page 1 without ?page). */
  href: (n: number) => string;
  labels?: Record<string, string>;
  label?: string;
}) {
  const pages = Math.max(1, Math.ceil(products.length / PRODUCTS_PER_PAGE));
  const current = Math.min(page, pages);
  const shown = products.slice((current - 1) * PRODUCTS_PER_PAGE, current * PRODUCTS_PER_PAGE);
  return (
    <div className="grid gap-4">
      <ProductGrid products={shown} labels={labels} />
      {pages > 1 && (
        <div className="grid justify-items-center gap-1">
          <Pagination page={current} pages={pages} href={href} label={label} />
          <p className="text-xs text-muted-ink">
            {(current - 1) * PRODUCTS_PER_PAGE + 1}–{(current - 1) * PRODUCTS_PER_PAGE + shown.length} of {products.length} models
          </p>
        </div>
      )}
    </div>
  );
}
