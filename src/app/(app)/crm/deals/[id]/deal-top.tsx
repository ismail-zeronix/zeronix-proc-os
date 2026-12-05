"use client";

/**
 * The top of a deal: its next step (what and when, always set on an open deal, Pipedrive style) with Log it /
 * Reschedule / Change, and the key facts in the side column with one Edit dialog. Logging a call or message from here
 * opens the timeline form below (a "deal-log" window event), so there is one log form.
 */
import { AlarmClock, CalendarClock, Pencil, PhoneCall } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { formatFollowUp, NextActionPicker, type NextStep, NextStepPicker, nextStepTime } from "@/components/quick-log";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { WorkHours } from "@/lib/attendance";
import { errorText } from "@/lib/user-error";
import { moveFollowUp, updateDeal } from "../../actions";
import { DetailsPanel, type DetailsDeal } from "./deal-panels";

/** Asks the timeline form to open on a type (call, whatsapp...). */
export function openLog(type: string) {
  window.dispatchEvent(new CustomEvent("deal-log", { detail: type }));
  document.getElementById("deal-log")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

export function NextStepCard({ dealId, nextStep, followUpAt, hours }: { dealId: number; nextStep: string; followUpAt: string | null; hours: WorkHours }) {
  const [mode, setMode] = useState<null | "later" | "edit">(null);
  // eslint-disable-next-line react-hooks/purity -- "late" is judged when the card renders; the page refreshes after each change
  const late = !!followUpAt && Date.parse(followUpAt) < Date.now();
  const missing = !followUpAt || !nextStep;
  const tone = missing ? "border-amber-500/50 bg-amber-500/5" : late ? "border-red-500/50 bg-red-500/5" : "bg-card";
  return (
    <section className={`rounded-xl border p-3 ${tone}`} aria-label="Next step">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <AlarmClock className={`size-4 shrink-0 ${missing ? "text-amber-600" : late ? "text-red-600" : "text-muted-foreground"}`} />
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-xs text-muted-foreground">Next step</div>
          {missing ? (
            <div className="text-sm font-medium text-amber-800 dark:text-amber-300">No next step. Set what happens next and when.</div>
          ) : (
            <div className={`text-sm font-medium ${late ? "text-red-700 dark:text-red-400" : ""}`}>
              {nextStep} · {formatFollowUp(followUpAt!)}
              {late && <span className="ml-1.5 text-xs font-normal">(late)</span>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!missing && (
            <Button size="sm" onClick={() => openLog("call")} title="Log the call or message, then set the next step">
              <PhoneCall /> Log it
            </Button>
          )}
          {!missing && (
            <Button size="sm" variant="outline" onClick={() => setMode(mode === "later" ? null : "later")} title="Move it without contacting the customer (needs a reason)">
              <CalendarClock /> Reschedule
            </Button>
          )}
          <Button size="sm" variant={missing ? "default" : "ghost"} onClick={() => setMode(mode === "edit" ? null : "edit")}>
            <Pencil /> {missing ? "Set next step" : "Change"}
          </Button>
        </div>
      </div>
      {mode && <StepForm key={mode} dealId={dealId} mode={mode} current={nextStep} hours={hours} done={() => setMode(null)} />}
    </section>
  );
}

function StepForm({ dealId, mode, current, hours, done }: { dealId: number; mode: "later" | "edit"; current: string; hours: WorkHours; done: () => void }) {
  const [what, setWhat] = useState(mode === "later" ? current : "");
  const [next, setNext] = useState<NextStep>(mode === "later" ? { key: "tomorrow" } : null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const when = nextStepTime(next, hours);
  const ready = !!when && what.trim().length >= 2 && (mode === "edit" || reason.trim().length >= 3);
  return (
    <form
      className="mt-2 grid gap-2 border-t pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        start(async () => {
          try {
            if (mode === "later") await moveFollowUp(dealId, { followUpAt: when!.toISOString(), reason, nextStep: what.trim() });
            else await updateDeal(dealId, { followUpAt: when!.toISOString(), nextStep: what.trim() });
            toast.success(`Next: ${what.trim()}, ${formatFollowUp(when!)}`);
            done();
          } catch (err) {
            toast.error(errorText(err));
          }
        });
      }}
    >
      <NextActionPicker value={what} onChange={setWhat} required />
      <NextStepPicker value={next} onChange={setNext} hours={hours} required existing={null} />
      <div className="flex flex-wrap items-center gap-2">
        {mode === "later" && (
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why not now? (shows on the timeline)" aria-label="Reason" className="h-8 min-w-0 flex-1 basis-60" />
        )}
        <Button type="submit" size="sm" className="ml-auto" pending={pending} disabled={!ready}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={done}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The side column's facts with one Edit button; the dialog holds the details form, then `children` (the kind of deal). */
export function EditDealButton({ deal, contacts, children }: { deal: DetailsDeal; contacts: { id: number; name: string; jobTitle: string }[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label="Edit the deal details" title="Edit the deal details" onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Deal details</DialogTitle>
            <DialogDescription>Every change shows on the timeline as old → new.</DialogDescription>
          </DialogHeader>
          {/* mounted only while open, so it starts from the saved values each time */}
          {open && (
            <>
              <DetailsPanel deal={deal} contacts={contacts} onSaved={() => setOpen(false)} />
              {children}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
