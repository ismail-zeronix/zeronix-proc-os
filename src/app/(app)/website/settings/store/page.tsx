import { requireSettings } from "@/lib/settings/access";
import { nomodConfigured, nomodTestMode } from "@/lib/website/nomod";
import { getStore } from "@/lib/website/store";
import { storeMailboxes } from "@/lib/website/store-mail";
import { salesPeople } from "@/lib/website/web-to-sales";
import { SettingsCard, StatusPill } from "../card";
import { StoreForm } from "../store-form";

export const metadata = { title: "Store and checkout · Website settings" };

/** The shop: markup, ways to pay, delivery charges, returns and the mailbox for sign-in codes and order emails. */
export default async function StoreSettingsPage() {
  await requireSettings("website-store");
  const [store, mailboxes, owners] = await Promise.all([getStore(), storeMailboxes(), salesPeople()]);
  const online = nomodConfigured() ? (nomodTestMode() ? "test" : "live") : null;
  return (
    <SettingsCard
      section="website-store"
      status={
        <StatusPill tone={online === "live" ? "ok" : online === "test" ? "warn" : "off"}>
          {online === "live" ? "Card payments live" : online === "test" ? "Card payments in test mode" : "Card payments not connected"}
        </StatusPill>
      }
    >
      <StoreForm store={store} mailboxes={mailboxes} owners={owners} canEdit online={online} />
    </SettingsCard>
  );
}
