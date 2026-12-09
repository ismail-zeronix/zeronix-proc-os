import { requireSettings } from "@/lib/settings/access";
import { getOpenAIFeedSettings, lastOpenAIFeedCheck, SITE_PUBLIC_URL } from "@/lib/website/openai-feed";
import { marketStatus } from "@/lib/website/openai-feed-core";
import { SettingsCard, StatusPill } from "../card";
import { OpenAIFeedForm } from "../openai-form";

export const metadata = { title: "ChatGPT product feed · Website settings" };

/** Products for organic ChatGPT search (no ads, no ChatGPT checkout): market status, the last check and the settings. */
export default async function OpenAIFeedSettingsPage() {
  await requireSettings("website-openai");
  const [settings, check] = await Promise.all([getOpenAIFeedSettings(), lastOpenAIFeedCheck()]);
  const market = marketStatus(settings);
  return (
    <SettingsCard
      section="website-openai"
      wide
      status={
        <StatusPill tone={!settings.enabled ? "off" : market.ready ? "ok" : "warn"}>
          {!settings.enabled ? "Feed off" : market.ready ? `Ready${check ? `: ${check.summary.included} products` : ""}` : "Development only"}
        </StatusPill>
      }
    >
      <OpenAIFeedForm settings={settings} check={check} market={market} feedBase={`${SITE_PUBLIC_URL}/feeds/openai/products`} canEdit />
    </SettingsCard>
  );
}
