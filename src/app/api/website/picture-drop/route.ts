import { NextResponse, type NextRequest } from "next/server";
import { isPunchedIn, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { MAX_IMAGE_BYTES } from "@/lib/website/catalog";
import { dropPictures, helperUser, type DropFile } from "@/lib/website/picture-helper";
import { HELPER_MAX_FILES, HELPER_SHOP_HOST, shopPageUrl } from "@/lib/website/picture-helper-core";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const fail = (error: string, status: number) => NextResponse.json({ ok: false, error, next: null }, { status });

/**
 * The browser picture helper (browser-helper/) sends the first pictures of the shop product page the owner opened in
 * their own browser: multipart `pageUrl`, `title` and up to 4 `file`s, with `Authorization: Bearer <helper key>` (made
 * in Website › Products › Picture helper). Open in proxy.ts: the key is the check, not a session cookie.
 */
export async function POST(req: NextRequest) {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const user = key ? await helperUser(key) : null;
  if (!user) return fail("This helper key is not valid. Create a new one in Website › Products › Picture helper and paste it into the helper's settings.", 401);
  if (!(await isPunchedIn(user.id))) return fail(NOT_PUNCHED_IN, 403);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Send the pictures as multipart form data.", 400);
  }
  const pageUrl = shopPageUrl(String(form.get("pageUrl") ?? ""));
  if (!pageUrl) return fail(`Only product pages on ${HELPER_SHOP_HOST} can send pictures.`, 400);
  const title = String(form.get("title") ?? "").slice(0, 500);
  const raw = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!raw.length) return fail("No pictures were found on this page.", 400);
  if (raw.length > HELPER_MAX_FILES) return fail(`Send at most ${HELPER_MAX_FILES} pictures.`, 400);
  const files: DropFile[] = [];
  for (const f of raw) {
    if (!TYPES.has(f.type)) return fail(`"${f.name}" is not a JPG, PNG or WebP picture.`, 415);
    if (f.size < 1000 || f.size > MAX_IMAGE_BYTES) return fail(`"${f.name}" is too small or over 8 MB.`, 413);
    files.push({ data: Buffer.from(await f.arrayBuffer()), mime: f.type });
  }

  try {
    const res = await dropPictures({ userId: user.id, userName: user.name, pageUrl, title, files });
    return NextResponse.json(res, { status: res.ok ? 200 : 409 });
  } catch (e) {
    console.error("[website] picture helper drop failed:", (e as Error).message);
    return fail("The portal could not save the pictures. Try again in a minute.", 500);
  }
}
