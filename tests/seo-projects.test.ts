import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { navFor } from "@/lib/app-nav";
import { cleanDomain, fitsProject, isOwnHost, parsePhrases, propertyFits, seoPath, siteInPath, suggestProperty } from "@/lib/website/seo-projects-core";

vi.mock("server-only", () => ({}));

/** The SEO app: one project per website, all on one Google and one DataForSEO login. */

describe("a project's address", () => {
  it("takes a domain in any form and nothing else", () => {
    expect(cleanDomain("https://www.Zeronix.ae/contact?x=1")).toBe("zeronix.ae");
    expect(cleanDomain("shop.zeronix.ae")).toBe("shop.zeronix.ae");
    for (const bad of ["", "zeronix", "localhost:3100", "10.0.0.5", "zeronix.local", "zero nix.ae"]) expect(cleanDomain(bad), bad).toBeNull();
  });

  it("is in every page, so two open tabs never mix two websites", () => {
    expect(seoPath("zeronix.ae", "google", { view: "near", q: undefined })).toBe("/seo/zeronix.ae/google?view=near");
    expect(siteInPath("/seo/zeronix.ae/rankings")).toBe("zeronix.ae");
    for (const p of ["/seo", "/seo/new", "/seo/settings/google", "/website"]) expect(siteInPath(p), p).toBeNull();
  });

  it("fills the menu from the address, then from the only project, and hides project pages without one", () => {
    const links = (seoSite: string | undefined, path: string) => navFor("seo", { admin: true, seoSite }, path).flatMap((g) => g.items.map((i) => i.href));
    expect(links(undefined, "/seo/zeronix.ae/rankings")).toContain("/seo/zeronix.ae/keywords");
    expect(links("zeronixtech.com", "/seo/settings/google")).toContain("/seo/zeronixtech.com/keywords");
    expect(links("zeronixtech.com", "/seo/zeronix.ae")).not.toContain("/seo/zeronixtech.com/keywords");
    expect(links(undefined, "/seo").some((h) => h.includes("[site]") || h.includes("/keywords"))).toBe(false);
  });
});

describe("Search Console properties", () => {
  it("belong to the project's own domain", () => {
    expect(propertyFits("sc-domain:zeronix.ae", "zeronix.ae")).toBe(true);
    expect(propertyFits("https://www.zeronix.ae/", "zeronix.ae")).toBe(true);
    expect(propertyFits("sc-domain:zeronix.ae", "shop.zeronix.ae")).toBe(true);
    expect(propertyFits("https://www.zeronix.ae/", "shop.zeronix.ae")).toBe(false);
    expect(propertyFits("sc-domain:zeronixtech.com", "zeronix.ae")).toBe(false);
    expect(propertyFits("sc-domain:ix.ae", "zeronix.ae")).toBe(false);
  });

  it("suggests the domain property first and never another website's", () => {
    const list = ["https://www.zeronix.ae/", "sc-domain:zeronix.ae", "sc-domain:zeronixtech.com"];
    expect(suggestProperty(list, "zeronix.ae")).toBe("sc-domain:zeronix.ae");
    expect(suggestProperty(list, "example.com")).toBe("");
  });

  it("count only the website itself, with or without www", () => {
    expect(isOwnHost("https://www.zeronix.ae/contact", "zeronix.ae")).toBe(true);
    expect(isOwnHost("https://shop.zeronix.ae/contact", "zeronix.ae")).toBe(false);
  });
});

describe("what a project sells", () => {
  it("uses its own words, else the shop's list for the shop and everything for others", () => {
    expect(fitsProject({ store: false, terms: ["cctv"] }, "cctv installation dubai")).toBe(true);
    expect(fitsProject({ store: false, terms: ["cctv"] }, "hp laptop")).toBe(false);
    expect(fitsProject({ store: false, terms: [] }, "coffee table")).toBe(true);
    expect(fitsProject({ store: true, terms: [] }, "coffee table")).toBe(false);
    expect(parsePhrases("CCTV, cctv\n  access   control \n\n")).toEqual(["CCTV", "access control"]);
  });
});

