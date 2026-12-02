import { requireSettings } from "@/lib/settings/access";
import { getGsc } from "@/lib/website/gsc";
import { SettingsCard } from "../card";
import { GscForm } from "../gsc-form";

export const metadata = { title: "Search Console · Website settings" };

/** Google Search Console: the property and service account that bring clicks, impressions and queries in daily. */
export default async function SearchConsoleSettingsPage() {
  await requireSettings("website-gsc");
  const gsc = await getGsc();
  const connected = Boolean(gsc?.credentials);
  return (
    // the form shows whether it is connected and the last import
    <SettingsCard section="website-gsc">
      <GscForm
        canEdit
        gsc={{ property: gsc?.property ?? "", clientEmail: gsc?.clientEmail ?? "", connected, lastImportAt: gsc?.lastImportAt ?? null, lastError: gsc?.lastError ?? "", backfilled: Boolean(gsc?.backfilled) }}
      />
    </SettingsCard>
  );
}
