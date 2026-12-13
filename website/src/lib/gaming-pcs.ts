import "server-only";
import { getCategory } from "./api";
import type { SiteCategoryPage, SiteProductSummary } from "./contract";

/**
 * The gaming PCs (owner 2026-12-13): ordinary products in the Gaming PCs category and its sub-categories (Budget, 1080p,
 * 1440p, 4K, Flagship…), added and priced by the owner in Website › Products. No build list in code.
 */
export const GAMING_PCS = "gaming-pcs";

const priceOf = (p: SiteProductSummary) => (p.price ? Number(p.price) : Number.POSITIVE_INFINITY);
export const cheapestFirst = <T extends SiteProductSummary>(list: T[]) => [...list].sort((a, b) => priceOf(a) - priceOf(b));

/** A category's own products plus those of its sub-categories (a parent such as Gaming PCs holds none itself). */
export async function withSubcategories(c: SiteCategoryPage): Promise<SiteCategoryPage["products"]> {
  const subs = c.subcategories ?? [];
  if (!subs.length) return c.products;
  const pages = await Promise.all(subs.map((s) => getCategory(s.slug).catch(() => null)));
  return [...c.products, ...pages.flatMap((p) => p?.products ?? [])];
}

/** Every gaming PC, cheapest first, and the sub-categories with their "from" price. */
export async function loadGamingPcs(): Promise<{ subs: NonNullable<SiteCategoryPage["subcategories"]>; products: SiteProductSummary[] }> {
  const parent = await getCategory(GAMING_PCS).catch(() => null);
  if (!parent) return { subs: [], products: [] };
  return { subs: parent.subcategories ?? [], products: cheapestFirst(await withSubcategories(parent)) };
}
