import { type NextRequest } from "next/server";
import { allowed } from "@/lib/access/guard";
import { fafFile } from "@/lib/ledger/vat";
import { currentOrgId, orgProfile } from "@/lib/org";

const isDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The FTA Audit File for a period. Only for people who file VAT: it carries the whole general ledger. */
export async function GET(req: NextRequest) {
  if (!(await allowed("vat.make"))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  // a file of the UAE Federal Tax Authority: other countries have none
  if ((await orgProfile()).taxRegime !== "AE_VAT") return Response.json({ error: "Not available" }, { status: 404 });
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  if (!isDay(from) || !isDay(to) || from > to) return Response.json({ error: "Pick a period" }, { status: 400 });
  const csv = await fafFile(await currentOrgId(), from, to);
  return new Response(csv, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="FAF ${from} to ${to}.csv"`,
    },
  });
}
