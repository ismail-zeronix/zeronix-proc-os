import { SettingsFrame } from "@/components/settings/settings-frame";
import { requirePage } from "@/lib/access/guard";
import { orgPlan } from "@/lib/access/plan";

/** Settings fills the screen with a list of its own; the app's menu steps back (components/frame/company-frame.tsx). */
export default async function SettingsLayout({ children }: LayoutProps<"/settings">) {
  const access = await requirePage("settings.see", "books.edit", "people.see", "plan.manage", "history.see");
  const { locks } = await orgPlan(access.orgId);
  return (
    <SettingsFrame rights={[...access.rights]} features={[...access.features]} hidden={Object.keys(locks).filter((k) => locks[k].hidden)}>
      {children}
    </SettingsFrame>
  );
}
