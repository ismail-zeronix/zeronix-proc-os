import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OLD_BLOG_CATEGORIES as PORTAL_OLD } from "@/lib/website/blog-terms";
import { OLD_BLOG_CATEGORIES } from "../website/src/lib/blog-redirects";
import { knownFromPaths, movedTo, pageExists, TOP_ROUTES } from "../website/src/lib/known-pages";

const known = knownFromPaths([
  "/",
  "/industries",
  "/products",
  "/contact",
  "/products/laptops",
  "/products/laptops/hp-probook-440-g11",
  "/products/desktops/dell-pro-24",
  "/industries/legal",
  "/brands/hp",
  "/guides/laptop-warranty-uae",
  "/blog/mikrotik-wholesale",
  "/services/it-amc",
  "/privacy",
  "/blog/author/ismail",
  "/blog/topic/business-laptops",
  "/blog/category/product-comparisons",
  "/blog/brand/lenovo",
]);

describe("pages that exist (proxy 404s)", () => {
  it("the fixed routes list matches the folders in website/src/app", () => {
    const dir = path.join(__dirname, "../website/src/app");
    const folders = fs
      .readdirSync(dir, { withFileTypes: true })
      // folders with a dot (llms.txt, .well-known) are files: pageExists() never judges those
      .filter((d) => d.isDirectory() && !d.name.startsWith("[") && !d.name.startsWith("(") && !d.name.startsWith("_") && !d.name.includes("."))
      .map((d) => d.name)
      .sort();
    expect([...TOP_ROUTES].sort()).toEqual(folders);
  });

  it("knows products, categories, posts and the rest", () => {
    expect(pageExists("/products/laptops", known)).toBe(true);
    expect(pageExists("/products/servers", known)).toBe(false);
    expect(pageExists("/products/laptops/hp-probook-440-g11", known)).toBe(true);
    // a product under another category: the page moves it to its own, so it counts
    expect(pageExists("/products/desktops/hp-probook-440-g11", known)).toBe(true);
    expect(pageExists("/products/laptops/lenovo-thinkpad-t14-gen-5", known)).toBe(false);
    expect(pageExists("/guides/laptop-warranty-uae", known)).toBe(true);
    // a blog post asked for under /guides redirects, so it counts too
    expect(pageExists("/guides/mikrotik-wholesale", known)).toBe(true);
    expect(pageExists("/blog/nope", known)).toBe(false);
    expect(pageExists("/services/it-amc", known)).toBe(true);
    expect(pageExists("/industries/legal", known)).toBe(true);
    expect(pageExists("/industries/nope", known)).toBe(false);
    expect(pageExists("/brands/hp", known)).toBe(true);
    expect(pageExists("/brands/nope", known)).toBe(false);
    expect(pageExists("/blog/author/ismail", known)).toBe(true);
    expect(pageExists("/blog/author/nobody", known)).toBe(false);
  });

  it("single-segment pages: fixed routes are left alone, others must be a post", () => {
    expect(pageExists("/privacy", known)).toBe(true);
    expect(pageExists("/zz-nope", known)).toBe(false);
    expect(pageExists("/contact", known)).toBeNull();
    expect(pageExists("/wholesale", known)).toBeNull();
    expect(pageExists("/", known)).toBeNull();
  });

  it("leaves files and unknown kinds to the page", () => {
    expect(pageExists("/robots.txt", known)).toBeNull();
    expect(pageExists("/.well-known/security.txt", known)).toBeNull();
    expect(pageExists("/media/123", known)).toBeNull();
    expect(pageExists("/gaming/games/gta-vi", known)).toBeNull();
    expect(pageExists("/products/laptops/x/y", known)).toBeNull();
    expect(pageExists("/%E0%A4%A", known)).toBeNull();
  });

  it("knows the blog's landing pages and sends old category addresses on", () => {
    expect(pageExists("/blog/topic/business-laptops", known)).toBe(true);
    expect(pageExists("/blog/brand/lenovo", known)).toBe(true);
    expect(pageExists("/blog/category/product-comparisons", known)).toBe(true);
    expect(pageExists("/blog/topic/nope", known)).toBe(false);
    expect(pageExists("/blog/brand/acme", known)).toBe(false);
    expect(pageExists("/blog/tag/x", known)).toBeNull();
    expect(movedTo("/blog/category/networking", known)).toBe("/blog/topic/networking");
    expect(movedTo("/blog/category/buying-guides", known)).toBe("/guides");
    expect(movedTo("/blog/category/export", known)).toBe("/blog/category/wholesale-export");
    expect(movedTo("/blog/category/product-comparisons", known)).toBeNull();
    // a new category that took an old name stays where it is
    expect(movedTo("/blog/category/networking", knownFromPaths(["/blog/category/networking"]))).toBeNull();
  });

  it("keeps the site's old-category list in step with the portal's", () => {
    expect(OLD_BLOG_CATEGORIES).toEqual(PORTAL_OLD);
  });

  it("gives the real address of a product or post asked for under the wrong place", () => {
    expect(movedTo("/products/desktops/hp-probook-440-g11", known)).toBe("/products/laptops/hp-probook-440-g11");
    expect(movedTo("/products/laptops/hp-probook-440-g11", known)).toBeNull();
    expect(movedTo("/guides/mikrotik-wholesale", known)).toBe("/blog/mikrotik-wholesale");
    expect(movedTo("/blog/mikrotik-wholesale", known)).toBeNull();
    expect(movedTo("/laptop-warranty-uae", known)).toBe("/guides/laptop-warranty-uae");
    expect(movedTo("/privacy", known)).toBeNull();
    expect(movedTo("/products/laptops/gone", known)).toBeNull();
    expect(movedTo("/contact", known)).toBeNull();
  });

  it("compare pages need two products that exist; brand pages a known pairing", () => {
    expect(pageExists("/compare/hp-probook-440-g11-vs-dell-pro-24", known)).toBeNull();
    expect(pageExists("/compare/hp-probook-440-g11-vs-gone-laptop", known)).toBe(false);
    expect(pageExists("/brands/hp/laptops", known)).toBeNull();
    expect(pageExists("/brands/hp/toasters", known)).toBe(false);
    expect(pageExists("/brands/nope/laptops", known)).toBe(false);
    expect(pageExists("/video-conferencing/dubai", known)).toBe(true);
    expect(pageExists("/video-conferencing/mars", known)).toBe(false);
  });
});
