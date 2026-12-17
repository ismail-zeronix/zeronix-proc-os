import { NotifySettings } from "@/app/(app)/admin/notify-ui";
import { ruleConfigs, RULES } from "@/lib/notifications/rules";
import { platformMailReady } from "@/lib/platform-mail";
import { getSettings } from "@/lib/settings";
import { requireSettings } from "@/lib/settings/access";

export const metadata = { title: "Notifications · Settings" };

export default async function NotificationSettingsPage() {
  await requireSettings("notifications");
  const settings = await getSettings();
  return <NotifySettings rules={[...RULES]} configs={ruleConfigs(settings.notify_rules)} digestEmail={settings.notify_digest_email !== "off"} mailReady={platformMailReady()} />;
}
