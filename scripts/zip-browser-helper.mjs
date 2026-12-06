// Packs browser-helper/ into public/downloads/zeronix-picture-helper.zip (Website › Products › Picture helper offers it).
// Run after changing the helper: node scripts/zip-browser-helper.mjs. The zip has a fixed date, so the same files give
// the same zip (tests/website-picture-helper.test.ts checks it matches the folder).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const src = path.resolve("browser-helper");
const out = path.resolve("public/downloads/zeronix-picture-helper.zip");
const zip = new JSZip();
const date = new Date("2026-01-01T00:00:00Z");
zip.file("zeronix-picture-helper/", null, { dir: true, date });
for (const name of readdirSync(src).sort()) zip.file(`zeronix-picture-helper/${name}`, readFileSync(path.join(src, name)), { date });
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", platform: "UNIX" }));
console.log(`wrote ${path.relative(process.cwd(), out)}`);
