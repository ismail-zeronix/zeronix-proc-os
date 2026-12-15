import { NextResponse, type NextRequest } from "next/server";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { MAX_IMAGE_BYTES, saveSiteImageData } from "@/lib/website/catalog";
import { folderExists } from "@/lib/website/media-library";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Uploads pictures for the public site (multipart: `file`, repeatable, and `alt`). The browser has already made each one
 * smaller (lib/image-compress.ts). A route rather than a server action: server actions stop at 1 MB, and a large photo
 * stays bigger than that even as WebP. For the Website app and Admin › Media library.
 */
export async function POST(req: NextRequest) {
  const access = await loadAccess();
  if (!access || !(access.apps.includes("website") || access.apps.includes("admin"))) return fail("You do not have access to the site's pictures.", 401);
  if (!(await isPunchedIn(access.user.id))) return fail(NOT_PUNCHED_IN, 403);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Upload the pictures as multipart form data.", 400);
  }
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return fail("Choose a picture.", 400);
  if (files.length > 20) return fail("Upload at most 20 pictures at a time.", 400);
  const alt = String(form.get("alt") ?? "").trim();
  // the library folder to file them in (Admin › Media library); empty = the top of the library
  const folderRaw = Number(form.get("folder") ?? 0);
  const folderId = Number.isInteger(folderRaw) && folderRaw > 0 && (await folderExists(folderRaw)) ? folderRaw : null;
  for (const f of files) if (f.size > MAX_IMAGE_BYTES) return fail(`"${f.name}" is still over 8 MB after making it smaller. Use a smaller picture.`, 413);

  const saved = [];
  for (const f of files) {
    try {
      saved.push(await saveSiteImageData(Buffer.from(await f.arrayBuffer()), f.type, f.name.replace(/[\/\r\n]/g, "_"), alt, access.user.id, "", folderId));
    } catch (e) {
      return fail(`"${f.name}": ${(e as Error).message}`, 415);
    }
  }
  return NextResponse.json({ images: saved });
}
