import { requireSettings } from "@/lib/settings/access";
import { bingConnected } from "@/lib/website/bing";
import { listProjects } from "@/lib/website/seo-projects";
import { SettingsCard, StatusPill } from "../../../website/settings/card";
import { BingForm } from "../bing-form";

export const metadata = { title: "Bing · SEO settings" };

/** Bing Webmaster Tools: one free API key for every verified website. */
export default async function BingSettingsPage() {
  await requireSettings("seo-bing");
  const [connected, projects] = await Promise.all([bingConnected(), listProjects()]);
  return (
    <SettingsCard section="seo-bing" status={<StatusPill tone={connected ? "ok" : "off"}>{connected ? "Connected" : "Not connected"}</StatusPill>}>
      <BingForm connected={connected} projects={projects.map((p) => ({ domain: p.domain, at: p.bingAt?.toISOString() ?? null, error: p.bingError }))} />
    </SettingsCard>
  );
}
