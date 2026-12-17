import { NextResponse } from "next/server";
import { ipFromHeaders } from "@/lib/client-ip";
import { MAX_FILE_BYTES, sizeLabel } from "@/lib/file-folders";
import { keepScans, MAX_SCANS, scanLinkOpen, scanType, type Scan } from "@/lib/mcp/bill-scan";
import { allow } from "@/lib/webchat/public";

/**
 * The scan of a bill Claude entered (lib/mcp/bill-scan.ts): POST multipart `file`, with the one-time token of
 * create_draft_bill in the address. No sign-in: the token is what allows it.
 */
export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const GONE = "This upload link was used already, ran out, or its draft is gone. Add the scan on the draft in the portal instead.";

export async function POST(req: Request) {
  if (!allow(`bill-scan:${ipFromHeaders(req.headers)}`, 20, 60_000)) return fail("Too many uploads; wait a minute.", 429);
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!(await scanLinkOpen(token))) return fail(GONE, 410);
  const size = Number(req.headers.get("content-length"));
  if (!size) return fail("Send the file with its length (Content-Length).", 411);
  if (size > MAX_FILE_BYTES) return fail(`The upload is too large. The limit is ${sizeLabel(MAX_FILE_BYTES)}.`, 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('Upload the scan as multipart form data, in the field "file".', 400);
  }
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return fail('Upload the scan as multipart form data, in the field "file".', 400);
  if (files.length > MAX_SCANS) return fail(`Upload at most ${MAX_SCANS} files.`, 400);
  const scans: Scan[] = [];
  for (const f of files) {
    const data = Buffer.from(await f.arrayBuffer());
    const ext = scanType(data);
    if (!ext) return fail(`"${f.name.slice(0, 100)}" is not a PDF, PNG, JPG or WEBP. The link still works: send the right file.`, 415);
    scans.push({ name: f.name, data, ext });
  }
  if (!(await keepScans(token, scans))) return fail(GONE, 410);
  return NextResponse.json({ done: true, files: scans.length });
}
