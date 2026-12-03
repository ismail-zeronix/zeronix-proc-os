import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { loadAccess } from "@/lib/auth/session";
import { zeronixFeatures } from "@/lib/edition";
import { extOf, INLINE_EXT } from "@/lib/file-folders";
import { readStoredFile } from "@/lib/files-store";
import { currentOrgId } from "@/lib/org";

/** Opens (PDF, images) or downloads a Strategy attachment. Founders only; anyone else gets "not found". */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/strategy/files/[id]">) {
  const notFound = NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!zeronixFeatures()) return notFound;
  const access = await loadAccess();
  if (!access?.founder || !access.apps.includes("strategy")) return notFound;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return notFound;
  const F = schema.strategyFiles;
  const [f] = await db
    .select()
    .from(F)
    .where(and(eq(F.organizationId, await currentOrgId()), eq(F.id, id)));
  if (!f) return notFound;
  let data: Buffer;
  try {
    data = await readStoredFile(f.storedName);
  } catch {
    return NextResponse.json({ error: "The file is missing on the server." }, { status: 410 });
  }
  const inline = INLINE_EXT.has(extOf(f.name)) && req.nextUrl.searchParams.get("download") !== "1";
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=300",
    },
  });
}
