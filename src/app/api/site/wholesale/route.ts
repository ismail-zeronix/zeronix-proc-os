import { guardSite, siteJson } from "@/lib/website/site-key";
import { publicWholesale } from "@/lib/website/wholesale";

/** The /wholesale table: `?category=laptop&brand=HP&q=i7&page=2`. Product facts only, no prices or suppliers. */
export async function GET(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  return siteJson(
    await publicWholesale({
      category: q.get("category") || undefined,
      brand: q.get("brand") || undefined,
      q: (q.get("q") || "").slice(0, 80),
      page: Number(q.get("page")) || 1,
    }),
  );
}