/** On the website database, with two throwaway projects that are removed again. Skipped without SITE_DATABASE_URL. */
describe.skipIf(!process.env.SITE_DATABASE_URL)("two projects in one database", async () => {
  const { siteDb, siteSchema: S } = await import("@/db/site");
  const { eq, inArray } = await import("drizzle-orm");
  const P = await import("@/lib/website/seo-projects");
  const gsc = await import("@/lib/website/gsc");
  const K = await import("@/lib/website/keywords");
  const tag = `t${Date.now().toString(36)}`;
  const input = { name: "Test", brandWords: [], market: "AE", terms: [], competitors: [] };
  let a: Awaited<ReturnType<typeof P.createProject>>;
  let b: typeof a;

  beforeAll(async () => {
    a = await P.createProject(`https://www.${tag}-a.com/`, input);
    b = await P.createProject(`${tag}-b.com`, input);
    const day = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
    const row = { day, page: "/contact", query: "same words", country: "ARE", device: "mobile", impressions: 50, position: 9 };
    await siteDb.insert(S.siteSearchDaily).values([
      { ...row, projectId: a.id, clicks: 3 },
      { ...row, projectId: b.id, clicks: 8 },
    ]);
  });

  afterAll(async () => {
    const ids = [a.id, b.id];
    await siteDb.delete(S.siteKeywords).where(inArray(S.siteKeywords.projectId, ids));
    await siteDb.delete(S.siteSearchDaily).where(inArray(S.siteSearchDaily.projectId, ids));
    await siteDb.delete(S.siteSeoProjects).where(inArray(S.siteSeoProjects.id, ids));
  });

  it("cannot be deleted while it holds data (projects are archived)", async () => {
    await expect(siteDb.delete(S.siteSeoProjects).where(eq(S.siteSeoProjects.id, b.id))).rejects.toThrow();
  });

  it("starts empty, with nothing running by itself", () => {
    expect(a).toMatchObject({ domain: `${tag}-a.com`, autoChecks: false, gscProperty: "", spendUsd: 0, store: false });
    return expect(P.createProject(`${tag}-a.com`, input)).rejects.toThrow("already a project");
  });

  it("keeps the same page and search apart", async () => {
    expect((await gsc.queriesForPage(a, "/contact")).map((q) => q.clicks)).toEqual([3]);
    expect((await gsc.queriesForPage(b, "/contact")).map((q) => q.clicks)).toEqual([8]);
    // the same keyword in both plans: changing or deleting it in one never touches the other
    for (const p of [a, b]) expect((await K.importKeywords(p, "keyword\nsame words")).added).toBe(1);
    const [inA] = await K.listKeywords(a);
    const [inB] = await K.listKeywords(b);
    expect(inA.id).not.toBe(inB.id);
    await K.deleteKeyword(b, inA.id);
    expect(await K.listKeywords(a)).toHaveLength(1);
    await K.deleteKeyword(a, inA.id);
    expect(await K.listKeywords(b)).toHaveLength(1);
  });

  it("refuses another website's property and a property already taken", async () => {
    await expect(P.setProperty(a, "sc-domain:zeronixtech.com")).rejects.toThrow("another website");
    const sub = await P.createProject(`shop.${tag}-a.com`, input);
    try {
      await P.setProperty(a, `sc-domain:${tag}-a.com`);
      await expect(P.setProperty(sub, `sc-domain:${tag}-a.com`)).rejects.toThrow(`${tag}-a.com`);
    } finally {
      await siteDb.delete(S.siteSeoProjects).where(eq(S.siteSeoProjects.id, sub.id));
    }
  });

  it("clears only its own Google numbers when the property changes", async () => {
    await P.setProperty((await P.getProject(a.id))!, `https://www.${tag}-a.com/`);
    expect(await gsc.queriesForPage(a, "/contact")).toEqual([]);
    expect((await gsc.queriesForPage(b, "/contact")).map((q) => q.clicks)).toEqual([8]);
  });

  it("runs nothing for an archived project, and one failing project does not stop the others", async () => {
    await P.setArchived(b, true);
    const seen: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const extra = await P.createProject(`${tag}-c.com`, input);
    try {
      await P.eachProject("test", async (p) => {
        seen.push(p.domain);
        if (p.id === a.id) throw new Error("no");
      });
    } finally {
      log.mockRestore();
      await siteDb.delete(S.siteSeoProjects).where(eq(S.siteSeoProjects.id, extra.id));
    }
    expect(seen).toContain(extra.domain);
    expect(seen).not.toContain(b.domain);
  });
});
