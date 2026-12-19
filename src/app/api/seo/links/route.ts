import { NextResponse, type NextRequest } from "next/server";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { importLinks } from "@/lib/website/backlinks";
import { decodeText, linksFromCsv } from "@/lib/website/seo-links-core";
import { projectByDomain } from "@/lib/website/seo-projects";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
/** Ahrefs writes about 2 KB a link, so this is over 4,000 links. */
const MAX_BYTES = 9 * 1024 * 1024;

/**
 * SEO › Backlinks › Import: an Ahrefs "Backlinks" or a Search Console links export (multipart: `file`, `site`). A route
 * and not a server action, because those stop at 1 MB.
 */
export async function POST(req: NextRequest) {
  const access = await loadAccess();
  if (!access?.apps.includes("seo")) return fail("You do not have access to SEO.", 401);
  if (!(await isPunchedIn(access.user.id))) return fail(NOT_PUNCHED_IN, 403);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("The file could not be read. It can be up to 9 MB.", 400);
  }
  const project = await projectByDomain(String(form.get("site") ?? ""));
  if (!project) return fail("This project no longer exists.", 404);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choose a .csv file.", 400);
  if (file.size > MAX_BYTES) return fail("The file can be up to 9 MB.", 413);
  const found = linksFromCsv(decodeText(await file.arrayBuffer()), project.domain);
  if (!found) return fail("This is not a links export. Use the Backlinks export from Ahrefs, or Links › Export external links › Latest links from Search Console, as .csv.", 400);
  if (!found.rows.length) return fail(`No links to ${project.domain} in this file. Is it an export of another website?`, 400);
  return NextResponse.json({ source: found.source, ...(await importLinks(project, found)) });
}
