import "server-only";
import { and, eq } from "drizzle-orm";
import { schema } from "@/db";
import { orgPlan } from "@/lib/access/plan";
import { industryByKey } from "@/lib/industries";
import { GOODS_UNITS, itemFlags, itemsHave, type ItemsHave, type StarterCategory } from "@/lib/items";
import { configChanged } from "@/lib/org-config";
import { projectTemplates, type ProjectSet } from "@/lib/project-templates";
import { setSettings } from "@/lib/settings";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { FEATURES, type FeatureKey } from "@/modules";

const C = schema.itemCategories;

/** Adds the categories the company does not have yet (by name, any case), after its own. Returns how many were added. */
export async function addCategories(tx: Tx, orgId: number, list: readonly StarterCategory[], have: ItemsHave): Promise<number> {
  const names = new Set((await tx.select({ name: C.name }).from(C).where(eq(C.organizationId, orgId))).map((c) => c.name.toLowerCase()));
  const fresh = list.filter((c) => !names.has(c.name.toLowerCase()));
  if (!fresh.length) return 0;
  await tx.insert(C).values(
    fresh.map((c, i) => ({
      organizationId: orgId,
      name: c.name,
      sort: names.size + i + 1,
      unit: c.unit ?? "",
      ...itemFlags({ kind: c.kind, trackStock: !!c.trackStock, trackSerials: !!c.trackSerials }, have),
    })),
  );
  return fresh.length;
}

/** Adds the starter project types the company does not have yet, with their BOQ sections and checklists. */
export async function addProjectTypes(tx: Tx, orgId: number, set: ProjectSet): Promise<number> {
  const T = schema.projectTypes;
  const have = await tx.select({ key: T.key }).from(T).where(eq(T.organizationId, orgId));
  const keys = new Set(have.map((t) => t.key));
  const fresh = projectTemplates(set).filter((t) => !keys.has(t.key));
  if (!fresh.length) return 0;
  await tx.insert(T).values(fresh.map((t, i) => ({ organizationId: orgId, key: t.key, label: t.label, defaultSections: t.sections, position: have.length + i + 1 })));
  await tx.insert(schema.projectTaskTemplates).values(
    fresh.flatMap((t) =>
      t.tasks.map(([group, title, offsetDays, required], i) => ({
        organizationId: orgId,
        typeKey: t.key,
        checklistGroup: group,
        title,
        offsetDays,
        required,
        position: t.tasks.slice(0, i).filter((x) => x[0] === group).length,
      })),
    ),
  );
  return fresh.length;
}

/**
 * Starts a company from an industry template (once, when it is set up): records the industry, switches off the features
 * it does not need, and adds its first item categories, units and project types. `features`: what the owner said when asked,
 * instead of the template's own. The company can change all of it afterwards;
 * what the platform did not give it stays out either way. Returns the features it starts with.
 */
export async function applyIndustry(tx: Tx, orgId: number, key: string, features?: readonly FeatureKey[]): Promise<{ features: FeatureKey[]; added: number }> {
  const t = industryByKey(key);
  if (!t) throw new UserError("Pick the industry from the list.");
  const [org] = await tx.select({ id: schema.organizations.id }).from(schema.organizations).where(eq(schema.organizations.id, orgId)).for("update");
  if (!org) throw new UserError("This company no longer exists.");
  await tx.update(schema.organizations).set({ industry: t.key, updatedAt: new Date() }).where(eq(schema.organizations.id, orgId));
  const wants = new Set<FeatureKey>(features ?? t.features);
  // a switch the platform fixed stays as it is
  const { locks } = await orgPlan(orgId);
  await setSettings(Object.fromEntries(FEATURES.filter((f) => !locks[`feature.${f.key}`]).map((f) => [`feature.${f.key}`, wants.has(f.key) ? "on" : "off"])), null, tx);
  if (t.units && !locks["list.units"]) {
    const [own] = await tx.select({ value: schema.settings.value }).from(schema.settings).where(and(eq(schema.settings.organizationId, orgId), eq(schema.settings.key, "list.units")));
    if (!own) await setSettings({ "list.units": JSON.stringify([...t.units, ...GOODS_UNITS]) }, null, tx);
  }
  if (t.refLabel && !locks.item_ref_label) {
    const [own] = await tx.select({ value: schema.settings.value }).from(schema.settings).where(and(eq(schema.settings.organizationId, orgId), eq(schema.settings.key, "item_ref_label")));
    if (!own) await setSettings({ item_ref_label: t.refLabel }, null, tx);
  }
  const added = await addCategories(tx, orgId, t.categories, itemsHave(wants));
  if (wants.has("projects")) await addProjectTypes(tx, orgId, t.projects ?? "general");
  await configChanged(orgId, "org", tx);
  return { features: [...wants], added };
}
