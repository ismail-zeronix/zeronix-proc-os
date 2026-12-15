import { requireSettings } from "@/lib/settings/access";
import { listBadges } from "@/lib/website/badges";
import { SettingsCard } from "../card";
import { BadgesForm } from "./badges-form";

export const metadata = { title: "Product badges · Website settings" };

/** The badge list (name and colour) put on products from the product page or in bulk from the Products list. */
export default async function BadgesSettingsPage() {
  await requireSettings("website-badges");
  return (
    <SettingsCard section="website-badges">
      <BadgesForm badges={await listBadges()} />
    </SettingsCard>
  );
}
