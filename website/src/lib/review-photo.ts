/**
 * A review photo, made ready in the browser before it is sent: at most 1600 pixels on the long side and always redrawn
 * as WebP (JPEG where the browser cannot write WebP). Redrawing drops everything a camera stores in the file (where and
 * when it was taken), so a buyer's location never reaches the site. Phone photos keep their rotation.
 */

const LONG_SIDE = 1600;

export interface ReadyPhoto {
  blob: Blob;
  width: number;
  height: number;
}

export async function preparePhoto(file: File): Promise<ReadyPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("That file is not a photo this browser can read. Use a JPG, PNG or WebP photo.");
  }
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("The photo could not be prepared.");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
    let blob = await as("image/webp");
    // Safari hands back a PNG when asked for WebP
    if (!blob || blob.type !== "image/webp") blob = await as("image/jpeg");
    if (!blob) throw new Error("The photo could not be prepared.");
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}
