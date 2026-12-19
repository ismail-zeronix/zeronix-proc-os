import { type NextRequest } from "next/server";
import { allowed } from "@/lib/access/guard";
import { can, seesCosts } from "@/lib/auth/session";
import { searchItems } from "@/lib/items-data";

/**
 * Items for the line pickers on quotes, orders, invoices and bills: anyone who sees items. Purchase prices
 * and selling prices only for those who may see them.
 */
export async function GET(req: NextRequest) {
  const access = await allowed("items.see", "quotes.make", "bills.make", "expenses.make", "projects.edit", "leads.edit");
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  return Response.json({ items: await searchItems(q, { costs: seesCosts(access), prices: can(access, "prices.see"), usual: req.nextUrl.searchParams.get("usual") === "1" }) });
}
