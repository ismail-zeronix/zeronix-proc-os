import { requireSettings } from "@/lib/settings/access";
import { getMerchant, lastMerchantCheck, merchantCategories } from "@/lib/website/merchant";
import { SettingsCard, StatusPill } from "../card";
import { MerchantForm } from "../merchant-form";

export const metadata = { title: "Google Merchant Center · Website settings" };

/** The product feed for Google Shopping: what goes in, and the last check of what Google will see. */
export default async function MerchantSettingsPage() {
  await requireSettings("website-merchant");
  const [merchant, categories, check] = await Promise.all([getMerchant(), merchantCategories(), lastMerchantCheck()]);
  const feedUrl = `${(process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "")}/feed/google.xml`;
  return (
    <SettingsCard
      section="website-merchant"
      wide
      status={
        <StatusPill tone={!merchant.enabled ? "off" : check ? "ok" : "warn"}>{!merchant.enabled ? "Feed off" : check ? `${check.included} products in the feed` : "Feed on, not checked yet"}</StatusPill>
      }
    >
      <MerchantForm merchant={merchant} categories={categories} check={check} feedUrl={feedUrl} canEdit />
    </SettingsCard>
  );
}
