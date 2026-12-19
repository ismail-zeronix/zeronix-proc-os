import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wordsOf } from "@/lib/countries/words";
import { findHelp, helpFor, helpGroups, helpOn } from "@/lib/help";
import { ARTICLES } from "@/lib/help/articles";
import { FEATURES, RIGHTS, type FeatureKey, type Right } from "@/modules";
import type { Holds } from "@/modules/menu";

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []));
const everything: Holds = { rights: new Set(RIGHTS.map((r) => r.key)), features: new Set(FEATURES.map((f) => f.key)) };
const oman = wordsOf({ country: "OM", tax: "OM_VAT", code: "OMR" } as never);
const text = JSON.stringify(ARTICLES.map((a) => a.body));

/** Whether an address of the help opens a page of the app. */
function opens(href: string): boolean {
  const path = href.replace(/[?#].*$/, "");
  if (path === "/") return true;
  if (path.startsWith("/settings/")) return new RegExp(`key: "${path.split("/")[2]}"`).test(readFileSync("src/modules/settings.ts", "utf8"));
  return existsSync(join("src/app/(app)", path, "page.tsx"));
}

describe("help", () => {
  it("names only buttons, tabs and pages that are really there", () => {
    const code = files("src")
      .map((f) => f.replace(/\\/g, "/"))
      .filter((f) => !/\/help\/|lib\/changelog/.test(f))
      .map((f) => readFileSync(f, "utf8").replace(/&apos;/g, "'"))
      .join("\n");
    const names = [...new Set([...text.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]))];
    expect(names.length).toBeGreaterThan(50);
    const asText = (n: string) => new RegExp(`(["'\`>}]|^)\\s*${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(["'\`<{]|$)`, "m");
    expect(names.filter((n) => !asText(n).test(code))).toEqual([]);
  });

  it("points only to pages that exist, each article under one address of its own", () => {
    const links = [...text.matchAll(/\]\((\/[^)]*)\)/g)].map((m) => m[1]);
    const at = ARTICLES.flatMap((a) => a.at.map((x) => x.replace(/^=/, "")));
    expect([...new Set([...links, ...at])].filter((h) => !opens(h))).toEqual([]);
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
  });

  it("speaks the words of the reader's country, and leaves no gap", () => {
    const all = JSON.stringify(helpFor(everything, oman));
    expect(all).not.toMatch(/\{\w+\}/);
    expect(all).toContain("VATIN");
    expect(all).toContain("Tax Authority");
    expect(all).not.toMatch(/\bTRN\b/);
  });

  it("shows a person only what they can do", () => {
    const of = (rights: Right[], features: FeatureKey[]) => helpFor({ rights: new Set(rights), features: new Set(features) }, oman).map((a) => a.slug);
    const store = of(["stock.see", "adjustments.make", "items.see"], ["stock"]);
    expect(store).toEqual(expect.arrayContaining(["find-your-way", "start-stock", "stock-count"]));
    expect(store).not.toEqual(expect.arrayContaining(["make-an-invoice"]));
    expect(of(["stock.see"], [])).not.toContain("start-stock");
    // stock by hand is for a company without stock, and only for it
    expect(of(["books.edit"], [])).toContain("closing-stock");
    expect(of(["books.edit"], ["stock"])).not.toContain("closing-stock");
  });

  it("offers what belongs to the page, the closest first, and finds by other words", () => {
    const all = helpFor(everything, oman);
    expect(helpOn(all, "/bills/12").map((a) => a.slug)).toEqual(["enter-a-bill", "correct-a-bill", "pay-a-supplier"]);
    expect(helpOn(all, "/")[0].slug).toBe("find-your-way");
    expect(helpOn(all, "/billsx")).toEqual([]);
    expect(findHelp(all, "reconcile")[0].slug).toBe("bank-statement");
    expect(findHelp(all, "credit note")[0].slug).toBe("correct-or-cancel-an-invoice");
    expect(findHelp(all, "zzz")).toEqual([]);
    expect(helpGroups(all).flatMap((g) => g.articles)).toHaveLength(all.length);
  });
});
