import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { allowed } from "@/lib/access/guard";
import { columnFields, isImportKind, KINDS } from "@/lib/import-center/kinds";
import { mayImport, myFields } from "@/lib/import-center/load";

/** An empty Excel sheet with our own headings, and a second sheet that says what goes in each column. */
export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get("kind");
  const access = await allowed("books.edit", "customers.make", "suppliers.make", "items.make");
  if (!access || !isImportKind(kind) || !mayImport(access, kind)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const def = KINDS[kind];
  const fields = columnFields(myFields(access, kind));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(def.label.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(fields.map((f) => f.label));
  ws.getRow(1).font = { bold: true };
  fields.forEach((f, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(14, f.label.length + 4);
    // numbers with leading zeros, phones and codes stay as they are typed
    if (!f.type) col.numFmt = "@";
    if (f.type === "date") col.numFmt = "dd/mm/yyyy";
  });
  const help = wb.addWorksheet("How to fill it");
  help.addRow(["Column", "Needed", "What goes in it"]);
  help.getRow(1).font = { bold: true };
  for (const f of fields) help.addRow([f.label, f.required ? "Yes" : "", f.hint ?? (f.type === "date" ? "Day, month, year" : "")]);
  [34, 10, 60].forEach((width, i) => (help.getColumn(i + 1).width = width));
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${kind.replace(/_/g, "-")}-template.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
