import "dotenv/config";
import { afterAll, describe, expect, it, vi } from "vitest";
import { INDUSTRIES, type IndustryTemplate, industryByKey } from "@/lib/industries";
import { GOODS_UNITS, SERVICE_UNITS, type StarterCategory } from "@/lib/items";
import { FEATURES, featureDef, isFeature } from "@/modules";
import { adminQuery, createTestOrg } from "./helpers/orgs";

vi.mock("server-only", () => ({}));

describe("industry templates", () => {
  it("are consistent: unique keys, units that exist, features that exist with what they need", () => {
    expect(new Set(INDUSTRIES.map((i) => i.key)).size).toBe(INDUSTRIES.length);
    for (const t of INDUSTRIES) {
      expect(t.categories.length).toBeGreaterThan(0);
      expect(new Set(t.categories.map((c) => c.name.toLowerCase())).size).toBe(t.categories.length);
      for (const f of t.features) {
        expect(isFeature(f), `${t.key}: ${f}`).toBe(true);
        const needs = featureDef(f).needs;
        if (needs) expect(t.features, `${t.key}: ${f} needs ${needs}`).toContain(needs);
      }
      for (const c of t.categories as readonly StarterCategory[]) {
        if (c.unit) expect([...(c.kind === "service" ? SERVICE_UNITS : [...GOODS_UNITS, ...((t as IndustryTemplate).units ?? [])])] as string[]).toContain(c.unit);
        // without stock, nothing is kept in stock
        if (!t.features.includes("stock")) expect(!!c.trackStock, `${t.key}: ${c.name}`).toBe(false);
      }
    }
    expect(industryByKey("nope")).toBeUndefined();
  });
});

describe("applying an industry to a company", async () => {
  const { db, runAsOrg, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const { applyIndustry } = await import("@/lib/industry-apply");
  const orgIds: number[] = [];
  const newOrg = async () => {
    const [o] = await createTestOrg({ name: `IND${Date.now()}-${orgIds.length}` });
    orgIds.push(o.id);
    return o.id;
  };
  const switches = (orgId: number) => runAsOrg(orgId, async () => Object.fromEntries((await db.select().from(schema.settings).where(D.like(schema.settings.key, "feature.%"))).map((s) => [s.key, s.value])));

  afterAll(async () => {
    if (!orgIds.length) return;
    for (const t of ["item_categories", "project_task_templates", "project_types", "settings", "org_access"]) await adminQuery(`DELETE FROM ${t} WHERE organization_id = ANY($1)`, [orgIds]);
    await adminQuery("DELETE FROM organizations WHERE id = ANY($1)", [orgIds]);
  });

  it("records it, switches on its features and off the rest, and adds its categories once", async () => {
    const orgId = await newOrg();
    const r = await runAsOrg(orgId, () => db.transaction((tx) => applyIndustry(tx, orgId, "maintenance")));
    expect(r.features).toContain("projects");
    const [org] = await runAsOrg(orgId, () => db.select().from(schema.organizations).where(D.eq(schema.organizations.id, orgId)));
    expect(org.industry).toBe("maintenance");
    const on = await switches(orgId);
    expect(on["feature.projects"]).toBe("on");
    expect(on["feature.stock"]).toBe("off");
    expect(Object.keys(on)).toHaveLength(FEATURES.length);
    const cats = await runAsOrg(orgId, () => db.select().from(schema.itemCategories).where(D.eq(schema.itemCategories.organizationId, orgId)));
    expect(cats.map((c) => c.name).sort()).toEqual([...industryByKey("maintenance")!.categories.map((c) => c.name)].sort());
    expect(cats.every((c) => !c.trackStock)).toBe(true);
    // again: nothing doubles
    expect((await runAsOrg(orgId, () => db.transaction((tx) => applyIndustry(tx, orgId, "maintenance")))).added).toBe(0);
  });

  it("keeps stock and serial numbers for a trader, and refuses an industry it does not know", async () => {
    const orgId = await newOrg();
    await runAsOrg(orgId, () => db.transaction((tx) => applyIndustry(tx, orgId, "it_trading")));
    const on = await switches(orgId);
    expect(on["feature.stock"]).toBe("on");
    expect(on["feature.serials"]).toBe("on");
    const cats = await runAsOrg(orgId, () => db.select().from(schema.itemCategories).where(D.eq(schema.itemCategories.organizationId, orgId)));
    expect(cats.some((c) => c.trackStock)).toBe(true);
    await expect(runAsOrg(orgId, () => db.transaction((tx) => applyIndustry(tx, orgId, "bakery")))).rejects.toThrow(/Pick the industry/);
  });
});
