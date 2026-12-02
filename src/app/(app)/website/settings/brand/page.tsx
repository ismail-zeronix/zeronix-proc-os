import { requireSettings } from "@/lib/settings/access";
import { getBrand } from "@/lib/website/settings";
import { BrandForm } from "../brand-form";
import { SettingsCard } from "../card";

export const metadata = { title: "Brand and contact · Website settings" };

/** Name, tagline and contact details shown on every page of zeronixtech.com. */
export default async function BrandSettingsPage() {
  await requireSettings("website-brand");
  return (
    <SettingsCard section="website-brand">
      <BrandForm brand={await getBrand()} canEdit />
    </SettingsCard>
  );
}
