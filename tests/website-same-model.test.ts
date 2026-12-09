import { describe, expect, it } from "vitest";
import { modelKey, modelLeads, rankRelated, twinNote } from "../src/lib/website/same-model";

/** Same model under several part numbers: one canonical page (2026-12-09 crawl flagged them as copies). */

describe("same model, several part numbers", () => {
  const rows = [
    { id: 40, categoryId: 2, name: "Lenovo IdeaCentre AIO 27IRH9 Desktop Computer, Core 7 240H, 16GB RAM, 512GB SSD" },
    { id: 12, categoryId: 2, name: "Lenovo IdeaCentre AIO 27IRH9 Desktop Computer, Core 7 240H, 16GB RAM, 512GB SSD " },
    { id: 13, categoryId: 2, name: "Lenovo IdeaCentre AIO 27IRH9 Desktop Computer, Core 5 210H, 16GB RAM, 512GB SSD" },
    { id: 50, categoryId: 3, name: "Lenovo IdeaCentre AIO 27IRH9 Desktop Computer, Core 7 240H, 16GB RAM, 512GB SSD" },
  ];

  it("the oldest page of a name in a category is the canonical one; other specs or categories stay their own", () => {
    const leads = modelLeads(rows);
    expect(leads.get(40)).toBe(12);
    expect(leads.get(12)).toBe(12);
    expect(leads.get(13)).toBe(13);
    expect(leads.get(50)).toBe(50);
  });

  it("names match regardless of case and spacing", () => {
    expect(modelKey(1, "HP  ZBook 8 G1i ")).toBe(modelKey(1, "hp zbook 8 g1i"));
  });

  it("says what sets a twin apart", () => {
    expect(twinNote({ colour: "Cloud Gray", memory: "16GB" }, { colour: "Luna Gray", memory: "16GB" })).toBe("Luna Gray");
    expect(twinNote({ memory: "16GB" }, { memory: "16GB" })).toBe("");
  });

  it("related products: same brand first, then nearest price, so pages do not all list the same ten", () => {
    const list = [
      { name: "A", brandSlug: "asus", listPrice: "3800" },
      { name: "B", brandSlug: "lenovo", listPrice: "9000" },
      { name: "C", brandSlug: "lenovo", listPrice: "4500" },
      { name: "D", brandSlug: "hp", listPrice: null },
    ];
    expect(rankRelated(list, { brandSlug: "lenovo", listPrice: "4799" }).map((r) => r.name)).toEqual(["C", "B", "A", "D"]);
    expect(rankRelated(list, { brandSlug: "lenovo", listPrice: "4799" }, 2)).toHaveLength(2);
  });
});
