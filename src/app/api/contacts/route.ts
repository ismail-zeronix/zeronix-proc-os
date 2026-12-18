import { type NextRequest } from "next/server";
import { allowed } from "@/lib/access/guard";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { contactsOfCompany } from "@/lib/sales-data";

/** The people at one company, for the contact picker (only for companies the person may see). */
export async function GET(req: NextRequest) {
  const access = await allowed("leads.see", "quotes.see");
  if (!access) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const companyId = Number(req.nextUrl.searchParams.get("companyId"));
  if (!Number.isInteger(companyId) || companyId < 1) return Response.json({ contacts: [] });
  if (!(await canSeeCompany(viewerOf(access), companyId))) return Response.json({ contacts: [] });
  return Response.json({ contacts: await contactsOfCompany(companyId) });
}
