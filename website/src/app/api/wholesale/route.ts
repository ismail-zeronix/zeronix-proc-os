import { getWholesale } from "@/lib/api";

/**
 * The wholesale list for the /wholesale tabs, brands, search and pages (components/wholesale/wholesale-list.tsx), from
 * the same cached portal read as the page itself. Product facts only: no prices or suppliers ever reach the site.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const data = await getWholesale({
    category: q.get("category") || undefined,
    brand: (q.get("brand") || "").slice(0, 60) || undefined,
    q: (q.get("q") || "").slice(0, 80) || undefined,
    page: Math.max(1, Math.min(500, Number(q.get("page")) || 1)),
  });
  return Response.json(data, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600" } });
}
