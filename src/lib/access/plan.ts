import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { dubaiToday } from "@/lib/dates";
import { orgCached } from "@/lib/org-config";
import { currentOrgId } from "@/lib/org";
import { getSettings } from "@/lib/settings";
import { FEATURES, featureDef, type FeatureKey } from "@/modules";
import { UserError } from "@/lib/user-error";
import { featureStates, NO_PLAN, whyNot, workingFeatures, type FeatureState, type OrgPlan } from "./resolve";

const A = schema.orgAccess;

/** What the platform gave this company. Read only here: the app's database role has no right to change it. */
export const orgPlan = cache(
  (orgId: number): Promise<OrgPlan & { showMore: boolean; storageMb: number | null; emailsPerDay: number | null }> =>
    orgCached(orgId, "access", async () => {
      const [r] = await db.select().from(A).where(eq(A.organizationId, orgId));
      return r ?? { ...NO_PLAN, showMore: false, storageMb: null, emailsPerDay: null };
    }),
);

/** Every feature of the company and why it works or not. A trial that ended stops counting the next day by itself. */
export const companyFeatures = cache(async (orgId: number): Promise<FeatureState[]> => {
  const [plan, settings] = await Promise.all([orgPlan(orgId), getSettings()]);
  const off = new Set(FEATURES.filter((f) => settings[`feature.${f.key}`] === "off").map((f) => f.key));
  return featureStates(plan, off, dubaiToday());
});

/** The features that work for the current company (a request, runAsOrg or a job). */
export async function onFeatures(): Promise<Set<FeatureKey>> {
  return workingFeatures(await companyFeatures(await currentOrgId()));
}

export const hasFeature = async (key: FeatureKey): Promise<boolean> => (await onFeatures()).has(key);

/** For server code that only makes sense with a feature: says in words why it does not work. */
export async function assertFeature(key: FeatureKey): Promise<void> {
  const s = (await companyFeatures(await currentOrgId())).find((f) => f.key === key)!;
  if (!s.on) throw new UserError(`${featureDef(key).label} is off. ${whyNot(s)}`);
}
