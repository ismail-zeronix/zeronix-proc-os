import { and, eq, isNull } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { zeronixFeatures } from "@/lib/edition";
import { ALLOWED_TYPES, extOf, MAX_FILE_BYTES, sizeLabel } from "@/lib/file-folders";
import { saveFile } from "@/lib/files-store";
import { currentOrgId, withOrg } from "@/lib/org";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Uploads attachments or completion evidence to a Strategy plan or task (multipart: `file` (repeatable), `itemId`,
 * `kind` = file | evidence). Founders only; the rows live in strategy_files, never in the Files app.
 */
export async function POST(req: NextRequest) {
  if (!zeronixFeatures()) return fail("Not found", 404);
  const access = await loadAccess();
  if (!access?.founder || !access.apps.includes("strategy")) return fail("Not found", 404);
  if (!(await isPunchedIn(access.user.id))) return fail(NOT_PUNCHED_IN, 403);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Upload the files as multipart form data.", 400);
  }
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return fail("Choose a file.", 400);
  if (files.length > 10) return fail("Upload at most 10 files at a time.", 400);
  const itemId = Number(form.get("itemId") ?? 0);
  const kind = form.get("kind") === "evidence" ? "evidence" : "file";
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return fail(`"${f.name}" is ${sizeLabel(f.size)}. The limit is ${sizeLabel(MAX_FILE_BYTES)} per file.`, 413);
    if (!ALLOWED_TYPES[extOf(f.name)]) return fail(`"${f.name}" is not a type the portal keeps (PDF, images, Word, Excel, PowerPoint, CSV, text, zip, email).`, 415);
  }
  const orgId = await currentOrgId();
  const I = schema.strategyItems;
  const [item] = Number.isInteger(itemId) && itemId > 0 ? await db.select({ id: I.id, planId: I.planId }).from(I).where(and(eq(I.organizationId, orgId), eq(I.id, itemId), isNull(I.archivedAt))) : [];
  if (!item) return fail("That plan or task no longer exists.", 404);

  const saved: { id: number; name: string }[] = [];
  for (const f of files) {
    const ext = extOf(f.name);
    const storedName = await saveFile(Buffer.from(await f.arrayBuffer()), ext);
    const name = f.name.replace(/[\/\r\n]/g, "_").slice(0, 200);
    const row = await withOrg(orgId, async (tx) => {
      const [r] = await tx
        .insert(schema.strategyFiles)
        .values({ organizationId: orgId, itemId: item.id, kind, name, storedName, mime: ALLOWED_TYPES[ext], size: f.size, uploadedBy: access.user.id })
        .returning({ id: schema.strategyFiles.id, name: schema.strategyFiles.name });
      await tx.insert(schema.strategyEvents).values({ organizationId: orgId, userId: access.user.id, kind: "file", planId: item.planId, itemId: item.id, body: `${kind === "evidence" ? "Evidence" : "File"} added: ${name}` });
      return r;
    });
    saved.push(row);
  }
  return NextResponse.json({ files: saved });
}
