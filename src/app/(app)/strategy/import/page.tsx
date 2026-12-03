import { PageToolbar } from "@/components/page-toolbar";
import { currentOrgId } from "@/lib/org";
import { getSetting } from "@/lib/settings";
import { requireStrategy } from "@/lib/strategy/access";
import { founders } from "@/lib/strategy/data";
import { ImportForm } from "./import-form";

export const metadata = { title: "Import a plan · Zeronix Strategy" };

/** Import a plan file (schema 1.0, e.g. Zeronix_Vision_2027_Internal_Seed.json): check, map roles, apply. */
export default async function ImportPage() {
  await requireStrategy();
  const orgId = await currentOrgId();
  const [people, saved] = await Promise.all([founders(orgId), getSetting("strategy_roles")]);
  let roles: Record<string, number | null> = {};
  try {
    roles = JSON.parse(saved) as Record<string, number | null>;
  } catch {
    roles = {};
  }
  return (
    <div className="grid max-w-4xl gap-3">
      <PageToolbar title="Import a plan" meta="Check first: nothing is saved until you apply" />
      <ImportForm people={people} saved={roles} />
    </div>
  );
}
