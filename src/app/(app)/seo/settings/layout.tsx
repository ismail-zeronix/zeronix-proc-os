import { SettingsShell } from "@/components/settings-shell";

/** SEO › Settings: the connections every project shares. What belongs to one website is on its Project settings page. */
export default async function SeoSettingsLayout({ children }: LayoutProps<"/seo/settings">) {
  return (
    <SettingsShell home="seo" label="SEO connections">
      {children}
    </SettingsShell>
  );
}
