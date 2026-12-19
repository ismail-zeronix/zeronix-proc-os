import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDE_PARTS } from "@/app/(app)/seo/[site]/guide/parts";
import { TERMS } from "@/app/(app)/seo/[site]/guide/terms";

/** The guide names real screens: a renamed page must not leave a dead link in it. */
const isPage = (p: string) => existsSync(`src/app/(app)/seo/[site]/${p ? `${p}/` : ""}page.tsx`);

describe("the SEO guide", () => {
  it("links only to pages that exist", () => {
    const parts = GUIDE_PARTS.map((p) => p.key as string);
    for (const p of GUIDE_PARTS) {
      for (const [, to] of p.md.matchAll(/\(seo:([^)]*)\)/g)) expect(isPage(to), `${p.key}: ${to}`).toBe(true);
      for (const [, to] of p.md.matchAll(/\(guide:([^)]*)\)/g)) expect(parts, p.key).toContain(to);
    }
    for (const t of TERMS.flatMap((g) => g.terms)) if (t.page) expect(isPage(t.page), t.term).toBe(true);
  });

  it("explains each word once", () => {
    const words = TERMS.flatMap((g) => g.terms.map((t) => t.term.toLowerCase()));
    expect(new Set(words).size).toBe(words.length);
  });
});
