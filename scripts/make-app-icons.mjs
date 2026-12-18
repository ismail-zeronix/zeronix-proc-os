// Draws the Zidran app icon (the owner's logo, public/brand/zidran-icon.svg: a white "zi" on cobalt) and writes every icon
// the installed app needs. Run it after changing the logo:  node scripts/make-app-icons.mjs   The PNGs are committed, so
// the Docker build never runs this.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const COBALT = "#245BFF";
const ZI = "M5 0H90V9Q90 20 82 29L39 77H74C95 77 105 68 105 47V0H132V100H106V84C98 95 87 100 70 100H0V91Q0 80 8 71L51 23H5Z";
const ZI_DOT = "M103 -26a15.5 15.5 0 1 0 31 0a15.5 15.5 0 1 0 -31 0";
// the mark spans x 0..134, y -41.5..100 (141.5 high): centred on its box
const MARK_W = 134;
const MARK_H = 141.5;

/** The mark at `mark` of the canvas height, centred; `radius` rounds the tile (0 = full bleed, as iOS and maskable want). */
function markSvg(size, { mark = 0.6, radius = 0.226, bg = COBALT } = {}) {
  const k = (size * mark) / MARK_H;
  const x = (size - MARK_W * k) / 2;
  const y = (size - MARK_H * k) / 2 + 41.5 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${size * radius}" fill="${bg}"/>
  <g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})" fill="#FFFFFF">
    <path fill-rule="evenodd" d="${ZI}"/>
    <path d="${ZI_DOT}"/>
  </g>
</svg>`;
}

async function png(svg, file) {
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);
  console.log("wrote", file.replace(root, "."));
}

/** An .ico holding PNG images (supported by every current browser). */
async function ico(sizes, file) {
  const images = await Promise.all(sizes.map((s) => sharp(Buffer.from(markSvg(s, { mark: 0.7, radius: 0.22 }))).png().toBuffer()));
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((img, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(sizes[i] >= 256 ? 0 : sizes[i], e);
    header.writeUInt8(sizes[i] >= 256 ? 0 : sizes[i], e + 1);
    header.writeUInt8(0, e + 2);
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(img.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += img.length;
  });
  writeFileSync(file, Buffer.concat([header, ...images]));
  console.log("wrote", file.replace(root, "."));
}

const pub = (...p) => join(root, "public", ...p);

await png(markSvg(192), pub("icons", "icon-192.png"));
await png(markSvg(512), pub("icons", "icon-512.png"));
await png(markSvg(512, { mark: 0.46, radius: 0 }), pub("icons", "icon-maskable-512.png"));
await png(markSvg(180, { mark: 0.56, radius: 0 }), pub("icons", "apple-icon.png"));
writeFileSync(pub("icons", "icon.svg"), markSvg(64, { mark: 0.62, radius: 0.226 }));
writeFileSync(pub("icons", "mark.svg"), markSvg(512));
console.log("wrote ./public/icons/icon.svg and mark.svg");
const splashList = JSON.parse(readFileSync(join(root, "src", "lib", "pwa-splash.json"), "utf8"));
for (const { w, h, r } of splashList) {
  const W = w * r;
  const H = h * r;
  const m = Math.round(W * 0.26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="${COBALT}"/>
<g transform="translate(${(W - m) / 2} ${(H - m) / 2 - H * 0.04})">${markSvg(m, { mark: 0.62, radius: 0 }).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>
</svg>`;
  await png(svg, pub("splash", `apple-splash-${W}x${H}.png`));
}
await ico([16, 32, 48], pub("favicon.ico"));
