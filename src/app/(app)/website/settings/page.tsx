import { openFirstSection } from "@/components/settings-shell";

/** /website/settings opens the first section (Brand and contact). */
export default async function WebsiteSettingsPage() {
  return openFirstSection("website");
}
