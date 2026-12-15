import { collectionsWithProduct } from "@/lib/website/collections";
import { productReviews } from "@/lib/website/reviews";
import { publicProduct } from "@/lib/website/site-catalog";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** A product page: specs by template group, UAE notes, best-for industries, related products, the collections it is in. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/products/[slug]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const slug = (await ctx.params).slug;
  const data = await publicProduct(slug);
  if (!data) return siteJson({ error: "Not found" }, 404);
  // a broken collection must never take the product page down
  const [collections, reviews] = await Promise.all([collectionsWithProduct(data.slug).catch(() => []), productReviews(data.slug).catch(() => undefined)]);
  return siteJson({ ...data, ...(collections.length ? { collections } : {}), ...(reviews ? { reviews } : {}) });
}
