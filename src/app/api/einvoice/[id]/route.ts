import { type NextRequest } from "next/server";
import { can, loadAccess } from "@/lib/auth/session";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { einvoiceFor, einvoicingOn } from "@/lib/tax/einvoice-ae-data";

/**
 * The electronic invoice file (UBL XML) of an invoice, or with ?cn= of one of its credit notes, for whoever may see the
 * invoice. Given even when something is missing, so it can be tried with a provider's checker; the panel says what is.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/einvoice/[id]">) {
  const access = await loadAccess();
  if (!access || !can(access, "invoices.see")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1 || !(await einvoicingOn())) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await canSeeInvoice(viewerOf(access), id))) return Response.json({ error: "Not found" }, { status: 404 });
  const cn = Number(req.nextUrl.searchParams.get("cn")) || null;
  const e = await einvoiceFor(id, cn);
  if (!e) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(e.xml, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${e.fileName.replace(/[^\w.\- ]/g, "_")}"`,
    },
  });
}
