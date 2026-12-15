import { collectionsFromCategory } from "@/lib/website/collections";
import { publicCategory } from "@/lib/website/site-catalog";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** A category with its published products, the brand / industry filters and the collections drawn from it. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/categories/[slug]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const data = await publicCategory((await ctx.params).slug);
  if (!data) return siteJson({ error: "Not found" }, 404);
  const collections = await collectionsFromCategory(data.slug, (data.subcategories ?? []).map((s) => s.slug)).catch(() => []);
  return siteJson(collections.length ? { ...data, collections } : data);
}
