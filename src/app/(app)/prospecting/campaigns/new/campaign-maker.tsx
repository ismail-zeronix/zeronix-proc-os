"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DEFAULT_FIRST, FOLLOW_UPS } from "@/lib/prospecting/writer-rules";
import { SequenceSteps, type SeqStep } from "../../sequences/sequence-steps";
import { launchCampaign, previewPick } from "./actions";
import { useRun } from "../../prospect-ui";

interface Capacity {
  mailboxes: { email: string; perDay: number; window: string; days: string[] }[];
  perDay: number;
  notTested: number;
}

const SEED_STEPS: SeqStep[] = [
  { subject: "{company}: a quick question", body: DEFAULT_FIRST, delayDays: 0 },
  ...FOLLOW_UPS.map((f) => ({ subject: "", body: f.body, delayDays: f.delayDays })),
];

/** Builds a cold-email campaign by hand: audience, sequence, mailboxes, timing, review. No AI anywhere in this flow. */
export function CampaignMaker({
  industries,
  capacity,
  sequences,
  mailboxes,
}: {
  industries: { industry: string; total: number; ready: number; personalized: number }[];
  capacity: Capacity;
  sequences: { id: number; name: string }[];
  mailboxes: { id: number; name: string; enabled: boolean }[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState(industries[0]?.industry ?? "");
  const [sizeMode, setSizeMode] = useState<"all" | "25" | "10" | "ready" | "n">("all");
  const [customN, setCustomN] = useState(10);
  const [onlyPersonalized, setOnlyPersonalized] = useState(false);
  const [preview, setPreview] = useState<{ count: number; rows: { companyId: number; name: string; to: string; cc: string[] }[] } | null>(null);
  const [loadingPreview, startPreview] = useTransition();
  const [previewError, setPreviewError] = useState("");
  const [sequenceMode, setSequenceMode] = useState<"existing" | "build">(sequences.length ? "existing" : "build");
  const [sequenceId, setSequenceId] = useState<number | null>(sequences[0]?.id ?? null);
  const [steps, setSteps] = useState<SeqStep[]>(SEED_STEPS);
  const [active, setActive] = useState(0);
  const [mailboxIds, setMailboxIds] = useState<number[]>([]);
  const [start, setStart] = useState<"now" | "tomorrow">("now");
  const [review, setReview] = useState(true);
  const [launching, run] = useRun();

  const picked = industries.find((i) => i.industry === industry);
  const onlyReady = sizeMode === "ready";
  const take = sizeMode === "25" ? 25 : sizeMode === "10" ? 10 : sizeMode === "n" ? customN : 0;

  useEffect(() => {
    if (!industry) return;
    let live = true;
    startPreview(async () => {
      setPreviewError("");
      try {
        const res = await previewPick({ industry, take, onlyReady, onlyPersonalized });
        if (!live) return;
        if (res.error) setPreviewError(res.error);
        setPreview(res.value ?? null);
      } catch {
        if (live) setPreviewError("That did not work. Try again.");
      }
    });
    return () => {
      live = false;
    };
  }, [industry, take, onlyReady, onlyPersonalized]);

  const count = preview?.count ?? 0;
  const days = capacity.perDay ? Math.ceil(count / capacity.perDay) : 0;
  const sequenceReady = sequenceMode === "existing" ? !!sequenceId : steps.length > 0 && steps[0].subject.trim().length > 0 && steps[0].body.trim().length > 0;
  const canLaunch = name.trim().length >= 2 && !!industry && count > 0 && sequenceReady;

  const launch = () => {
    if (!confirm(`Start "${name}" for ${count} ${industry} prospect${count === 1 ? "" : "s"}? First emails ${review ? "wait for you in Review" : "go out as soon as a mailbox is free"}.`)) return;
    run(
      async () => {
        const res = await launchCampaign({
          name,
          industry,
          take,
          onlyReady,
          onlyPersonalized,
          sequenceId: sequenceMode === "existing" ? sequenceId : null,
          steps: sequenceMode === "build" ? steps : null,
          mailboxIds,
          start,
          review,
        });
        if (res.value) router.push(`/prospecting/campaigns/${res.value.campaignId}`);
        return res;
      },
      "Campaign created",
    );
  };

  return (
    <div className="grid gap-3">
      <section className="grid gap-1.5 rounded-xl border bg-card p-3">
        <Label htmlFor="cm-name">Name (only you see it)</Label>
        <Input id="cm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New Meydan companies, November" maxLength={100} />
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-3">
        <Label className="text-sm font-medium">Who to email</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="cm-industry">Industry</Label>
            <NativeSelect className="w-full" id="cm-industry" value={industry} onChange={(e) => setIndustry(e.target.value)}>
              {!industries.length && <NativeSelectOption value="">No prospect has a confirmed email yet</NativeSelectOption>}
              {industries.map((i) => (
                <NativeSelectOption key={i.industry} value={i.industry}>
                  {i.industry} ({i.total})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cm-size">How many</Label>
            <NativeSelect className="w-full" id="cm-size" value={sizeMode} onChange={(e) => setSizeMode(e.target.value as typeof sizeMode)}>
              <NativeSelectOption value="all">All{picked ? ` (${picked.total})` : ""}</NativeSelectOption>
              {!!picked && picked.total > 25 && <NativeSelectOption value="25">The best 25</NativeSelectOption>}
              {!!picked && picked.total > 10 && <NativeSelectOption value="10">The best 10</NativeSelectOption>}
              {!!picked && picked.ready > 0 && picked.ready < picked.total && <NativeSelectOption value="ready">Only the {picked.ready} ready ones</NativeSelectOption>}
              <NativeSelectOption value="n">A number…</NativeSelectOption>
            </NativeSelect>
            {sizeMode === "n" && <Input type="number" min={1} max={500} value={customN} onChange={(e) => setCustomN(Math.min(500, Math.max(1, Number(e.target.value) || 1)))} aria-label="How many prospects" />}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={onlyPersonalized} onCheckedChange={(v) => setOnlyPersonalized(!!v)} />
          Only prospects with a personal line or a recorded signal{!!picked && ` (${picked.personalized} of ${picked.total})`}
        </label>

        {loadingPreview && <p className="text-xs text-muted-foreground">Looking them up…</p>}
        {!loadingPreview && previewError && <p className="text-xs text-destructive">{previewError}</p>}
        {!loadingPreview && preview && (
          <div className="grid gap-1 rounded-lg border bg-background p-2 text-xs">
            <p className="text-muted-foreground">
              {preview.count} prospect{preview.count === 1 ? "" : "s"}. Each gets one email: the owner or manager in To when we know them (else the company inbox), and every other address we found on Cc.
            </p>
            {preview.rows.map((r) => (
              <div key={r.companyId} className="grid min-w-0 gap-x-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
                <span className="truncate font-medium">{r.name}</span>
                <span className="truncate text-muted-foreground" title={[r.to, ...r.cc].join(", ")}>
                  <span className="text-foreground">To</span> {r.to}
                  {r.cc.length > 0 && (
                    <>
                      {" "}
                      · <span className="text-foreground">Cc</span> {r.cc.join(", ")}
                    </>
                  )}
                </span>
              </div>
            ))}
            {preview.count > preview.rows.length && <div className="text-muted-foreground">and {preview.count - preview.rows.length} more</div>}
          </div>
        )}
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-3">
        <Label className="text-sm font-medium">Sequence</Label>
        <div className="flex gap-2">
          <Button type="button" variant={sequenceMode === "existing" ? "secondary" : "outline"} size="sm" disabled={!sequences.length} onClick={() => setSequenceMode("existing")}>
            Use an existing sequence
          </Button>
          <Button type="button" variant={sequenceMode === "build" ? "secondary" : "outline"} size="sm" onClick={() => setSequenceMode("build")}>
            Build one now
          </Button>
        </div>
        {sequenceMode === "existing" ? (
          <NativeSelect className="w-full" aria-label="Sequence" value={sequenceId ?? ""} onChange={(e) => setSequenceId(e.target.value ? Number(e.target.value) : null)}>
            <NativeSelectOption value="">Choose a sequence…</NativeSelectOption>
            {sequences.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <SequenceSteps steps={steps} onChange={setSteps} active={active} onActive={setActive} />
        )}
      </section>

      <section className="grid gap-1.5 rounded-xl border bg-card p-3">
        <Label className="text-sm font-medium">Send from</Label>
        {mailboxes.map((m) => (
          <label key={m.id} className="flex items-center gap-2 text-sm">
            <Checkbox checked={mailboxIds.includes(m.id)} onCheckedChange={(v) => setMailboxIds(v ? [...mailboxIds, m.id] : mailboxIds.filter((x) => x !== m.id))} />
            {m.name}
            {!m.enabled && <span className="text-xs text-muted-foreground">(sending off)</span>}
          </label>
        ))}
        <span className="text-xs text-muted-foreground">{mailboxes.length ? "None ticked = every mailbox that is switched on, in turn." : "No sending mailboxes yet: add them in Settings."}</span>
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label className="text-sm font-medium">When to start</Label>
          <div className="flex gap-2">
            <Button type="button" variant={start === "now" ? "secondary" : "outline"} size="sm" onClick={() => setStart("now")}>
              As soon as possible
            </Button>
            <Button type="button" variant={start === "tomorrow" ? "secondary" : "outline"} size="sm" onClick={() => setStart("tomorrow")}>
              Next working day
            </Button>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label className="text-sm font-medium">Before sending</Label>
          <div className="flex gap-2">
            <Button type="button" variant={review ? "outline" : "secondary"} size="sm" onClick={() => setReview(false)}>
              Send automatically
            </Button>
            <Button type="button" variant={review ? "secondary" : "outline"} size="sm" onClick={() => setReview(true)}>
              Let me check them first
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-2 rounded-xl border bg-card p-3">
        <p className="text-xs text-muted-foreground">
          {days > 0 ? `About ${days} sending day${days === 1 ? "" : "s"} for the first emails, ` : ""}
          {capacity.mailboxes.length ? `from ${capacity.mailboxes.map((m) => `${m.email} (${m.perDay} a day now)`).join(", ")}.` : "no sending mailbox is switched on and tested yet; emails wait until one is."}
        </p>
        <Button pending={launching} disabled={!canLaunch} onClick={launch}>
          <Send /> Launch campaign
        </Button>
      </section>
    </div>
  );
}
