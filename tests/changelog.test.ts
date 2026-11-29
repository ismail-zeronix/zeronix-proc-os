import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ChangelogPage from "@/app/(app)/changelog/page";
import { isAppKey } from "@/lib/apps";
import { isoWeek, LATEST_RELEASE, RELEASES, releaseDates, releaseId } from "@/lib/changelog";

/** Zeronix's own apps (lib/edition.ts): never on the SaaS install's changelog. */
const ZERONIX_ONLY_APPS = ["procurement", "mail", "knowledge", "prospecting", "newsletter", "website"];

describe("changelog", () => {
  it("lists releases newest first, each version once, and the header knows the latest", () => {
    const versions = RELEASES.map((r) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
    expect([...versions].sort().reverse()).toEqual(versions);
    expect(LATEST_RELEASE).toBe(RELEASES[0].version);
  });

  it("names each release by an ISO week inside the days it covers, and the days never overlap", () => {
    for (const [i, r] of RELEASES.entries()) {
      expect(r.from <= r.to).toBe(true);
      expect(isoWeek(r.from) <= r.version && r.version <= isoWeek(r.to)).toBe(true);
      const older = RELEASES[i + 1];
      if (older) expect(older.to < r.from).toBe(true);
    }
  });

  it("has text for every change and only SaaS areas", () => {
    for (const r of RELEASES) {
      expect(r.title.trim()).not.toBe("");
      expect(r.summary.trim()).not.toBe("");
      expect(r.items.length).toBeGreaterThan(0);
      for (const item of r.items) {
        expect(item.text.trim()).not.toBe("");
        expect(item.area === "portal" || item.area === "account" || isAppKey(item.area)).toBe(true);
        expect(ZERONIX_ONLY_APPS).not.toContain(item.area);
      }
    }
  });

  it("renders one h1, an h2 and an anchor per release, and the rail links to each", () => {
    const html = renderToStaticMarkup(createElement(ChangelogPage));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/<h2/g)).toHaveLength(RELEASES.length);
    for (const r of RELEASES) {
      expect(html).toContain(`id="${releaseId(r.version)}"`);
      expect(html).toContain(`href="#${releaseId(r.version)}"`);
    }
    expect(html.match(/For admins/g)?.length).toBe(RELEASES.flatMap((r) => r.items).filter((i) => i.admins).length);
    expect(html).toContain("data-punch-allow");
  });

  it("works out ISO weeks, dates and anchors", () => {
    expect(isoWeek("2026-11-23")).toBe("2026.48");
    expect(isoWeek("2026-11-29")).toBe("2026.48");
    expect(isoWeek("2026-10-19")).toBe("2026.43");
    expect(isoWeek("2027-01-01")).toBe("2026.53");
    expect(releaseDates({ from: "2026-11-23", to: "2026-11-29" })).toBe("23–29 Nov 2026");
    expect(releaseDates({ from: "2026-10-26", to: "2026-11-01" })).toBe("26 Oct – 1 Nov 2026");
    expect(releaseId("2026.48")).toBe("v2026-48");
  });
});
