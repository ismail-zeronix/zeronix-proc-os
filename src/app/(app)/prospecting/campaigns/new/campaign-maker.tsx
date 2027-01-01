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
interface Customer {
  companyId: number;
  name: string;
  to: string;
  cc: string[];
  hasEmail: boolean;
}

const PROSPECT_SEED_STEPS: SeqStep[] = [
  { subject: "{company}: a quick question", body: DEFAULT_FIRST, delayDays: 0 },
  ...FOLLOW_UPS.map((f) => ({ subject: "", body: f.body, delayDays: f.delayDays })),
];
const CUSTOMER_SEED_STEPS: SeqStep[] = [{ subject: "A quick thank you", body: "{greeting},\n\nThank you for being one of our customers. We appreciate your business and are here whenever you need us.\n\nBest regards,", delayDays: 0 }];

/** Builds a cold-email campaign, or a one-off email to chosen customers, by hand: audience, sequence, mailboxes, timing, review. No AI anywhere in this flow. */
export function CampaignMaker({
  industries,
  capacity,
  sequences,
  mailboxes,
  customers,
}: {
  industries: { industry: string; total: number; ready: number; personalized: number }[];
  capacity: Capacity;
  sequences: { id: number; name: string }[];
  mailboxes: { id: number; name: string; enabled: boolean }[];
  customers: Customer[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [audienceSource, setAudienceSource] = useState<"prospects" | "customers">("prospects");

  // prospects
  const [industry, setIndustry] = useState(industries[0]?.industry ?? "");
  const [sizeMode, setSizeMode] = useState<"all" | "25" | "10" | "ready" | "n">("all");
  const [customN, setCustomN] = useState(10);
  const [onlyPersonalized, setOnlyPersonalized] = useState(false);
  const [preview, setPreview] = useState<{ count: number; rows: { companyId: number; name: string; to: string; cc: string[] }[] } | null>(null);
  const [loadingPreview, startPreview] = useTransition();
  const [previewError, setPreviewError] = useState("");

  // customers
  const withEmail = customers.filter((c) => c.hasEmail);
  const noEmailCount = customers.length - withEmail.length;
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [customerIds, setCustomerIds] = useState<number[]>([]);
  const shownCustomers = showAllCustomers ? customers : withEmail;

  // sequence
  const [sequenceMode, setSequenceMode] = useState<"existing" | "build">(sequences.length ? "existing" : "build");
  const [sequenceId, setSequenceId] = useState<number | null>(sequences[0]?.id ?? null);
  const [steps, setSteps] = useState<SeqStep[]>(PROSPECT_SEED_STEPS);
  const [active, setActive] = useState(0);

  // mailboxes, timing, review
  const [mailboxIds, setMailboxIds] = useState<number[]>([]);
  const [start, setStart] = useState<"now" | "tomorrow" | "schedule">("now");
  const [scheduleAt, setScheduleAt] = useState("");
  const [review, setReview] = useState(true);
  const [launching, run] = useRun();

  const picked = industries.find((i) => i.industry === industry);
  const onlyReady = sizeMode === "ready";
  const take = sizeMode === "25" ? 25 : sizeMode === "10" ? 10 : sizeMode === "n" ? customN : 0;

  useEffect(() => {
    if (audienceSource !== "prospects" || !industry) return;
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
  }, [audienceSource, industry, take, onlyReady, onlyPersonalized]);

  const pickSource = (source: "prospects" | "customers") => {
    setAudienceSource(source);
    if (sequenceMode === "build") setSteps(source === "customers" ? CUSTOMER_SEED_STEPS : PROSPECT_SEED_STEPS);
  };

  const count = audienceSource === "customers" ? customerIds.length : (preview?.count ?? 0);
  const audienceLabel = audienceSource === "customers" ? `customer${count === 1 ? "" : "s"}` : `${industry || "prospect"}${count === 1 ? "" : "s"}`;
  const days = capacity.perDay ? Math.ceil(count / capacity.perDay) : 0;
  const sequenceReady = sequenceMode === "existing" ? !!sequenceId : steps.length > 0 && steps[0].subject.trim().length > 0 && steps[0].body.trim().length > 0;
  const startReady = start !== "schedule" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduleAt);
  const canLaunch = name.trim().length >= 2 && count > 0 && sequenceReady && startReady;

  const startLabel = start === "now" ? "as soon as a mailbox is free" : start === "tomorrow" ? "from the next working day" : scheduleAt ? `from ${new Date(`${scheduleAt}:00+04:00`).toLocaleString("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} Dubai time` : "once a time is chosen";

  const launch = () => {
    if (!confirm(`Start "${name}" for ${count} ${audienceLabel}? First emails ${review ? "wait for you in Review" : `go out ${startLabel}`}.`)) return;
    run(
      async () => {
        const res = await launchCampaign({
          name,
          audience: audienceSource === "customers" ? { source: "customers", customerIds } : { source: "prospects", industry, take, onlyReady, onlyPersonalized },
          sequenceId: sequenceMode === "existing" ? sequenceId : null,
          steps: sequenceMode === "build" ? steps : null,
          mailboxIds,
          start: start === "schedule" ? scheduleAt : start,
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
        <div className="flex items-center justify-between gap-2">
          <Label className="text-sm font-medium">Who to email</Label>
          <div className="flex gap-2">
            <Button type="button" variant={audienceSource === "prospects" ? "secondary" : "outline"} size="sm" onClick={() => pickSource("prospects")}>
              Cold prospects
            </Button>
            <Button type="button" variant={audienceSource === "customers" ? "secondary" : "outline"} size="sm" onClick={() => pickSource("customers")}>
              Our customers
            </Button>
          </div>
        </div>

        {audienceSource === "prospects" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="cm-industry">Industry</Label>
                <NativeSelect
                  className="w-full"
                  id="cm-industry"
                  value={industry}
                  onChange={(e) => {
                    setIndustry(e.target.value);
                    setSizeMode("all");
                  }}
                >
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
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={shownCustomers.length > 0 && shownCustomers.every((c) => customerIds.includes(c.companyId))}
                  onCheckedChange={(v) => setCustomerIds(v ? shownCustomers.filter((c) => c.hasEmail).map((c) => c.companyId) : [])}
                />
                Select all
              </label>
              <span className="text-xs text-muted-foreground">
                {customerIds.length} of {customers.length} selected
                {noEmailCount > 0 && !showAllCustomers && ` · ${noEmailCount} have no email on file`}
              </span>
            </div>
            {noEmailCount > 0 && (
              <button type="button" className="justify-self-start text-xs text-muted-foreground underline" onClick={() => setShowAllCustomers((v) => !v)}>
                {showAllCustomers ? "Hide customers with no email" : `Show ${noEmailCount} more with no email on file`}
              </button>
            )}
            <div className="grid max-h-72 gap-0.5 overflow-y-auto rounded-lg border bg-background p-1">
              {!shownCustomers.length && <p className="p-2 text-xs text-muted-foreground">No customers yet.</p>}
              {shownCustomers.map((c) => (
                <label key={c.companyId} className={`flex items-center gap-2 rounded-md p-1.5 text-sm ${c.hasEmail ? "hover:bg-muted" : "opacity-60"}`}>
                  <Checkbox
                    checked={customerIds.includes(c.companyId)}
                    disabled={!c.hasEmail}
                    onCheckedChange={(v) => setCustomerIds(v ? [...customerIds, c.companyId] : customerIds.filter((x) => x !== c.companyId))}
                  />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{c.hasEmail ? c.to : "no email on file"}</span>
                </label>
              ))}
            </div>
          </>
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={start === "now" ? "secondary" : "outline"} size="sm" onClick={() => setStart("now")}>
              As soon as possible
            </Button>
            <Button type="button" variant={start === "tomorrow" ? "secondary" : "outline"} size="sm" onClick={() => setStart("tomorrow")}>
              Next working day
            </Button>
            <Button type="button" variant={start === "schedule" ? "secondary" : "outline"} size="sm" onClick={() => setStart("schedule")}>
              Schedule for…
            </Button>
          </div>
          {start === "schedule" && (
            <>
              <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} aria-label="Schedule for" />
              <p className="text-xs text-muted-foreground">Dubai time.</p>
            </>
          )}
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
        <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">Who</dt>
          <dd>{count > 0 ? `${count} ${audienceLabel}` : "Nobody picked yet"}</dd>
          <dt className="text-muted-foreground">Sequence</dt>
          <dd>{sequenceMode === "existing" ? (sequences.find((s) => s.id === sequenceId)?.name ?? "Not chosen yet") : `${steps.length} email${steps.length === 1 ? "" : "s"}, built here`}</dd>
          <dt className="text-muted-foreground">From</dt>
          <dd>{mailboxIds.length ? `${mailboxIds.length} chosen mailbox${mailboxIds.length === 1 ? "" : "es"}` : capacity.mailboxes.length ? "every mailbox switched on" : "no sending mailbox ready yet"}</dd>
          <dt className="text-muted-foreground">Starts</dt>
          <dd>
            {startLabel}
            {days > 0 && `, about ${days} sending day${days === 1 ? "" : "s"} for the first emails`}
          </dd>
          <dt className="text-muted-foreground">Review</dt>
          <dd>{review ? "Each email waits for you in Review" : "Sent automatically"}</dd>
        </dl>
        <Button pending={launching} disabled={!canLaunch} onClick={launch}>
          <Send /> Launch campaign
        </Button>
      </section>
    </div>
  );
}
