import { NextResponse, type NextRequest } from "next/server";
import { allowed } from "@/lib/access/guard";
import { assertWritable } from "@/lib/auth/session";
import { readList } from "@/lib/import-center/file";
import { isImportKind } from "@/lib/import-center/kinds";
import { createBatch, mayImport, myFields } from "@/lib/import-center/load";
import { UserError } from "@/lib/user-error";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * A file for the import centre (multipart: `file`, `kind`, and `sheet` when the workbook has several lists). Answers with
 * the import to check, or the names of the sheets to choose from. A route and not an action, because a list can be larger
 * than a server action takes.
 */
export async function POST(req: NextRequest) {
  const access = await allowed("books.edit", "customers.make", "suppliers.make", "items.make");
  if (!access) return fail("Please sign in again.", 401);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("The file did not arrive. Try again.", 400);
  }
  const kind = form.get("kind");
  const file = form.get("file");
  if (!isImportKind(kind) || !mayImport(access, kind)) return fail("You may not bring in this list.", 403);
  if (!(file instanceof File)) return fail("Choose a file.", 400);
  try {
    await assertWritable(access);
    const list = await readList(file, kind, myFields(access, kind), String(form.get("sheet") ?? "") || undefined);
    if ("sheets" in list) return NextResponse.json({ sheets: list.sheets });
    return NextResponse.json({ id: await createBatch(access, kind, file.name, list) });
  } catch (e) {
    if (e instanceof UserError) return fail(e.message, 400);
    throw e;
  }
}
