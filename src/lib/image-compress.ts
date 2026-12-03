/**
 * Makes a picture smaller in the browser before it is uploaded: same width and height, re-encoded as WebP (quality 0.8).
 * The server never receives the original. Browsers that cannot write WebP (Safari) re-encode JPEGs as JPEG instead and
 * send other pictures as they are. The smaller of the two files always wins, so an upload never grows.
 */

export const WEBP_QUALITY = 0.8;

export interface Compressed {
  file: File;
  /** Bytes before and after. */
  before: number;
  after: number;
  width: number;
  height: number;
}

/** Types a browser can redraw on a canvas without losing anything that matters (not GIF animation or SVG). */
const REDRAWABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"]);

function baseName(name: string): string {
  const i = name.lastIndexOf(".");
  return (i > 0 ? name.slice(0, i) : name) || "picture";
}

async function encode(bitmap: ImageBitmap, type: string, quality: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type, quality }).catch(() => null);
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The smaller version of `file`, at its own size in pixels. Falls back to the original when anything goes wrong. */
export async function compressImage(file: File, quality = WEBP_QUALITY): Promise<Compressed> {
  const same = (width = 0, height = 0): Compressed => ({ file, before: file.size, after: file.size, width, height });
  if (!REDRAWABLE.has(file.type)) return same();
  let bitmap: ImageBitmap;
  try {
    // phone photos carry their rotation in EXIF: draw them the way they are seen
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return same();
  }
  try {
    const { width, height } = bitmap;
    let blob = await encode(bitmap, "image/webp", quality);
    // Safari hands back a PNG when asked for WebP
    if (blob && blob.type !== "image/webp") blob = file.type === "image/jpeg" ? await encode(bitmap, "image/jpeg", quality) : null;
    if (!blob || blob.size >= file.size) return same(width, height);
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    return { file: new File([blob], `${baseName(file.name)}.${ext}`, { type: blob.type, lastModified: Date.now() }), before: file.size, after: blob.size, width, height };
  } finally {
    bitmap.close();
  }
}

export function bytesLabel(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** "4.8 MB → 612 KB (−87%)", or just the size when nothing was saved. */
export function savingLabel(c: Pick<Compressed, "before" | "after">): string {
  if (c.after >= c.before) return bytesLabel(c.after);
  return `${bytesLabel(c.before)} → ${bytesLabel(c.after)} (−${Math.round((1 - c.after / c.before) * 100)}%)`;
}
