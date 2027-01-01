import { BackButton } from "@/components/back-button";
import { industryCounts, sendingCapacity } from "@/lib/prospecting/campaign-builder";
import { listMailboxes } from "@/lib/prospecting/data";
import { listSequences } from "@/lib/prospecting/outreach";
import { CampaignMaker } from "./campaign-maker";
import { requireOutreachFull } from "@/lib/prospecting/access";

export const metadata = { title: "New campaign · Zeronix Outreach" };

/** Builds a cold-email campaign by hand: who to email, which sequence, which mailboxes, and when to start. */
export default async function NewCampaignPage() {
  await requireOutreachFull();
  const [industries, capacity, sequences, mailboxes] = await Promise.all([industryCounts(), sendingCapacity(), listSequences(), listMailboxes()]);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback="/prospecting/campaigns" />
        <h1 className="text-lg font-semibold tracking-tight">New campaign</h1>
      </div>
      <CampaignMaker
        industries={industries}
        capacity={capacity}
        sequences={sequences.map((s) => ({ id: s.id, name: s.name }))}
        mailboxes={mailboxes.map((m) => ({ id: m.id, name: m.email, enabled: m.enabled }))}
      />
    </div>
  );
}
