import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { hashHelperKey, mpnFromPageTitle, newHelperKey, shopPageUrl, userForKeyHash } from "@/lib/website/picture-helper-core";

describe("browser picture helper rules", () => {
  it("finds the user of a key by its hash only", () => {
    const k1 = newHelperKey();
    const k2 = newHelperKey();
    expect(k1).toMatch(/^zph_[A-Za-z0-9_-]{43}$/);
    expect(k1).not.toBe(k2);
    const stored = { "2": { hash: hashHelperKey(k1) }, "7": { hash: hashHelperKey(k2) } };
    expect(userForKeyHash(stored, k1)).toBe(2);
    expect(userForKeyHash(stored, k2)).toBe(7);
    expect(userForKeyHash(stored, newHelperKey())).toBeNull();
    expect(userForKeyHash(stored, "")).toBeNull();
    expect(userForKeyHash(stored, hashHelperKey(k1))).toBeNull(); // the stored hash is not a key
    expect(userForKeyHash({ "2": { hash: "" } }, k1)).toBeNull();
  });

  it("accepts only the shop's product pages, in one form", () => {
    const p = "https://uae.microless.com/product/hp-laser-108a-4zb79a";
    expect(shopPageUrl(p)).toBe(`${p}/`);
    expect(shopPageUrl(`${p}/?utm_source=x#gallery`)).toBe(`${p}/`);
    expect(shopPageUrl("https://uae.microless.com/search/?q=hp")).toBeNull();
    expect(shopPageUrl("http://uae.microless.com/product/x")).toBeNull();
    expect(shopPageUrl("https://evil.example/product/x")).toBeNull();
    expect(shopPageUrl("https://uae.microless.com.evil.example/product/x")).toBeNull();
    expect(shopPageUrl("not a link")).toBeNull();
  });

  it("reads the part number from the shop page title", () => {
    expect(mpnFromPageTitle("HP Laser 108a Printer, Single Function, White | 4ZB79A Buy, Best Price in UAE, Dubai, Abu Dhabi, Sharjah")).toBe("4ZB79A");
    expect(mpnFromPageTitle("Lenovo Dock | 40AY0090UK / 40AY0090EU Buy, Best Price")).toBe("40AY0090UK");
    expect(mpnFromPageTitle("HP 15 | 9Z1A3EA#ABV Buy")).toBe("9Z1A3EA#ABV");
    expect(mpnFromPageTitle("No part number here")).toBe("");
    expect(mpnFromPageTitle("Thing | ")).toBe("");
  });

  it("offers a download that matches the helper's folder", async () => {
    const zip = await JSZip.loadAsync(readFileSync("public/downloads/zeronix-picture-helper.zip"));
    const inZip = Object.keys(zip.files).filter((n) => !zip.files[n].dir).map((n) => n.replace("zeronix-picture-helper/", "")).sort();
    const folder = readdirSync("browser-helper").sort();
    expect(inZip).toEqual(folder);
    const lf = (b: Buffer | Uint8Array) => Buffer.from(b).toString("latin1").replace(/\r\n/g, "\n");
    for (const name of folder) {
      const zipped = await zip.file(`zeronix-picture-helper/${name}`)!.async("uint8array");
      expect(lf(zipped), `${name} changed: run node scripts/zip-browser-helper.mjs`).toBe(lf(readFileSync(path.join("browser-helper", name))));
    }
    const manifest = JSON.parse(readFileSync("browser-helper/manifest.json", "utf8"));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.content_scripts[0].matches).toEqual(["https://uae.microless.com/product/*"]);
  });
});
