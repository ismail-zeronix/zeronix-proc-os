import { requireSettings } from "@/lib/settings/access";
import { getGoogle } from "@/lib/website/gsc";
import { listProjects } from "@/lib/website/seo-projects";
import { SettingsCard, StatusPill } from "../../../website/settings/card";
import { GoogleForm } from "../google-form";

export const metadata = { title: "Google · SEO settings" };

/** The one Google login (a service account) that reads every project's Search Console property. */
export default async function GoogleSettingsPage() {
  await requireSettings("seo-google");
  const [google, projects] = await Promise.all([getGoogle(), listProjects()]);
  return (
    <SettingsCard section="seo-google" status={<StatusPill tone={google ? "ok" : "off"}>{google ? "Connected" : "Not connected"}</StatusPill>}>
      <GoogleForm clientEmail={google?.clientEmail ?? ""} projects={projects.map((p) => ({ domain: p.domain, property: p.gscProperty }))} />
    </SettingsCard>
  );
}
