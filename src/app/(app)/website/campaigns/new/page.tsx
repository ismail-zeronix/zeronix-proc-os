import { BackButton } from "@/components/back-button";
import { requireApp } from "@/lib/auth/session";
import { NewCampaignForm } from "./new-form";

export const metadata = { title: "New campaign · Zeronix Website" };

export default async function NewCampaignPage() {
  await requireApp("website");
  return (
    <div className="grid max-w-xl gap-3">
      <div className="flex items-center gap-2">
        <BackButton fallback="/website/campaigns" />
        <h1 className="text-sm font-semibold">New campaign</h1>
      </div>
      <NewCampaignForm />
    </div>
  );
}
