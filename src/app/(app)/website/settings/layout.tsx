import { SettingsShell } from "@/components/settings-shell";

/** Website › Settings: the settings tree (lib/settings/registry.ts, groups Site, Shop, Search) beside each page. */
export default async function WebsiteSettingsLayout({ children }: LayoutProps<"/website/settings">) {
  return (
    <SettingsShell home="website" label="Website settings">
      {children}
    </SettingsShell>
  );
}
