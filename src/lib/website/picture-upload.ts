import { compressImage, type Compressed } from "@/lib/image-compress";
import type { SiteImage } from "./types";

/** Browser side of a site picture upload: make it smaller first, then send it to /api/website-media. */

export const PICTURE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

export interface UploadedPicture {
  image: SiteImage;
  name: string;
  saving: Pick<Compressed, "before" | "after">;
}

/** `folder`: the media library folder to file it in (null = the top of the library). */
export async function uploadSitePicture(original: File, alt = "", folder: number | null = null): Promise<UploadedPicture> {
  const c = await compressImage(original);
  const form = new FormData();
  form.append("file", c.file);
  form.set("alt", alt);
  if (folder) form.set("folder", String(folder));
  const res = await fetch("/api/website-media", { method: "POST", body: form });
  const json = (await res.json().catch(() => ({}))) as { images?: SiteImage[]; error?: string };
  if (!res.ok || !json.images?.[0]) throw new Error(json.error ?? `The upload did not go through (${res.status}).`);
  return { image: json.images[0], name: c.file.name, saving: { before: c.before, after: c.after } };
}
